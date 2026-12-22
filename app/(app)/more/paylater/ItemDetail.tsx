"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import ConfirmDeleteButton from "@/components/ConfirmDeleteButton";
import MoneyInput from "@/components/MoneyInput";
import MonthPicker from "@/components/MonthPicker";
import SubmitButton from "@/components/SubmitButton";
import { Check, Pencil, X } from "@/components/icons";
import { formatMonthShort, formatRupiah, todayISO } from "@/lib/format";
import { scheduleMonths } from "@/lib/paylater";
import type { PaylaterProvider, Wallet } from "@/lib/types";
import {
  deletePaylaterItem,
  payPaylaterMonth,
  unpayPaylaterMonth,
  updatePaylaterItem,
  type InstallmentState,
} from "./actions";
import { addMonths, monthSpan } from "./months";
import type { Row } from "./ProviderCard";

const EMPTY: InstallmentState = {};

/**
 * Everything about one item that is off the card face: the month-by-month strip, pay or un-pay
 * any single month, edit and delete.
 */
export default function ItemDetail({
  row,
  monthKey,
  wallets,
  providers,
}: {
  row: Row;
  monthKey: string;
  wallets: Wallet[];
  providers: PaylaterProvider[];
}) {
  const { item, payments } = row;
  const months = scheduleMonths(item);
  const [editing, setEditing] = useState(false);
  const [month, setMonth] = useState(
    months.includes(monthKey) ? monthKey : months[0]
  );

  if (editing) {
    return (
      <EditForm
        item={item}
        providers={providers}
        onDone={() => setEditing(false)}
      />
    );
  }

  const paid = month in payments;
  const booked = payments[month];
  const recorded = Object.values(payments).filter((v) => v != null).length;

  return (
    <div className="space-y-3">
      <div>
        <p className="text-[13px] text-ink-500">
          <span className="tabular-nums">{formatRupiah(item.monthly_amount)}</span> a
          month · {row.monthsLeft} of {row.totalMonths} months left
          {row.forPerson && ` · for ${row.forPerson}`}
        </p>
        {item.note && <p className="text-[13px] text-ink-500">{item.note}</p>}
      </div>

      <div className="flex flex-wrap gap-1">
        {months.map((m) => {
          const isPaid = m in payments;
          return (
            <button
              key={m}
              type="button"
              onClick={() => setMonth(m)}
              aria-pressed={month === m}
              aria-label={`${formatMonthShort(m)}, ${isPaid ? "paid" : "unpaid"}`}
              className={`inline-flex min-h-11 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold ${
                isPaid
                  ? "bg-lime-200 text-forest-800"
                  : m === monthKey
                    ? "bg-warning-100 text-warning-600"
                    : "bg-cream-200 text-ink-500"
              } ${month === m ? "ring-2 ring-forest-800" : ""}`}
            >
              {isPaid && <Check size={12} />}
              {formatMonthShort(m)}
            </button>
          );
        })}
      </div>

      <div className="space-y-2 rounded-[var(--radius-input)] bg-cream-100 p-3">
        {paid ? (
          <>
            <p className="text-[13px] text-ink-700">
              {formatMonthShort(month)} paid ·{" "}
              {booked == null ? (
                "no expense recorded"
              ) : (
                <strong className="tabular-nums">{formatRupiah(booked)}</strong>
              )}
            </p>
            <form action={unpayPaylaterMonth}>
              <input type="hidden" name="item_id" value={item.id} />
              <input type="hidden" name="month" value={month} />
              <SubmitButton className="btn btn-sm btn-ghost w-full">
                Undo this payment
              </SubmitButton>
            </form>
          </>
        ) : (
          <form key={month} action={payPaylaterMonth} className="space-y-2">
            <input type="hidden" name="item_id" value={item.id} />
            <input type="hidden" name="month" value={month} />

            <div className="label">Pay {formatMonthShort(month)}</div>

            <select
              name="wallet_id"
              defaultValue={wallets[0]?.id ?? ""}
              aria-label="Pay from wallet"
              className="field"
            >
              <option value="">Choose a wallet</option>
              {wallets.map((w) => (
                <option key={w.id} value={String(w.id)}>
                  {w.name}
                </option>
              ))}
            </select>

            <input
              type="date"
              name="occurred_on"
              defaultValue={todayISO()}
              aria-label="Payment date"
              className="field"
            />

            <SubmitButton className="btn btn-primary btn-sm w-full">
              <span className="tabular-nums">Pay {formatRupiah(item.monthly_amount)}</span>
            </SubmitButton>

            <SubmitButton
              name="skip_transaction"
              value="1"
              className="btn btn-sm btn-ghost w-full"
            >
              Already paid elsewhere (no expense)
            </SubmitButton>
          </form>
        )}
      </div>

      <button
        type="button"
        onClick={() => setEditing(true)}
        className="btn btn-outline w-full"
      >
        <Pencil size={18} />
        Edit installment
      </button>

      <ConfirmDeleteButton
        variant="block"
        triggerLabel="Delete installment"
        action={deletePaylaterItem.bind(null, item.id)}
        message={
          <>
            Delete <strong>{item.item}</strong>?{" "}
            {recorded > 0
              ? `The ${recorded} ${recorded === 1 ? "expense" : "expenses"} it recorded ${
                  recorded === 1 ? "is" : "are"
                } deleted from your history too.`
              : "It has recorded no expense, so nothing else goes with it."}{" "}
            This can&rsquo;t be undone.
          </>
        }
      />
    </div>
  );
}

