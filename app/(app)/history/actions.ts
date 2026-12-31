"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabaseServer";
import { parseTransactionForm } from "@/lib/txnForm";
import { monthKeyOf } from "@/lib/data";
import { getForexLinkedTxnIds } from "@/lib/forex";
import { isAdjustment } from "@/lib/adjustment";
import type { Transaction, TxnType } from "@/lib/types";

/**
 * Revalidate every page a ledger row feeds. The layout-wide entry covers whatever page a
 * sheet was opened over, so sheets don't need a follow-up router.refresh().
 */
function revalidateLedger() {
  revalidatePath("/", "layout");
  revalidatePath("/dashboard");
  revalidatePath("/history");
  revalidatePath("/charts");
  revalidatePath("/balances");
}

export async function updateTransaction(
  id: number,
  formData: FormData
): Promise<void> {
  const { row, error } = parseTransactionForm(formData);
  if (error || !row) throw new Error(error ?? "Could not save that.");

  const sb = supabaseServer();
  const { error: updateError } = await sb
    .from("transactions")
    .update(row)
    .eq("id", id);
  if (updateError) throw new Error(updateError.message);

  revalidateLedger();
  // Land back on the month the row now belongs to, not on the current month.
  redirect(`/history?m=${monthKeyOf(row.occurred_on)}`);
}

export async function deleteTransaction(
  id: number,
  formData: FormData
): Promise<void> {
  const sb = supabaseServer();

  // Read the month before deleting, so the redirect can return to it.
  const { data: existing } = await sb
    .from("transactions")
    .select("occurred_on")
    .eq("id", id)
    .maybeSingle();

  const { error } = await sb.from("transactions").delete().eq("id", id);
  if (error) throw new Error(error.message);

  revalidateLedger();

  const month =
    (formData.get("month") as string | null) ||
    (existing?.occurred_on ? monthKeyOf(String(existing.occurred_on)) : null);
  redirect(month ? `/history?m=${month}` : "/history");
}

/**
 * Sheet variants of update/delete: same writes, but they return state instead of
 * redirecting — the edit sheet closes over the page it was opened from, so there is
 * nowhere to navigate to.
 */
export interface EditSheetState {
  ok?: boolean;
  error?: string;
  /** Changes on every success so the client can tell two saves apart. */
  nonce?: number;
  savedLabel?: string;
}

export async function updateTransactionSheet(
  id: number,
  _prev: EditSheetState,
  formData: FormData
): Promise<EditSheetState> {
  const { row, error } = parseTransactionForm(formData);
  if (error || !row) return { error: error ?? "Could not save that." };

  const sb = supabaseServer();
  const { error: updateError } = await sb
    .from("transactions")
    .update(row)
    .eq("id", id);
  if (updateError) return { error: updateError.message };

  revalidateLedger();
  return { ok: true, nonce: Date.now(), savedLabel: "Changes saved" };
}

export async function deleteTransactionSheet(
  id: number,
  _prev: EditSheetState,
  _formData: FormData
): Promise<EditSheetState> {
  const sb = supabaseServer();
  const { error } = await sb.from("transactions").delete().eq("id", id);
  if (error) return { error: error.message };

  revalidateLedger();
  return { ok: true, nonce: Date.now(), savedLabel: "Deleted" };
}

/** What a bulk action may change on one row. */
export interface BulkChange {
  id: number;
  patch: Partial<
    Pick<Transaction, "occurred_on" | "category_id" | "source_wallet_id" | "dest_wallet_id">
  >;
}

export interface BulkResult {
  error?: string;
}

const SOURCE_TYPES: TxnType[] = ["expense", "saving", "investment", "transfer"];
const DEST_TYPES: TxnType[] = ["income", "withdrawal", "transfer"];
const PATCH_KEYS = ["occurred_on", "category_id", "source_wallet_id", "dest_wallet_id"] as const;

/** The rows a bulk action may touch, read fresh. Refuses the whole action if any one may not. */
async function bulkRows(ids: number[]): Promise<{ rows?: Transaction[]; error?: string }> {
  const sb = supabaseServer();
  const [{ data, error }, forexIds] = await Promise.all([
    sb.from("transactions").select("*").in("id", ids),
    getForexLinkedTxnIds(),
  ]);
  if (error) return { error: error.message };
  const rows = (data ?? []) as Transaction[];
  if (rows.length !== ids.length) {
    return { error: "Some entries no longer exist. Reload and try again." };
  }
  const forex = new Set(forexIds);
  if (rows.some((r) => forex.has(r.id) || isAdjustment(r))) {
    return { error: "Forex and balance matches are edited one at a time." };
  }
  return { rows };
}

/** A column the row's type does not use must stay null (the balance rule relies on it). */
function fits(row: Transaction, patch: BulkChange["patch"]): boolean {
  if (patch.occurred_on !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(patch.occurred_on)) {
    return false;
  }
  if (patch.source_wallet_id != null && !SOURCE_TYPES.includes(row.type)) return false;
  if (patch.dest_wallet_id != null && !DEST_TYPES.includes(row.type)) return false;
  if (patch.category_id != null && row.type === "transfer") return false;
  return true;
}

/**
 * Change many rows. Rows getting the same values share one UPDATE, which is atomic. When rows
 * need different values (shift by a day, mixed wallet slots, undo) there is one UPDATE per set
 * of values and no database transaction around them, so a failure puts the finished ones back.
 */
export async function bulkPatchTransactions(changes: BulkChange[]): Promise<BulkResult> {
  if (changes.length === 0) return {};
  const { rows, error } = await bulkRows(changes.map((c) => c.id));
  if (!rows) return { error };
  const byId = new Map(rows.map((r) => [r.id, r]));

  const groups = new Map<string, { patch: BulkChange["patch"]; ids: number[] }>();
  for (const { id, patch } of changes) {
    const clean = Object.fromEntries(
      PATCH_KEYS.filter((k) => patch[k] !== undefined).map((k) => [k, patch[k]])
    ) as BulkChange["patch"];
    if (!fits(byId.get(id)!, clean)) return { error: "That change does not fit every entry." };
    const key = JSON.stringify(clean);
    const group = groups.get(key);
    if (group) group.ids.push(id);
    else groups.set(key, { patch: clean, ids: [id] });
  }

  const sb = supabaseServer();
  const done: number[] = [];
  for (const { patch, ids } of groups.values()) {
    const { error: updateError } = await sb.from("transactions").update(patch).in("id", ids);
    if (!updateError) {
      done.push(...ids);
      continue;
    }

    let restored = true;
    for (const id of done) {
      const row = byId.get(id)!;
      const { error: undoError } = await sb
        .from("transactions")
        .update(Object.fromEntries(PATCH_KEYS.map((k) => [k, row[k]])))
        .eq("id", id);
      if (undoError) restored = false;
    }
    revalidateLedger();
    return {
      error: restored
        ? `${updateError.message} Nothing was changed.`
        : `${updateError.message} Some entries may have changed, check them.`,
    };
  }

  revalidateLedger();
  return {};
}

/** One DELETE, so it removes every row or none. */
export async function bulkDeleteTransactions(ids: number[]): Promise<BulkResult> {
  if (ids.length === 0) return {};
  const { rows, error } = await bulkRows(ids);
  if (!rows) return { error };

  const sb = supabaseServer();
  const { error: deleteError } = await sb.from("transactions").delete().in("id", ids);
  if (deleteError) return { error: deleteError.message };

  revalidateLedger();
  return {};
}
