"use server";

import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabaseServer";
import { getPaylaterItems, getPaylaterPayments } from "@/lib/data";
import type { PaylaterItem } from "@/lib/types";
import { resolveProviderCategory } from "../actions";

const digits = (v: FormDataEntryValue | null) =>
  parseInt(String(v ?? "").replace(/\D/g, "") || "0", 10);
const optInt = (v: FormDataEntryValue | null) => {
  const n = parseInt(String(v ?? ""), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const text = (v: FormDataEntryValue | null) => String(v ?? "").trim();
const monthDate = (v: FormDataEntryValue | null) => {
  const m = /^(\d{4}-\d{2})(?:-\d{2})?$/.exec(String(v ?? "").trim());
  return m ? `${m[1]}-01` : null;
};

function revalidateInstallments() {
  revalidatePath("/more/paylater");
  revalidatePath("/dashboard");
  revalidatePath("/more/budgets");
  revalidatePath("/more/cashflow");
  revalidatePath("/history");
}

export interface InstallmentState {
  ok?: boolean;
  error?: string;
  nonce?: number;
}

/**
 * Validate the schedule window shared by add and edit.
 *
 * This used to clamp a backwards range to a single month instead of rejecting it — quieter, but
 * it meant the saved schedule was not the one that was typed and nothing said so. Rejecting is
 * the honest version (atlas-ux-plan-manage-pages.md C3).
 */
function checkRange(first: string | null, last: string | null): string | null {
  if (!first || !last) return "Pick the first and last months.";
  if (last < first) return "Last month can't be before the first.";
  return null;
}

export async function addPaylaterItem(
  _prev: InstallmentState,
  formData: FormData
): Promise<InstallmentState> {
  const item = text(formData.get("item"));
  const monthly = digits(formData.get("monthly_amount"));
  const first = monthDate(formData.get("first_month_date"));
  const last = monthDate(formData.get("last_month_date"));

  if (!item) return { error: "Name what you bought." };
  if (monthly <= 0) return { error: "Enter the monthly amount." };
  const rangeError = checkRange(first, last);
  if (rangeError) return { error: rangeError };

  const { error } = await supabaseServer().from("paylater_items").insert({
    item,
    monthly_amount: monthly,
    first_month_date: first,
    last_month_date: last,
    provider_id: optInt(formData.get("provider_id")),
    note: text(formData.get("note")) || null,
  });
  if (error) return { error: "Could not save that installment." };

  revalidateInstallments();
  return { ok: true, nonce: Date.now() };
}

/**
 * Edit an item.
 *
 * Already-booked months are NOT rewritten (ATLAS.md §14.12) — a paid month keeps the expense
 * it actually booked, as historical record. Only future months feel the new amount.
 */
export async function updatePaylaterItem(
  id: number,
  _prev: InstallmentState,
  formData: FormData
): Promise<InstallmentState> {
  const item = text(formData.get("item"));
  const monthly = digits(formData.get("monthly_amount"));
  const first = monthDate(formData.get("first_month_date"));
  const last = monthDate(formData.get("last_month_date"));

  if (!item) return { error: "Name what you bought." };
  if (monthly <= 0) return { error: "Enter the monthly amount." };
  const rangeError = checkRange(first, last);
  if (rangeError) return { error: rangeError };

  const { error } = await supabaseServer()
    .from("paylater_items")
    .update({
      item,
      monthly_amount: monthly,
      first_month_date: first,
      last_month_date: last,
      provider_id: optInt(formData.get("provider_id")),
      note: text(formData.get("note")) || null,
    })
    .eq("id", id);
  if (error) return { error: "Could not save those changes." };

  revalidateInstallments();
  return { ok: true, nonce: Date.now() };
}

export async function deletePaylaterItem(id: number): Promise<void> {
  const sb = supabaseServer();

  // Remove the ledger rows this item booked before the payments cascade away with it.
  const { data: payments } = await sb
    .from("paylater_payments")
    .select("expense_txn_id")
    .eq("item_id", id);

  const txnIds = ((payments ?? []) as { expense_txn_id: number | null }[])
    .map((p) => p.expense_txn_id)
    .filter((v): v is number => v != null);

  if (txnIds.length > 0) {
    await sb.from("transactions").delete().in("id", txnIds);
  }

  await sb.from("paylater_items").delete().eq("id", id);
  revalidateInstallments();
}

/**
 * Mark one month paid, booking an expense under the PROVIDER'S OWN category.
 *
 * `skipTransaction` covers "already paid elsewhere" — the month is recorded as settled but no
 * ledger row is created, because the money left through some other entry.
 */
export async function payPaylaterMonth(formData: FormData): Promise<void> {
  const itemId = optInt(formData.get("item_id"));
  const month = monthDate(formData.get("month"));
  if (!itemId || !month) return;

  const sb = supabaseServer();

  // Never double-book: a month already marked paid is left exactly as it is.
  const { data: existing } = await sb
    .from("paylater_payments")
    .select("id")
    .eq("item_id", itemId)
    .eq("month", month)
    .maybeSingle();
  if (existing) return;

  const skip = String(formData.get("skip_transaction") ?? "") === "1";
  const walletId = optInt(formData.get("wallet_id"));
  const occurredOn = text(formData.get("occurred_on")) || month;

  const items = await getPaylaterItems();
  const item = items.find((i) => i.id === itemId);
  if (!item) return;

  let expenseTxnId: number | null = null;

  if (!skip) {
    const categoryId =
      item.provider_id != null
        ? await resolveProviderCategory(item.provider_id)
        : null;

    const { data: created } = await sb
      .from("transactions")
      .insert({
        occurred_on: occurredOn,
        type: "expense",
        amount: item.monthly_amount,
        // The description is the installment item's own name (ATLAS.md §3.5).
        description: item.item,
        category_id: categoryId,
        source_wallet_id: walletId,
        dest_wallet_id: null,
      })
      .select("id")
      .maybeSingle();

    // No expense, no "paid" mark: otherwise the month reads settled with nothing booked.
    if (!created) return;
    expenseTxnId = Number(created.id);
  }

  await sb.from("paylater_payments").insert({
    item_id: itemId,
    month,
    expense_txn_id: expenseTxnId,
  });

  revalidateInstallments();
}

/** Un-pay: delete the linked expense first, then the payment row. */
export async function unpayPaylaterMonth(formData: FormData): Promise<void> {
  const itemId = optInt(formData.get("item_id"));
  const month = monthDate(formData.get("month"));
  if (!itemId || !month) return;

  const sb = supabaseServer();
  const { data: payment } = await sb
    .from("paylater_payments")
    .select("id, expense_txn_id")
    .eq("item_id", itemId)
    .eq("month", month)
    .maybeSingle();
  if (!payment) return;

  if (payment.expense_txn_id) {
    await sb.from("transactions").delete().eq("id", payment.expense_txn_id);
  }
  await sb.from("paylater_payments").delete().eq("id", payment.id);

  revalidateInstallments();
}

/**
 * Pay the ticked items of a provider for a month, in one go ("Check & Pay all").
 *
 * Each row carries its own `amount_<id>`, so this month's bill can differ from the schedule.
 * Only the booked expense takes the edited figure; the item's monthly amount is left alone.
 *
 * Months already marked paid are SKIPPED, so re-running this never double-books. Booked as
 * TWO bulk inserts (all expenses, then all payment rows) rather than delegating per item —
 * paying ten items used to cost ten full pay pipelines.
 */
export async function payPaylaterMonths(
  _prev: InstallmentState,
  formData: FormData
): Promise<InstallmentState> {
  const month = monthDate(formData.get("month"));
  if (!month) return { error: "Pick a month." };

  const ids = formData
    .getAll("item_ids")
    .map((v) => parseInt(String(v), 10))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (ids.length === 0) return { error: "Tick at least one item." };
  if (ids.some((id) => digits(formData.get(`amount_${id}`)) <= 0)) {
    return { error: "Enter an amount for every ticked item." };
  }

  const walletId = optInt(formData.get("wallet_id"));
  const occurredOn = text(formData.get("occurred_on")) || month;

  const [items, payments] = await Promise.all([
    getPaylaterItems(),
    getPaylaterPayments(),
  ]);
  const alreadyPaid = new Set(
    payments.filter((p) => p.month === month).map((p) => p.item_id)
  );

  const toPay = ids
    .filter((id) => !alreadyPaid.has(id))
    .map((id) => items.find((i) => i.id === id))
    .filter((i): i is PaylaterItem => i != null);
  if (toPay.length === 0) return { error: "Those are already paid." };

  // Resolve each distinct provider's category ONCE — resolveProviderCategory can itself cost
  // several queries (and may create the category on first use).
  const categoryByProvider = new Map<number, number | null>();
  for (const item of toPay) {
    if (item.provider_id == null || categoryByProvider.has(item.provider_id)) continue;
    categoryByProvider.set(
      item.provider_id,
      await resolveProviderCategory(item.provider_id)
    );
  }

  const sb = supabaseServer();

  // Same row shape as payPaylaterMonth: the description is the installment item's own name
  // (ATLAS.md §3.5). PostgREST returns inserted rows in input order, so the ids zip back to
  // `toPay` by index for the payment links.
  const { data: created, error } = await sb
    .from("transactions")
    .insert(
      toPay.map((item) => ({
        occurred_on: occurredOn,
        type: "expense",
        amount: digits(formData.get(`amount_${item.id}`)),
        description: item.item,
        category_id:
          item.provider_id != null
            ? (categoryByProvider.get(item.provider_id) ?? null)
            : null,
        source_wallet_id: walletId,
        dest_wallet_id: null,
      }))
    )
    .select("id");
  if (error) return { error: "Could not record those payments." };

  const { error: linkError } = await sb.from("paylater_payments").insert(
    toPay.map((item, i) => ({
      item_id: item.id,
      month,
      expense_txn_id: created?.[i] ? Number(created[i].id) : null,
    }))
  );
  if (linkError) {
    // Most likely a double submit hitting unique(item_id, month): take the expenses back out.
    await sb
      .from("transactions")
      .delete()
      .in("id", (created ?? []).map((c) => Number(c.id)));
    revalidateInstallments();
    return { error: "Could not record those payments." };
  }

  revalidateInstallments();
  return { ok: true, nonce: Date.now() };
}
