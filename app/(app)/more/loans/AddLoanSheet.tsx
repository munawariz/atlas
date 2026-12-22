"use client";

import { useActionState, useEffect, useState } from "react";
import FormSheet from "@/components/FormSheet";
import MoneyInput from "@/components/MoneyInput";
import MonthPicker from "@/components/MonthPicker";
import SubmitButton from "@/components/SubmitButton";
import { todayISO } from "@/lib/format";
import type { PaylaterProvider, Wallet } from "@/lib/types";
import { addLoan, type LoanState } from "./actions";

const EMPTY: LoanState = {};

export default function AddLoanSheet(props: {
  providers: PaylaterProvider[];
  wallets: Wallet[];
}) {
  return (
    <FormSheet triggerLabel="+ Add loan" title="Add loan">
      {(close) => <AddLoanForm {...props} onSaved={close} />}
    </FormSheet>
  );
}

function AddLoanForm({
  providers,
  wallets,
  onSaved,
}: {
  providers: PaylaterProvider[];
  wallets: Wallet[];
  onSaved: () => void;
}) {
  const [state, formAction] = useActionState(addLoan, EMPTY);
  const [source, setSource] = useState<"wallet" | "paylater">("wallet");
  const [monthly, setMonthly] = useState(false);
  const plan = source === "paylater" || monthly;
  const month = todayISO().slice(0, 7);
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
      <label className="block">
        <span className="label mb-1 block">Person</span>
        <input
          name="person"
          required
          autoComplete="off"
          className="field"
        />
      </label>

      <label className="block">
        <span className="label mb-1 block">Note</span>
        <input
          name="note"
          placeholder="Optional"
          autoComplete="off"
          className="field"
        />
      </label>

      <div>
        <span className="label mb-1 block">Lent from</span>
        <input type="hidden" name="source" value={source} />
        <div className="flex gap-2">
          {(["wallet", "paylater"] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setSource(key)}
              aria-pressed={source === key}
              className={`chip ${source === key ? "chip-on" : ""}`}
            >
              {key === "wallet" ? "Wallet" : "Paylater"}
            </button>
          ))}
        </div>
      </div>

      {source === "wallet" ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="label mb-1 block">Wallet</span>
              <select
                name="wallet_id"
                defaultValue={wallets[0]?.id}
                className="field"
              >
                {wallets.map((w) => (
                  <option key={w.id} value={String(w.id)}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="label mb-1 block">Date</span>
              <input
                type="date"
                name="occurred_on"
                defaultValue={todayISO()}
                className="field"
              />
            </label>
          </div>
          <label className="flex min-h-11 items-center gap-2 text-[14px] text-ink-900">
            <input
              type="checkbox"
              name="plan"
              value="1"
              checked={monthly}
              onChange={(e) => setMonthly(e.target.checked)}
              className="h-5 w-5"
            />
            Paid back monthly
          </label>
        </>
      ) : providers.length === 0 ? (
        <p className="text-[13px] text-ink-500">Add an installment provider first.</p>
      ) : (
        <label className="block">
          <span className="label mb-1 block">Provider</span>
          <select
            name="provider_id"
            className="field"
          >
            {providers.map((p) => (
              <option key={p.id} value={String(p.id)}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}

      <label className="block">
        <span className="label mb-1 block">{plan ? "Per month" : "Amount"}</span>
        <MoneyInput
          key={plan ? "monthly" : "amount"}
          name={plan ? "monthly" : "amount"}
          ariaLabel={plan ? "Amount per month" : "Amount lent"}
        />
      </label>

      {plan && (
        <>
          <div>
            <span className="label mb-1 block">First month</span>
            <MonthPicker name="first_month" defaultValue={month} />
          </div>
          <div>
            <span className="label mb-1 block">Last month</span>
            <MonthPicker name="last_month" defaultValue={month} />
          </div>
        </>
      )}

      {state.error && (
        <p
          role="alert"
          className="rounded-[var(--radius-input)] bg-negative-100 px-3 py-2 text-[13px] font-medium text-negative-600"
        >
          {state.error}
        </p>
      )}

      <SubmitButton className="btn btn-primary w-full" pendingChildren="Adding…">
        Add loan
      </SubmitButton>
    </form>
  );
}