/** The edit form. Split out so its `useActionState` is scoped to the form's own lifetime. */
function EditForm({
  item,
  providers,
  onDone,
}: {
  item: Row["item"];
  providers: PaylaterProvider[];
  onDone: () => void;
}) {
  const [state, formAction] = useActionState(
    updatePaylaterItem.bind(null, item.id),
    EMPTY
  );
  const [first, setFirst] = useState(item.first_month_date.slice(0, 7));
  const [months, setMonths] = useState(
    String(
      monthSpan(item.first_month_date.slice(0, 7), item.last_month_date.slice(0, 7))
    )
  );
  const lastNonce = useRef<number | undefined>(undefined);

  const n = parseInt(months, 10);
  const last = n >= 1 ? addMonths(first, n - 1) : "";
  const backwards = !last;

  useEffect(() => {
    if (!state.ok || !state.nonce || state.nonce === lastNonce.current) return;
    lastNonce.current = state.nonce;
    onDone();
  }, [state, onDone]);

  return (
    <form
      action={formAction}
      className="space-y-2"
    >
      <div className="flex items-center justify-between">
        <span className="label">Edit installment</span>
        <button
          type="button"
          onClick={onDone}
          aria-label="Cancel edit"
          className="-m-2 p-2 text-ink-500"
        >
          <X size={18} />
        </button>
      </div>

      <label className="block">
        <span className="label mb-1 block">Item</span>
        <input
          name="item"
          defaultValue={item.item}
          required
          autoComplete="off"
          className="field"
        />
      </label>

      <label className="block">
        <span className="label mb-1 block">Per month</span>
        <MoneyInput
          name="monthly_amount"
          defaultValue={item.monthly_amount}
          ariaLabel="Amount per month"
        />
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="label mb-1 block">First month</span>
          <MonthPicker name="first_month_date" value={first} onChange={setFirst} />
        </label>
        <label className="block">
          <span className="label mb-1 block">Total months</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={120}
            value={months}
            onChange={(e) => setMonths(e.target.value)}
            className="field"
          />
          <input type="hidden" name="last_month_date" value={last} />
        </label>
      </div>
      <p className="text-[13px] text-ink-500">
        {last ? `Last payment is due ${last}.` : "Enter how many monthly payments."}
      </p>

      <label className="block">
        <span className="label mb-1 block">Provider</span>
        <select
          name="provider_id"
          defaultValue={item.provider_id ?? ""}
          className="field"
        >
          <option value="">None</option>
          {providers.map((p) => (
            <option key={p.id} value={String(p.id)}>
              {p.name}
            </option>
          ))}
        </select>
      </label>

      <label className="block">
        <span className="label mb-1 block">Note</span>
        <input
          name="note"
          defaultValue={item.note ?? ""}
          placeholder="Optional"
          autoComplete="off"
          className="field"
        />
      </label>

      <p className="text-[13px] text-ink-500">
        Months you&rsquo;ve already paid keep the expense they created. Only
        future months use the new amount.
      </p>

      {state.error && (
        <p
          role="alert"
          className="rounded-[var(--radius-input)] bg-negative-100 px-3 py-2 text-[13px] font-medium text-negative-600"
        >
          {state.error}
        </p>
      )}

      <SubmitButton
        className="btn btn-primary btn-sm w-full"
        pendingChildren="Saving…"
        disabled={backwards}
      >
        Save changes
      </SubmitButton>
    </form>
  );
}
