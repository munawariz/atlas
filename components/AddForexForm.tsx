"use client";

import { useActionState, useEffect, useState } from "react";
import MoneyInput from "@/components/MoneyInput";
import PillSwitcher from "@/components/PillSwitcher";
import SubmitButton from "@/components/SubmitButton";
import {
  convertForex,
  spendForex,
  type ForexState,
} from "@/app/(app)/more/forex/actions";
import { formatRupiah } from "@/lib/format";
import type { ForexAddOptions } from "@/lib/forex";
import type { Category, Wallet } from "@/lib/types";

const INITIAL: ForexState = {};

const decimal = (v: FormDataEntryValue | null) =>
  parseFloat(String(v ?? "").replace(/[^0-9.]/g, "")) || 0;

function useSaved(state: ForexState, onDone: () => void) {
  useEffect(() => {
    if (!state.ok) return;
    onDone();
    // Keyed on the nonce so one save fires once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.nonce]);
}

function ErrorLine({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="rounded-[var(--radius-input)] bg-negative-100 px-4 py-3 text-[14px] font-medium text-negative-600"
    >
      {message}
    </p>
  );
}

/**
 * The Forex half of the Add sheet: Convert (buy or sell a currency) and Spend in <currency>.
 *
 * Convert posts to the same `convertForex` the Forex page used, so the ledger rows, average-cost
 * P/L and every rule are unchanged. Type the rupiah and the foreign amount; the rate is only
 * their ratio, shown read-only. Spend posts to `spendForex` (see its docstring for how it is
 * stored).
 */
export default function AddForexForm({
  options,
  wallets,
  categories,
  occurredOn,
  onSaved,
}: {
  options: ForexAddOptions;
  wallets: Wallet[];
  /** Active expense categories only. */
  categories: Category[];
  occurredOn: string;
  onSaved: (label: string) => void;
}) {
  const [mode, setMode] = useState<"convert" | "spend">("convert");
  const [accountId, setAccountId] = useState<number | null>(options.accounts[0]?.id ?? null);

  if (options.accounts.length === 0) {
    return (
      <p className="rounded-[var(--radius-input)] bg-cream-100 p-3 text-[13px] text-ink-700">
        Add a currency on the Forex page first (More, then Forex).
      </p>
    );
  }

  const account = options.accounts.find((a) => a.id === accountId) ?? options.accounts[0];

  return (
    <div className="space-y-2">
      <PillSwitcher<"convert" | "spend">
        options={[
          { key: "convert", label: "Convert" },
          { key: "spend", label: `Spend in ${account.currency}` },
        ]}
        value={mode}
        onChange={setMode}
        ariaLabel="Forex action"
        grow
      />

      {options.accounts.length > 1 && (
        <select
          value={account.id}
          onChange={(e) => setAccountId(parseInt(e.target.value, 10))}
          aria-label="Currency"
          className="field"
        >
          {options.accounts.map((a) => (
            <option key={a.id} value={String(a.id)}>
              {a.name} ({a.currency})
            </option>
          ))}
        </select>
      )}

      {mode === "convert" ? (
        <ConvertFields
          key={`c-${account.id}`}
          account={account}
          wallets={wallets}
          occurredOn={occurredOn}
          onSaved={onSaved}
        />
      ) : (
        <SpendFields
          key={`s-${account.id}`}
          account={account}
          categories={categories}
          occurredOn={occurredOn}
          onSaved={onSaved}
        />
      )}
    </div>
  );
}

function ConvertFields({
  account,
  wallets,
  occurredOn,
  onSaved,
}: {
  account: ForexAddOptions["accounts"][number];
  wallets: Wallet[];
  occurredOn: string;
  onSaved: (label: string) => void;
}) {
  const [state, formAction] = useActionState(convertForex, INITIAL);
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [rate, setRate] = useState<number | null>(null);
  useSaved(state, () => onSaved(side === "buy" ? `${account.currency} bought` : `${account.currency} sold`));

  const buy = side === "buy";

  return (
    <form
      action={formAction}
      onChange={(e) => {
        const data = new FormData(e.currentTarget);
        const idr = decimal(data.get("idr"));
        const foreign = decimal(data.get("units"));
        setRate(idr > 0 && foreign > 0 ? idr / foreign : null);
      }}
      className="space-y-2"
      aria-label={`Convert ${account.currency}`}
    >
      <input type="hidden" name="account_id" value={account.id} />
      <input type="hidden" name="direction" value={side} />
      <input type="hidden" name="occurred_on" value={occurredOn} />

      <PillSwitcher<"buy" | "sell">
        options={[
          { key: "buy", label: `Buy ${account.currency}` },
          { key: "sell", label: `Sell ${account.currency}` },
        ]}
        value={side}
        onChange={setSide}
        ariaLabel="Direction"
        grow
      />

      <div className="grid grid-cols-2 gap-2">
        <MoneyInput
          key={`idr-${side}`}
          name="idr"
          placeholder={buy ? "Rupiah paid" : "Rupiah received"}
          ariaLabel={buy ? "Rupiah paid" : "Rupiah received"}
        />
        <input
          key={`u-${side}`}
          name="units"
          inputMode="decimal"
          placeholder={`${account.currency} ${buy ? "received" : "sold"}`}
          aria-label={`${account.currency} amount`}
          className="field text-right tabular-nums"
        />
      </div>

      <p className="text-right text-[13px] font-semibold text-ink-700" aria-live="polite">
        <span className="tabular-nums">
          {rate === null
            ? "Rate —"
            : `Rate ${formatRupiah(rate >= 100 ? Math.round(rate) : Math.round(rate * 100) / 100)} per 1 ${account.currency}`}
        </span>
      </p>

      <select
        name="wallet_id"
        defaultValue=""
        aria-label={buy ? "Paid from wallet" : "Received into wallet"}
        className="field"
      >
        <option value="">{buy ? "Paid from which wallet?" : "Received into which wallet?"}</option>
        {wallets.map((w) => (
          <option key={w.id} value={String(w.id)}>
            {w.name}
          </option>
        ))}
      </select>

      <p className="text-[13px] text-ink-500">
        Cash and e-money {account.currency} stay part of this one balance. Withdrawing to cash or
        topping up e-money books nothing.
      </p>

      <ErrorLine message={state.error} />

      <SubmitButton pendingChildren="Saving…">
        {buy ? `Buy ${account.currency}` : `Sell ${account.currency}`}
      </SubmitButton>
    </form>
  );
}

function SpendFields({
  account,
  categories,
  occurredOn,
  onSaved,
}: {
  account: ForexAddOptions["accounts"][number];
  categories: Category[];
  occurredOn: string;
  onSaved: (label: string) => void;
}) {
  const [state, formAction] = useActionState(spendForex, INITIAL);
  const [amount, setAmount] = useState(0);
  useSaved(state, () => onSaved(`Spent in ${account.currency}`));

  const worth = Math.round(amount * account.avgRate);

  return (
    <form
      action={formAction}
      onChange={(e) =>
        setAmount(decimal(new FormData(e.currentTarget).get("units")))
      }
      className="space-y-2"
      aria-label={`Spend in ${account.currency}`}
    >
      <input type="hidden" name="account_id" value={account.id} />
      <input type="hidden" name="occurred_on" value={occurredOn} />

      <input
        name="units"
        inputMode="decimal"
        placeholder={`${account.currency} spent`}
        aria-label={`${account.currency} spent`}
        required
        className="field text-right tabular-nums"
      />

      <p className="text-right text-[13px] font-semibold text-ink-700" aria-live="polite">
        <span className="tabular-nums">
          {amount > 0 && account.avgRate > 0
            ? `Books ${formatRupiah(worth)} at Rp ${Math.round(account.avgRate * 100) / 100} per 1 ${account.currency}`
            : "Books at your average rate"}
        </span>
      </p>

      <select name="category_id" defaultValue="" aria-label="Category" required className="field">
        <option value="">Choose a category</option>
        {categories.map((c) => (
          <option key={c.id} value={String(c.id)}>
            {c.name}
          </option>
        ))}
      </select>

      <input name="note" placeholder="Note (optional)" aria-label="Note" className="field" />

      <p className="text-[13px] text-ink-500">
        Booked as one rupiah expense at the average rate you paid, so no gain or loss is recorded
        on spending. No wallet is charged: the money left when you converted it.
      </p>

      <ErrorLine message={state.error} />

      <SubmitButton pendingChildren="Saving…">Spend {account.currency}</SubmitButton>
    </form>
  );
}
