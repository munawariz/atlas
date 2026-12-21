"use client";

import { useActionState, useEffect, useRef } from "react";
import FormSheet from "@/components/FormSheet";
import MoneyInput from "@/components/MoneyInput";
import SubmitButton from "@/components/SubmitButton";
import { todayISO } from "@/lib/format";
import type { Category, RecurringEntry, Wallet } from "@/lib/types";
import { addRecurring, updateRecurring, type RecurringState } from "./actions";

const EMPTY: RecurringState = {};

const KINDS = [
  { kind: "expense", label: "Expense" },
  { kind: "income", label: "Income" },
  { kind: "saving", label: "Saving" },
  { kind: "investment", label: "Investment" },
] as const;

interface Options {
  /** Active only: an archived choice would pause the entry the moment it was saved. */
  categories: Category[];
  wallets: Wallet[];
}

/** Adds when `entry` is omitted, edits it otherwise. */
export default function RecurringForm({
  categories,
  wallets,
  entry,
  onSaved,
}: Options & { entry?: RecurringEntry; onSaved?: () => void }) {
  const [state, formAction] = useActionState(
    entry ? updateRecurring.bind(null, entry) : addRecurring,
    EMPTY
  );
  const lastNonce = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!state.ok || !state.nonce || state.nonce === lastNonce.current) return;
    lastNonce.current = state.nonce;
    onSaved?.();
  }, [state, onSaved]);

  // An archived or deleted choice is not an option any more, so it falls back to "Choose…".
  const category = categories.find((c) => c.id === entry?.category_id);
  const wallet = wallets.find((w) => w.id === entry?.wallet_id);

  return (
    <form action={formAction} className="space-y-3">
      <label className="block">
        <span className="label mb-1 block">Category</span>
        <select
          name="category_id"
          required
          defaultValue={category?.id ?? ""}
          className="field"
        >
          <option value="">Choose a category</option>
          {KINDS.map(({ kind, label }) => (
            <optgroup key={kind} label={label}>
              {categories
                .filter((c) => c.kind === kind)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </label>

      <label className="block">
        <span className="label mb-1 block">Wallet</span>
        <select
          name="wallet_id"
          required
          defaultValue={wallet?.id ?? ""}
          className="field"
        >
          <option value="">Choose a wallet</option>
          {wallets.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
      </label>

      <label className="block">
        <span className="label mb-1 block">Amount</span>
        <MoneyInput name="amount" required defaultValue={entry?.amount} />
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="label mb-1 block">Repeats</span>
          <select
            name="period"
            defaultValue={entry?.period ?? "monthly"}
            className="field"
          >
            <option value="monthly">Monthly</option>
            <option value="weekly">Weekly</option>
          </select>
        </label>
        <label className="block">
          <span className="label mb-1 block">Next due</span>
          <input
            type="date"
            name="next_due"
            required
            defaultValue={entry?.next_due ?? todayISO()}
            className="field"
          />
        </label>
      </div>

      <label className="block">
        <span className="label mb-1 block">Description</span>
        <input
          name="description"
          defaultValue={entry?.description ?? ""}
          placeholder="Optional"
          autoComplete="off"
          className="field"
        />
      </label>

      {state.error && (
        <p
          role="alert"
          className="rounded-[var(--radius-input)] bg-negative-100 px-3 py-2 text-[13px] font-medium text-negative-600"
        >
          {state.error}
        </p>
      )}

      <SubmitButton pendingChildren="Saving…">
        {entry ? "Save changes" : "Add recurring entry"}
      </SubmitButton>
    </form>
  );
}

export function AddRecurringSheet(props: Options) {
  return (
    <FormSheet triggerLabel="Add a recurring entry" title="Add a recurring entry">
      {(close) => <RecurringForm {...props} onSaved={close} />}
    </FormSheet>
  );
}
