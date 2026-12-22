"use client";

import { useActionState, useEffect, useState } from "react";
import MoneyInput from "@/components/MoneyInput";
import SubmitButton from "@/components/SubmitButton";
import { Check, CircleHalf, Trash } from "@/components/icons";
import {
  formatDateShort,
  formatMonthShort,
  formatRupiah,
} from "@/lib/format";
import { slotCollected } from "@/lib/loans";
import type { Wallet } from "@/lib/types";
import {
  deleteLoan,
  scheduleLoanMonth,
  uncollectLoanMonth,
  undoLoanCollection,
  unscheduleLoanMonth,
  updateLoan,
  type LoanState,
} from "./actions";
import GotPaidForm from "./GotPaidForm";
import type { LoanRow } from "./PersonCard";

const EMPTY: LoanState = {};

const nextMonth = (month: string) => {
  const y = parseInt(month.slice(0, 4), 10);
  const m = parseInt(month.slice(5, 7), 10);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
};

export default function LoanDetail({
  row,
  wallets,
  onDone,
}: {
  row: LoanRow;
  wallets: Wallet[];
  onDone: () => void;
}) {
  const { loan, schedule, collections, meta, plan } = row;
  const [monthId, setMonthId] = useState<number | null>(null);
  const selected = schedule.find((p) => p.id === monthId);
  const last = schedule[schedule.length - 1]?.period_month;
  const monthOf = new Map(schedule.map((p) => [p.id, p.period_month]));
  // Months marked paid before collections were listed one by one have only a month to undo.
  const unlisted = schedule.filter(
    (p) =>
      slotCollected(loan.installment, p) > 0 &&
      !collections.some((c) => c.payment_id === p.id)
  );

  return (
    <div className="space-y-4">
      <div>
        <div className="font-display text-[24px] font-extrabold tracking-[-0.03em] text-ink-900 tabular-nums">
          {formatRupiah(row.left)}
        </div>
        <p className="text-[13px] text-ink-500">
          {row.status}
          {plan && (
            <span className="tabular-nums"> · {formatRupiah(loan.installment)}/mo</span>
          )}
          {meta && ` · lent from ${meta.source === "wallet" ? "a wallet" : "paylater"}`}
        </p>
        {(loan.note || loan.lender) && (
          <p className="text-[13px] text-ink-500">
            {[loan.note, loan.lender && `via ${loan.lender}`].filter(Boolean).join(" · ")}
          </p>
        )}
      </div>

      {plan && (
        <div>
          <div className="label mb-1">Months</div>
          <div className="flex flex-wrap gap-1">
            {schedule.map((p) => {
              const got = slotCollected(loan.installment, p);
              const done = got >= loan.installment;
              const partial = !done && got > 0;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setMonthId((id) => (id === p.id ? null : p.id))}
                  aria-pressed={monthId === p.id}
                  aria-label={`${formatMonthShort(p.period_month)}, ${
                    done ? "collected" : partial ? "partly collected" : "not collected"
                  }`}
                  className={`inline-flex min-h-11 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold ${
                    done
                      ? "bg-lime-200 text-forest-800"
                      : partial
                        ? "bg-warning-100 text-warning-600"
                        : "bg-cream-200 text-ink-500"
                  } ${monthId === p.id ? "ring-2 ring-forest-800" : ""}`}
                >
                  {done && <Check size={12} />}
                  {partial && <CircleHalf size={12} />}
                  {formatMonthShort(p.period_month)}
                </button>
              );
            })}
            {last && schedule.length < 60 && (
              <form action={scheduleLoanMonth} className="contents">
                <input type="hidden" name="loan_id" value={loan.id} />
                <input type="hidden" name="period_month" value={nextMonth(last)} />
                <button
                  type="submit"
                  className="inline-flex min-h-11 items-center rounded-full border border-dashed border-[var(--border-default)] px-2.5 text-[11px] font-semibold text-forest-800"
                >
                  + {formatMonthShort(nextMonth(last))}
                </button>
              </form>
            )}
          </div>

          {selected && (
            <div className="mt-2 space-y-2 rounded-[var(--radius-input)] bg-cream-100 p-3">
              {slotCollected(loan.installment, selected) < loan.installment && (
                <GotPaidForm
                  key={selected.id}
                  loan={loan}
                  slot={selected}
                  plan
                  wallets={wallets}
                  onSaved={() => setMonthId(null)}
                />
              )}
              {slotCollected(loan.installment, selected) === 0 && schedule.length > 1 && (
                <form action={unscheduleLoanMonth}>
                  <input type="hidden" name="loan_id" value={loan.id} />
                  <input type="hidden" name="period_month" value={selected.period_month} />
                  <SubmitButton className="btn btn-sm btn-ghost w-full text-negative-600">
                    Remove {formatMonthShort(selected.period_month)} from the plan
                  </SubmitButton>
                </form>
              )}
              {slotCollected(loan.installment, selected) >= loan.installment && (
                <p className="text-[13px] text-ink-500">
                  {formatMonthShort(selected.period_month)} is collected. Undo it below.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      <div>
        <div className="label mb-1">Collected</div>
        {collections.length === 0 && unlisted.length === 0 ? (
          <p className="text-[13px] text-ink-500">Nothing yet.</p>
        ) : (
          <ul className="space-y-1">
            {collections.map((c) => (
              <li
                key={c.id}
                className="flex items-center justify-between gap-2 text-[13px] text-ink-700"
              >
                <span className="tabular-nums">
                  {formatRupiah(c.amount)}
                  <span className="text-ink-500">
                    {" "}
                    · {formatDateShort(c.occurred_on)}
                    {plan && ` · for ${formatMonthShort(monthOf.get(c.payment_id) ?? "")}`}
                  </span>
                </span>
                <form action={undoLoanCollection}>
                  <input type="hidden" name="collection_id" value={c.id} />
                  <SubmitButton className="btn btn-sm btn-ghost">Undo</SubmitButton>
                </form>
              </li>
            ))}
            {unlisted.map((p) => (
              <li
                key={`slot-${p.id}`}
                className="flex items-center justify-between gap-2 text-[13px] text-ink-700"
              >
                <span className="tabular-nums">
                  {formatRupiah(slotCollected(loan.installment, p))}
                  <span className="text-ink-500"> · {formatMonthShort(p.period_month)}</span>
                </span>
                <form action={uncollectLoanMonth}>
                  <input type="hidden" name="loan_id" value={loan.id} />
                  <input type="hidden" name="period_month" value={p.period_month} />
                  <SubmitButton className="btn btn-sm btn-ghost">Undo</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        )}
      </div>

      <EditLoan row={row} onSaved={onDone} />
      <DeleteLoan row={row} />
    </div>
  );
}

function EditLoan({ row, onSaved }: { row: LoanRow; onSaved: () => void }) {
  const { loan, plan } = row;
  const [editing, setEditing] = useState(false);
  const [state, formAction] = useActionState(updateLoan.bind(null, loan.id), EMPTY);

  useEffect(() => {
    if (state.ok) onSaved();
  }, [state.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!editing) {
    return (
      <button type="button" onClick={() => setEditing(true)} className="btn btn-outline w-full">
        Edit
      </button>
    );
  }

  return (
    <form
      action={formAction}
      // Keeps what was typed and picked when a save is rejected (React resets forms otherwise).
      onReset={(e) => e.preventDefault()}
      className="space-y-3"
    >
      <label className="block">
        <span className="label mb-1 block">Person</span>
        <input name="person" defaultValue={loan.person} required className="field" />
      </label>
      <label className="block">
        <span className="label mb-1 block">Note</span>
        <input name="note" defaultValue={loan.note ?? ""} className="field" />
      </label>
      {loan.lender && (
        <label className="block">
          <span className="label mb-1 block">Via</span>
          <input name="lender" defaultValue={loan.lender} className="field" />
        </label>
      )}
      <label className="block">
        <span className="label mb-1 block">{plan ? "Per month" : "Amount"}</span>
        <MoneyInput name="installment" ariaLabel="Loan amount" defaultValue={loan.installment} />
      </label>
      {state.error && (
        <p role="alert" className="text-[13px] font-medium text-negative-600">
          {state.error}
        </p>
      )}
      <SubmitButton className="btn btn-primary w-full" pendingChildren="Saving…">
        Save
      </SubmitButton>
    </form>
  );
}

/** Its own confirm, not ConfirmDeleteButton: the installment choice has to submit with it. */
function DeleteLoan({ row }: { row: LoanRow }) {
  const { loan, meta, collections } = row;
  const [confirming, setConfirming] = useState(false);
  const collected =
    collections.length > 0 || row.schedule.some((p) => slotCollected(loan.installment, p) > 0);

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="btn btn-ghost w-full text-negative-600"
      >
        <Trash size={18} />
        Delete loan
      </button>
    );
  }

  const effect = !meta
    ? collected
      ? "The income recorded for its collections is deleted from your history too."
      : "Nothing has been collected against it yet."
    : meta.source === "paylater"
      ? "Payments already booked stay in your history."
      : collected
        ? "The money lent and collected stays in your history."
        : "Its Lending expense is removed, so the wallet gets the money back.";

  return (
    <form
      action={deleteLoan.bind(null, loan.id)}
      className="rounded-[var(--radius-input)] bg-negative-100 p-3"
    >
      <p className="text-[13px] text-negative-600">
        Delete this loan? {effect} This can&rsquo;t be undone.
      </p>
      {meta?.itemId && (
        <label className="mt-2 flex min-h-11 items-center gap-2 text-[13px] text-ink-900">
          <input type="checkbox" name="delete_installment" value="1" className="h-5 w-5" />
          Also delete the installment on My Installment
        </label>
      )}
      <div className="mt-2 flex gap-2">
        <SubmitButton className="btn btn-sm bg-negative-500 text-white" pendingChildren="Deleting…">
          Delete
        </SubmitButton>
        <button type="button" onClick={() => setConfirming(false)} className="btn btn-sm btn-ghost">
          Cancel
        </button>
      </div>
    </form>
  );
}
