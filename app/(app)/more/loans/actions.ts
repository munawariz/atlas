"use server";

import { revalidatePath, updateTag } from "next/cache";
import { LENDING_CATEGORY } from "@/lib/automaticCategories";
import { supabaseServer } from "@/lib/supabaseServer";
import { getCategories, getLoans, getPaylaterProviders } from "@/lib/data";
import { loanMeta, loanMetaKey, type LoanMeta } from "@/lib/loans";
import { TAGS } from "@/lib/cacheTags";
import { getSettings, resolveCategoryId, saveSettings, unmappedError } from "@/lib/settings";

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
/** A full calendar date, `YYYY-MM-DD`, or null. */
const dateISO = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
};

function revalidateLoans() {
  revalidatePath("/more/loans");
  revalidatePath("/more/paylater");
  revalidatePath("/dashboard");
  revalidatePath("/more/budgets");
  revalidatePath("/more/cashflow");
  revalidatePath("/history");
}

export interface LoanState {
  ok?: boolean;
  error?: string;
  nonce?: number;
}

function addMonths(monthKey: string, n: number): string {
  const y = parseInt(monthKey.slice(0, 4), 10);
  const m = parseInt(monthKey.slice(5, 7), 10);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

/** Every month from `first` to `last`, inclusive. Stops one past the 60-month cap. */
function monthRange(first: string, last: string): string[] {
  const months: string[] = [];
  for (let i = 0; months.length <= 60 && addMonths(first, i) <= last; i += 1) {
    months.push(addMonths(first, i));
  }
  return months;
}

/** The expense category wallet loans book under, created the first time it is needed. */
async function lendingCategoryId(): Promise<number | null> {
  const existing = (await getCategories(true)).find(
    (c) => c.kind === "expense" && c.name.trim().toLowerCase() === LENDING_CATEGORY.toLowerCase()
  );
  if (existing) return existing.id;

  const sb = supabaseServer();
  const { data: last } = await sb
    .from("categories")
    .select("sort_order")
    .eq("kind", "expense")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data: created } = await sb
    .from("categories")
    .insert({
      name: LENDING_CATEGORY,
      kind: "expense",
      sort_order: Number(last?.sort_order ?? -1) + 1,
    })
    .select("id")
    .maybeSingle();
  if (!created) return null;
  updateTag(TAGS.categories);
  return Number(created.id);
}

async function saveMeta(loanId: number, meta: LoanMeta | null): Promise<void> {
  await saveSettings({ [loanMetaKey(loanId)]: meta ? JSON.stringify(meta) : "" });
  updateTag(TAGS.appSettings);
}

/**
 * Record money lent.
 *
 *  - Wallet: the cash leaves now, so an expense is booked under "Lending".
 *  - Paylater: nothing is spent yet. The loan and a matching installment are created together;
 *    paying the installment books the expense as it always has.
 *
 * A plan has one slot per month. Without one, a single slot holds the whole amount.
 */
