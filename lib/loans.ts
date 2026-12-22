// Pure lending math and the loan metadata kept in app_settings. No imports, so
// scripts/test-loans.mjs can load it.

export interface Slot {
  paid: boolean;
  /** Running total collected against the month; null = nothing yet. */
  amount: number | null;
}

/** What has come in against one scheduled month. */
export function slotCollected(installment: number, slot: Slot): number {
  return slot.amount ?? (slot.paid ? installment : 0);
}

/**
 * Totals for one loan. `left` is summed month by month and floors at 0 per month, so a
 * round-up on one month never reduces what the later ones expect.
 */
export function loanTotals(installment: number, slots: Slot[]) {
  let collected = 0;
  let left = 0;
  let monthsLeft = 0;
  for (const slot of slots) {
    const got = slotCollected(installment, slot);
    collected += got;
    if (got < installment) {
      left += installment - got;
      monthsLeft += 1;
    }
  }
  return {
    expected: slots.length * installment,
    collected,
    left,
    monthsLeft,
    finished: slots.length > 0 && left === 0,
  };
}

export interface LoanMeta {
  source: "wallet" | "paylater";
  /** True for a monthly plan; false for a single amount with no schedule. */
  plan: boolean;
  /** The Lending expense booked when the money left a wallet. */
  expenseTxnId?: number;
  /** The linked installment on My Installment. */
  itemId?: number;
}

export const loanMetaKey = (loanId: number) => `loan_meta_${loanId}`;

/** Null for loans recorded before this metadata existed (or an unreadable value). */
export function loanMeta(
  settings: Record<string, string>,
  loanId: number
): LoanMeta | null {
  const raw = settings[loanMetaKey(loanId)];
  if (!raw) return null;
  try {
    const meta = JSON.parse(raw) as LoanMeta;
    return meta && (meta.source === "wallet" || meta.source === "paylater") ? meta : null;
  } catch {
    return null;
  }
}

/** "today", "yesterday", "12 days ago", "3 months ago", "2 years ago". */
export function timeAgo(date: string, today: string): string {
  const days = Math.round((Date.parse(today) - Date.parse(date)) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  if (days < 365) {
    const months = Math.min(11, Math.floor(days / 30));
    return `${months} ${months === 1 ? "month" : "months"} ago`;
  }
  const years = Math.floor(days / 365);
  return `${years} ${years === 1 ? "year" : "years"} ago`;
}
