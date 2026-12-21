"use server";

import { revalidatePath } from "next/cache";
import { getCategories, getRecurringEntries } from "@/lib/data";
import { nextDueDate } from "@/lib/recurring";
import { resolveCategoryId, unmappedError } from "@/lib/settings";
import { supabaseServer } from "@/lib/supabaseServer";
import { digits, parseTransactionForm } from "@/lib/txnForm";
import { TXN_TYPES, type TransactionInput } from "@/lib/types";

export interface AddState {
  ok?: boolean;
  error?: string;
  /** Changes on every success so the client can tell two saves apart and reset the form. */
  nonce?: number;
  savedLabel?: string;
}

export async function addTransaction(
  _prev: AddState,
  formData: FormData
): Promise<AddState> {
  const { row, error } = parseTransactionForm(formData);
  if (error || !row) return { error: error ?? "Could not save that." };

  // A transfer may carry an optional admin fee, booked as a separate expense from the same
  // source wallet under the user-mapped admin-fee category. Refused when unmapped — the fee
  // category is never guessed (ATLAS.md §14.14).
  const adminFee = row.type === "transfer" ? digits(formData.get("admin_fee")) : 0;
  const rows: TransactionInput[] = [row];
  if (adminFee > 0) {
    const feeCategoryId = await resolveCategoryId("cat_admin_fee");
    if (feeCategoryId === null) return { error: unmappedError("cat_admin_fee") };
    rows.push({
      occurred_on: row.occurred_on,
      type: "expense",
      amount: adminFee,
      description: row.description ? `Admin fee — ${row.description}` : "Admin fee",
      category_id: feeCategoryId,
      source_wallet_id: row.source_wallet_id,
      dest_wallet_id: null,
    });
  }

  const sb = supabaseServer();
  const { error: insertError } = await sb.from("transactions").insert(rows);
  if (insertError) return { error: insertError.message };

  // Every page whose numbers this row moves — plus the layout, so the sheet that invoked this
  // action gets a fresh render of WHATEVER page it was opened over in the same POST response.
  // That layout-wide revalidate is what lets the sheets skip a follow-up router.refresh().
  revalidatePath("/", "layout");
  revalidatePath("/dashboard");
  revalidatePath("/history");
  revalidatePath("/savings");
  revalidatePath("/charts");
  revalidatePath("/balances");

  const label =
    TXN_TYPES.find((t) => t.value === row.type)?.label ?? "Transaction";
  return {
    ok: true,
    nonce: Date.now(),
    savedLabel: adminFee > 0 ? `${label} + admin fee saved` : `${label} saved`,
  };
}

export interface DraftTransaction {
  type: string;
  amount: string;
  occurred_on: string;
  description: string;
  category_id: number | null;
  source_wallet_id: number | null;
  dest_wallet_id: number | null;
}

export interface BulkState {
  ok?: boolean;
  error?: string;
}

/** One occurrence of a recurring entry being saved, with the amount as reviewed. */
export interface DueDraft {
  id: number;
  due: string;
  amount: string;
}

/** Another tab or device got there first: refresh the list so the sheet shows what is left. */
function staleDue(): BulkState {
  revalidatePath("/", "layout");
  return {
    error: "Nothing was saved: a recurring entry changed or was already saved. Check the list and try again.",
  };
}

/**
 * Saves every draft in ONE insert — all rows land or none do. Same validation as addTransaction.
 * Due recurring entries are booked and moved on in the same database transaction.
 */
export async function addTransactions(
  drafts: DraftTransaction[],
  due: DueDraft[] = []
): Promise<BulkState> {
  if (drafts.length + due.length === 0) return { error: "No drafts to save." };

  const rows: TransactionInput[] = [];
  for (const [i, d] of drafts.entries()) {
    const fd = new FormData();
    for (const [k, v] of Object.entries(d)) fd.set(k, v === null ? "" : String(v));
    const { row, error } = parseTransactionForm(fd);
    if (error || !row) return { error: `Draft ${i + 1}: ${error ?? "could not save."}` };
    rows.push(row);
  }

  const advance: { id: number; due: string; next_due: string }[] = [];
  if (due.length > 0) {
    const [entries, categories] = await Promise.all([
      getRecurringEntries(),
      getCategories(),
    ]);
    for (const d of due) {
      const entry = entries.find((e) => e.id === d.id);
      const category = categories.find((c) => c.id === entry?.category_id);
      if (!entry || !category) return staleDue();

      // The parser keeps whichever wallet side the category's kind uses.
      const fd = new FormData();
      fd.set("type", category.kind);
      fd.set("amount", d.amount);
      fd.set("occurred_on", d.due);
      fd.set("description", entry.description ?? "");
      fd.set("category_id", String(category.id));
      fd.set("source_wallet_id", String(entry.wallet_id ?? ""));
      fd.set("dest_wallet_id", String(entry.wallet_id ?? ""));
      const { row, error } = parseTransactionForm(fd);
      if (error || !row) {
        return { error: `${entry.description || category.name}: ${error ?? "could not save."}` };
      }
      rows.push(row);
      advance.push({
        id: d.id,
        due: d.due,
        next_due: nextDueDate(d.due, entry.period, entry.due_day),
      });
    }
  }

  const sb = supabaseServer();
  const { error: insertError } = advance.length
    ? await sb.rpc("fn_save_drafts", { p_rows: rows, p_due: advance })
    : await sb.from("transactions").insert(rows);
  if (insertError?.code === "AT001") return staleDue();
  if (insertError) return { error: insertError.message };

  revalidatePath("/", "layout");
  revalidatePath("/dashboard");
  revalidatePath("/history");
  revalidatePath("/savings");
  revalidatePath("/charts");
  revalidatePath("/balances");
  return { ok: true };
}