export async function addLoan(
  _prev: LoanState,
  formData: FormData
): Promise<LoanState> {
  const person = text(formData.get("person"));
  const note = text(formData.get("note")) || null;
  const source = text(formData.get("source")) === "paylater" ? "paylater" : "wallet";
  const plan = source === "paylater" || text(formData.get("plan")) === "1";

  if (!person) return { error: "Enter who owes you." };

  const installment = digits(formData.get(plan ? "monthly" : "amount"));
  if (installment <= 0) {
    return { error: plan ? "Enter the monthly amount." : "Enter the amount." };
  }

  const date = dateISO(formData.get("occurred_on"));
  if (source === "wallet" && !date) return { error: "Pick the date you lent it." };

  let months = [`${(date ?? "").slice(0, 7)}-01`];
  if (plan) {
    const first = monthDate(formData.get("first_month"));
    const last = monthDate(formData.get("last_month"));
    if (!first || !last) return { error: "Pick the first and last months." };
    if (last < first) return { error: "Last month can't be before the first." };
    months = monthRange(first, last);
    if (months.length > 60) return { error: "A plan can run for 60 months at most." };
  }

  const walletId = optInt(formData.get("wallet_id"));
  if (source === "wallet" && !walletId) return { error: "Choose which wallet it came from." };

  const providerId = optInt(formData.get("provider_id"));
  if (source === "paylater") {
    const providers = await getPaylaterProviders();
    if (!providers.some((p) => p.id === providerId)) return { error: "Pick a provider." };
  }

  const sb = supabaseServer();
  const meta: LoanMeta = { source, plan };

  if (source === "wallet") {
    const categoryId = await lendingCategoryId();
    if (categoryId === null) return { error: "Could not set up the Lending category." };
    const { data: expense } = await sb
      .from("transactions")
      .insert({
        occurred_on: date,
        type: "expense",
        amount: installment * months.length,
        description: person,
        category_id: categoryId,
        source_wallet_id: walletId,
        dest_wallet_id: null,
      })
      .select("id")
      .maybeSingle();
    if (!expense) return { error: "Could not save that loan." };
    meta.expenseTxnId = Number(expense.id);
  }

  let loanId = 0;
  // Every step undoes the ones before it, so a failure never leaves half a loan behind.
  const rollback = async (): Promise<LoanState> => {
    if (meta.itemId) await sb.from("paylater_items").delete().eq("id", meta.itemId);
    if (loanId) await sb.from("loans").delete().eq("id", loanId);
    if (meta.expenseTxnId) await sb.from("transactions").delete().eq("id", meta.expenseTxnId);
    return { error: "Could not save that loan." };
  };

  const { data: created } = await sb
    .from("loans")
    .insert({ person, lender: null, installment, note, deadline: null })
    .select("id")
    .maybeSingle();
  if (!created) return rollback();
  loanId = Number(created.id);

  const { error: scheduleError } = await sb.from("loan_payments").insert(
    months.map((month) => ({ loan_id: loanId, period_month: month, paid: false }))
  );
  if (scheduleError) return rollback();

  if (source === "paylater") {
    const { data: item } = await sb
      .from("paylater_items")
      .insert({
        item: note ?? `Loan to ${person}`,
        monthly_amount: installment,
        first_month_date: months[0],
        last_month_date: months[months.length - 1],
        provider_id: providerId,
        note: null,
      })
      .select("id")
      .maybeSingle();
    if (!item) return rollback();
    meta.itemId = Number(item.id);
  }

  try {
    await saveMeta(loanId, meta);
  } catch {
    return rollback();
  }

  revalidateLoans();
  return { ok: true, nonce: Date.now() };
}

/**
 * Keep what a loan created in step with it: the Lending expense matches the amount lent, and a
 * paylater loan's installment matches the monthly amount and months.
 */
async function syncLinked(loanId: number): Promise<void> {
  const meta = loanMeta(await getSettings(), loanId);
  if (!meta) return;

  const sb = supabaseServer();
  const [{ data: loan }, { data: slots }] = await Promise.all([
    sb.from("loans").select("person, installment").eq("id", loanId).maybeSingle(),
    sb.from("loan_payments").select("period_month").eq("loan_id", loanId),
  ]);
  if (!loan || !slots?.length) return;
  const months = slots.map((s) => String(s.period_month)).sort();

  if (meta.expenseTxnId) {
    await sb
      .from("transactions")
      .update({ amount: Number(loan.installment) * months.length, description: loan.person })
      .eq("id", meta.expenseTxnId);
  }
  if (meta.itemId) {
    await sb
      .from("paylater_items")
      .update({
        monthly_amount: Number(loan.installment),
        first_month_date: months[0],
        last_month_date: months[months.length - 1],
      })
      .eq("id", meta.itemId);
  }
}

/** Edit who, what and how much. Money already collected is not rewritten. */
export async function updateLoan(
  id: number,
  _prev: LoanState,
  formData: FormData
): Promise<LoanState> {
  const person = text(formData.get("person"));
  const installment = digits(formData.get("installment"));
  if (!person) return { error: "Enter who owes you." };
  if (installment <= 0) return { error: "Enter the amount." };

  const sb = supabaseServer();
  const patch: Record<string, unknown> = {
    person,
    installment,
    note: text(formData.get("note")) || null,
  };
  // Only loans that already carry a "via" offer the field.
  if (formData.has("lender")) patch.lender = text(formData.get("lender")) || null;
  const { error } = await sb.from("loans").update(patch).eq("id", id);
  if (error) return { error: "Could not save those changes." };

  // A new monthly figure moves each month's finish line.
  const { data: slots } = await sb
    .from("loan_payments")
    .select("id, amount")
    .eq("loan_id", id);
  for (const slot of slots ?? []) {
    if (slot.amount == null) continue;
    await sb
      .from("loan_payments")
      .update({ paid: Number(slot.amount) >= installment })
      .eq("id", slot.id);
  }

  await syncLinked(id);
  revalidateLoans();
  return { ok: true, nonce: Date.now() };
}

