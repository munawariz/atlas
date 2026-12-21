"use server";

import { revalidatePath } from "next/cache";
import { nextDueDate } from "@/lib/recurring";
import { isMissingTable, supabaseServer } from "@/lib/supabaseServer";
import { digits, optInt } from "@/lib/txnForm";
import type { RecurringEntry } from "@/lib/types";

export interface RecurringState {
  ok?: boolean;
  error?: string;
  nonce?: number;
}

function parseRecurringForm(formData: FormData) {
  const amount = digits(formData.get("amount"));
  const category_id = optInt(formData.get("category_id"));
  const wallet_id = optInt(formData.get("wallet_id"));
  const next_due = String(formData.get("next_due") ?? "").trim();
  if (!category_id) return { error: "Choose a category." };
  if (!wallet_id) return { error: "Choose a wallet." };
  if (amount <= 0) return { error: "Enter an amount." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(next_due)) return { error: "Pick the next due date." };

  return {
    row: {
      category_id,
      wallet_id,
      amount,
      description: String(formData.get("description") ?? "").trim() || null,
      period: formData.get("period") === "weekly" ? "weekly" : "monthly",
      next_due,
      due_day: parseInt(next_due.slice(8), 10),
    },
  };
}

function saveError(error: { code?: string }): RecurringState {
  return {
    error: isMissingTable(error)
      ? "The recurring table is missing. Run the database migration first."
      : "Could not save that entry.",
  };
}

/** The layout feeds the Add sheet's due list, so every change refreshes it. */
function revalidateRecurring() {
  revalidatePath("/", "layout");
}

export async function addRecurring(
  _prev: RecurringState,
  formData: FormData
): Promise<RecurringState> {
  const { row, error } = parseRecurringForm(formData);
  if (!row) return { error };

  const { error: dbError } = await supabaseServer().from("recurring_entries").insert(row);
  if (dbError) return saveError(dbError);

  revalidateRecurring();
  return { ok: true, nonce: Date.now() };
}

export async function updateRecurring(
  entry: Pick<RecurringEntry, "id" | "period" | "next_due" | "due_day">,
  _prev: RecurringState,
  formData: FormData
): Promise<RecurringState> {
  const { row, error } = parseRecurringForm(formData);
  if (!row) return { error };

  // An untouched date keeps its day: an entry for the 31st showing 28 Feb must stay on the 31st.
  // Weekly entries drift off theirs, so one turning monthly takes the day it shows.
  if (entry.period === "monthly" && row.next_due === entry.next_due) row.due_day = entry.due_day;

  const { error: dbError } = await supabaseServer()
    .from("recurring_entries")
    .update(row)
    .eq("id", entry.id);
  if (dbError) return saveError(dbError);

  revalidateRecurring();
  return { ok: true, nonce: Date.now() };
}

/** Stops the schedule. Transactions it already booked stay in the ledger. */
export async function deleteRecurring(id: number): Promise<void> {
  const { error } = await supabaseServer().from("recurring_entries").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidateRecurring();
}

/** Moves past one occurrence without booking it. Does nothing if that date is already handled. */
export async function skipRecurring(
  entry: Pick<RecurringEntry, "id" | "next_due" | "period" | "due_day">
): Promise<RecurringState> {
  const { error } = await supabaseServer()
    .from("recurring_entries")
    .update({ next_due: nextDueDate(entry.next_due, entry.period, entry.due_day) })
    .eq("id", entry.id)
    .eq("next_due", entry.next_due);
  if (error) return { error: "Could not skip that entry." };

  revalidateRecurring();
  return { ok: true };
}
