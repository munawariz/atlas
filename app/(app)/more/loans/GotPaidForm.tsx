"use client";

import { useActionState, useEffect } from "react";
import MoneyInput from "@/components/MoneyInput";
import SubmitButton from "@/components/SubmitButton";
import { formatMonth, formatRupiah, todayISO } from "@/lib/format";
import { slotCollected } from "@/lib/loans";
import type { Loan, LoanPayment, Wallet } from "@/lib/types";
import { gotPaid, type LoanState } from "./actions";

const EMPTY: LoanState = {};

/** Money that came back. A plan's month is prefilled with what it is still short. */
export default function GotPaidForm({
  loan,
  slot,
  plan,
  wallets,
  onSaved,
}: {
  loan: Loan;
  slot: LoanPayment;
  plan: boolean;
  wallets: Wallet[];
  onSaved: () => void;
}) {
  const [state, formAction] = useActionState(gotPaid, EMPTY);

  const owed = Math.max(0, loan.installment - slotCollected(loan.installment, slot));

  useEffect(() => {
    if (state.ok) onSaved();
  }, [state.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <form
      action={formAction}
      // Keeps what was typed and picked when a save is rejected (React resets forms otherwise).
      onReset={(e) => e.preventDefault()}
      className="space-y-3"
    >
      <input type="hidden" name="loan_id" value={loan.id} />
      <input type="hidden" name="period_month" value={slot.period_month} />

      <label className="block">
        <span className="label mb-1 block">
          Amount{plan && ` for ${formatMonth(slot.period_month)}`}
        </span>
        <MoneyInput
          name="amount"
          ariaLabel="Amount received"
          defaultValue={plan ? owed : null}
        />
        {owed > 0 && (
          <span className="mt-1.5 block text-[12px] text-ink-500">
            0 or blank records {formatRupiah(owed)}, what is still owed.
          </span>
        )}
      </label>

      <label className="block">
        <span className="label mb-1 block">Into wallet</span>
        <select name="wallet_id" defaultValue={wallets[0]?.id ?? ""} className="field">
          {wallets.map((w) => (
            <option key={w.id} value={String(w.id)}>
              {w.name}
            </option>
          ))}
        </select>
      </label>

      <label className="block">
        <span className="label mb-1 block">Date</span>
        <input type="date" name="occurred_on" defaultValue={todayISO()} className="field" />
      </label>

      {state.error && (
        <p
          role="alert"
          className="rounded-[var(--radius-input)] bg-negative-100 px-3 py-2 text-[13px] font-medium text-negative-600"
        >
          {state.error}
        </p>
      )}

      <SubmitButton className="btn btn-primary w-full" pendingChildren="Saving…">
        Got paid
      </SubmitButton>
    </form>
  );
}