/**
 * Delete a loan.
 *
 * Loans recorded here keep their booked history, because that money really moved; the one
 * exception is a wallet loan with nothing collected, whose Lending expense goes with it.
 * Older loans have no such record and, as before, take their collection rows with them.
 */
export async function deleteLoan(id: number, formData: FormData): Promise<void> {
  const sb = supabaseServer();
  const meta = loanMeta(await getSettings(), id);

  const { data: payments } = await sb
    .from("loan_payments")
    .select("id, paid, amount, income_txn_id")
    .eq("loan_id", id);
  const paymentIds = (payments ?? []).map((p) => Number(p.id));
  const { data: collections } = paymentIds.length
    ? await sb.from("loan_collections").select("txn_id").in("payment_id", paymentIds)
    : { data: [] };

  if (!meta) {
    const txnIds = [
      ...(payments ?? []).map((p) => p.income_txn_id as number | null),
      ...(collections ?? []).map((c) => c.txn_id as number | null),
    ].filter((v): v is number => v != null);
    if (txnIds.length > 0) await sb.from("transactions").delete().in("id", txnIds);
  }

  const collected =
    (collections ?? []).length > 0 ||
    (payments ?? []).some((p) => p.paid || Number(p.amount ?? 0) > 0);
  if (meta?.expenseTxnId && !collected) {
    await sb.from("transactions").delete().eq("id", meta.expenseTxnId);
  }

  // Only the schedule goes; expenses already booked by paying it stay in history.
  if (meta?.itemId && formData.get("delete_installment") === "1") {
    await sb.from("paylater_items").delete().eq("id", meta.itemId);
  }

  await sb.from("loans").delete().eq("id", id);
  if (meta) await saveMeta(id, null);
  revalidateLoans();
}

/**
 * Money that came back, against one scheduled month, booked as income.
 *
 * Any amount is accepted: less leaves the month open, more (a round-up) is recorded in full.
 * A month can be collected several times; each is its own income row and collection row.
 */
export async function gotPaid(
  _prev: LoanState,
  formData: FormData
): Promise<LoanState> {
  const loanId = optInt(formData.get("loan_id"));
  const month = monthDate(formData.get("period_month"));
  if (!loanId || !month) return { error: "Nothing to collect." };

  const amount = digits(formData.get("amount"));
  if (amount <= 0) return { error: "Enter an amount." };
  const walletId = optInt(formData.get("wallet_id"));
  if (!walletId) return { error: "Choose which wallet received it." };
  const occurredOn = dateISO(formData.get("occurred_on"));
  if (!occurredOn) return { error: "Pick the date." };

  // Checked before the first write (ATLAS.md §11).
  const categoryId = await resolveCategoryId("cat_loan");
  if (categoryId === null) return { error: unmappedError("cat_loan") };

  const loan = (await getLoans()).find((l) => l.id === loanId);
  if (!loan) return { error: "That loan no longer exists." };

  const sb = supabaseServer();
  const { data: slot } = await sb
    .from("loan_payments")
    .select("id, amount, paid")
    .eq("loan_id", loanId)
    .eq("period_month", month)
    .maybeSingle();
  if (!slot) return { error: "That month is no longer scheduled." };
  const already = Number(slot.amount ?? (slot.paid ? loan.installment : 0));

  const { data: created } = await sb
    .from("transactions")
    .insert({
      occurred_on: occurredOn,
      type: "income",
      amount,
      // The description is the person's name (ATLAS.md §3.5).
      description: loan.person,
      category_id: categoryId,
      source_wallet_id: null,
      dest_wallet_id: walletId,
    })
    .select("id")
    .maybeSingle();
  if (!created) return { error: "Could not record that payment." };

  const { error } = await sb.from("loan_collections").insert({
    payment_id: slot.id,
    amount,
    occurred_on: occurredOn,
    txn_id: Number(created.id),
  });
  if (error) {
    await sb.from("transactions").delete().eq("id", created.id);
    return { error: "Could not record that payment." };
  }

  const total = already + amount;
  await sb
    .from("loan_payments")
    .update({ paid: total >= loan.installment, amount: total })
    .eq("id", slot.id);

  revalidateLoans();
  return { ok: true, nonce: Date.now() };
}

/**
 * Undo one collection: delete the income row it booked, drop it, re-total its month.
 *
 * Undoing the only collection leaves the month uncollected; undoing one of several reopens
 * the month for what is left.
 */
