// Due-date rules for recurring entries. Pure: the Add sheet, Home and the actions share it.

import type { Category, RecurringEntry, Wallet } from "./types";

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** The occurrence after `due`. Monthly aims for `dueDay`, so the 31st survives a short February. */
export function nextDueDate(
  due: string,
  period: RecurringEntry["period"],
  dueDay: number
): string {
  if (period === "weekly") return addDays(due, 7);
  const [y, m] = due.split("-").map(Number);
  // `m` is 1-based, so as a 0-based index it already names the NEXT month.
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(dueDay, lastDay))).toISOString().slice(0, 10);
}

export interface RecurringItem extends RecurringEntry {
  category: Category;
  wallet: Wallet;
}

/**
 * Entries due on or before `until`, oldest first.
 *
 * One whose category or wallet was archived or deleted is paused: it has nowhere to book.
 * Each entry appears once, at its oldest open date; saving or skipping that reveals the next.
 */
export function dueEntries(
  entries: RecurringEntry[],
  categories: Category[],
  wallets: Wallet[],
  until: string
): RecurringItem[] {
  return entries
    .filter((e) => e.next_due <= until)
    .flatMap((e) => {
      const category = categories.find((c) => c.id === e.category_id && !c.archived);
      const wallet = wallets.find((w) => w.id === e.wallet_id && !w.archived);
      return category && wallet ? [{ ...e, category, wallet }] : [];
    })
    .sort((a, b) =>
      a.next_due === b.next_due ? a.id - b.id : a.next_due < b.next_due ? -1 : 1
    );
}
