"use client";

import { useActionState, useEffect, useState } from "react";
import MoneyInput from "@/components/MoneyInput";
import PillSwitcher from "@/components/PillSwitcher";
import SubmitButton from "@/components/SubmitButton";
import { recordCryptoTrade, type CryptoState } from "@/app/(app)/crypto/actions";
import type { CryptoAddOptions } from "@/lib/crypto";
import type { Wallet } from "@/lib/types";

const INITIAL: CryptoState = {};

/**
 * The Crypto half of the Add sheet's Trade type: Buy / Sell.
 *
 * It posts to the same `recordCryptoTrade` the Crypto page used, so the ledger rows, average-cost
 * P/L and every rule (sell beyond coins held, unmapped categories, opening positions) stay in one
 * place. The total paid or received already includes any fee, as before.
 */
export default function AddCryptoForm({
  options,
  wallets,
  occurredOn,
  defaultWalletId,
  onSaved,
}: {
  options: CryptoAddOptions;
  wallets: Wallet[];
  occurredOn: string;
  defaultWalletId: number | null;
  onSaved: (label: string) => void;
}) {
  const [state, formAction] = useActionState(recordCryptoTrade, INITIAL);
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    if (!state.ok) return;
    onSaved(side === "sell" ? "Crypto sold" : "Crypto bought");
    // Keyed on the nonce so one save fires once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.nonce]);

  const amountLabel = side === "buy" ? "Total paid" : "Total received";

  return (
    <form action={formAction} className="space-y-2" aria-label="Record a crypto trade">
      <input type="hidden" name="side" value={side} />
      <input type="hidden" name="opening" value={opening ? "1" : "0"} />
      <input type="hidden" name="occurred_on" value={occurredOn} />

      <PillSwitcher<"buy" | "sell">
        options={[
          { key: "buy", label: "Buy" },
          { key: "sell", label: "Sell" },
        ]}
        value={side}
        onChange={(value) => {
          setSide(value);
          if (value === "sell") setOpening(false);
        }}
        ariaLabel="Crypto trade side"
        grow
      />

      <input
        name="symbol"
        list="add-crypto-symbols"
        placeholder="Symbol (e.g. BTC)"
        aria-label="Coin symbol"
        required
        autoCapitalize="characters"
        autoComplete="off"
        className="field uppercase"
      />
      <datalist id="add-crypto-symbols">
        {options.symbols.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>

      <div className="grid grid-cols-2 gap-2">
        {/* Coins are fractional: decimal, never the whole-number input stocks use. */}
        <input
          name="units"
          inputMode="decimal"
          placeholder="Coins"
          aria-label="Coins"
          required
          className="field"
        />
        <MoneyInput name="idr" placeholder={amountLabel} ariaLabel={amountLabel} />
      </div>

      {!opening && (
        <select
          name="wallet_id"
          defaultValue={defaultWalletId ?? ""}
          aria-label="Wallet"
          className="field"
        >
          <option value="">Choose a wallet</option>
          {wallets.map((w) => (
            <option key={w.id} value={String(w.id)}>
              {w.name}
            </option>
          ))}
        </select>
      )}

      {side === "buy" && (
        <label className="flex items-start gap-2.5 rounded-[var(--radius-input)] bg-cream-100 p-3">
          <input
            type="checkbox"
            checked={opening}
            onChange={(e) => setOpening(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-forest-800)]"
          />
          <span className="text-[13px] text-ink-700">
            <strong>Opening position.</strong> Coins you already had. It sets the cost basis but
            books no money movement.
          </span>
        </label>
      )}

      {state.error && (
        <p
          role="alert"
          className="rounded-[var(--radius-input)] bg-negative-100 px-4 py-3 text-[14px] font-medium text-negative-600"
        >
          {state.error}
        </p>
      )}

      <SubmitButton pendingChildren="Saving…">
        {side === "buy" ? "Record buy" : "Record sell"}
      </SubmitButton>
    </form>
  );
}