export async function undoLoanCollection(formData: FormData): Promise<void> {
  const id = optInt(formData.get("collection_id"));
  if (!id) return;

  const sb = supabaseServer();
  const { data: collection } = await sb
    .from("loan_collections")
    .select("id, payment_id, txn_id")
    .eq("id", id)
    .maybeSingle();
  if (!collection) return;

  if (collection.txn_id) {
    await sb.from("transactions").delete().eq("id", collection.txn_id);
  }
  await sb.from("loan_collections").delete().eq("id", collection.id);

  await retotalPayment(Number(collection.payment_id));
  revalidateLoans();
}

/**
 * Re-sum a schedule slot from the collections still standing against it.
 *
 * The stored total is derived, never adjusted in place: rebuilding it from the rows is what
 * keeps `paid` honest whichever collection was undone.
 */
async function retotalPayment(paymentId: number): Promise<void> {
  const sb = supabaseServer();
  const { data: payment } = await sb
    .from("loan_payments")
    .select("id, loan_id")
    .eq("id", paymentId)
    .maybeSingle();
  if (!payment) return;

  const loans = await getLoans();
  const installment =
    loans.find((l) => l.id === Number(payment.loan_id))?.installment ?? 0;

  const { data: rows } = await sb
    .from("loan_collections")
    .select("amount")
    .eq("payment_id", paymentId);

  const total = ((rows ?? []) as { amount: number }[]).reduce(
    (sum, r) => sum + Number(r.amount),
    0
  );

  await sb
    .from("loan_payments")
    .update({
      paid: total > 0 && total >= installment,
      amount: total > 0 ? total : null,
      income_txn_id: null,
    })
    .eq("id", paymentId);
}

/** Un-collect a whole month: delete every income row it booked, then reset the slot. */
export async function uncollectLoanMonth(formData: FormData): Promise<void> {
  const loanId = optInt(formData.get("loan_id"));
  const month = monthDate(formData.get("period_month"));
  if (!loanId || !month) return;

  const sb = supabaseServer();
  const { data: payment } = await sb
    .from("loan_payments")
    .select("id, income_txn_id")
    .eq("loan_id", loanId)
    .eq("period_month", month)
    .maybeSingle();
  if (!payment) return;

  const { data: collections } = await sb
    .from("loan_collections")
    .select("txn_id")
    .eq("payment_id", payment.id);

  const txnIds = [
    payment.income_txn_id as number | null,
    ...((collections ?? []) as { txn_id: number | null }[]).map((c) => c.txn_id),
  ].filter((v): v is number => v != null);

  if (txnIds.length > 0) {
    await sb.from("transactions").delete().in("id", txnIds);
  }
  await sb.from("loan_collections").delete().eq("payment_id", payment.id);
  await sb
    .from("loan_payments")
    .update({ paid: false, income_txn_id: null, amount: null })
    .eq("id", payment.id);

  revalidateLoans();
}

/** Add a month to the schedule. */
export async function scheduleLoanMonth(formData: FormData): Promise<void> {
  const loanId = optInt(formData.get("loan_id"));
  const month = monthDate(formData.get("period_month"));
  if (!loanId || !month) return;

  await supabaseServer()
    .from("loan_payments")
    .upsert(
      { loan_id: loanId, period_month: month, paid: false },
      { onConflict: "loan_id,period_month" }
    );

  await syncLinked(loanId);
  revalidateLoans();
}

/**
 * Remove a month from the schedule. Anything collected against it must be undone first —
 * including a partial, which leaves `paid` false but still has income rows behind it that
 * deleting the slot would cascade away and orphan.
 */
export async function unscheduleLoanMonth(formData: FormData): Promise<void> {
  const loanId = optInt(formData.get("loan_id"));
  const month = monthDate(formData.get("period_month"));
  if (!loanId || !month) return;

  const sb = supabaseServer();
  const { data: payment } = await sb
    .from("loan_payments")
    .select("id")
    .eq("loan_id", loanId)
    .eq("period_month", month)
    .eq("paid", false)
    .maybeSingle();
  if (!payment) return;

  const { count } = await sb
    .from("loan_collections")
    .select("id", { count: "exact", head: true })
    .eq("payment_id", payment.id);
  if (count) return;

  // The last month stays: a loan with no schedule would have nothing left to collect.
  const { count: scheduled } = await sb
    .from("loan_payments")
    .select("id", { count: "exact", head: true })
    .eq("loan_id", loanId);
  if ((scheduled ?? 0) <= 1) return;

  await sb.from("loan_payments").delete().eq("id", payment.id);
  await syncLinked(loanId);

  revalidateLoans();
}
