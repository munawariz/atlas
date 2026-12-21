"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import MoneyInput from "@/components/MoneyInput";
import PillSwitcher from "@/components/PillSwitcher";
import SubmitButton from "@/components/SubmitButton";
import {
  recordStockDividend,
  recordStockTrade,
  type StockState,
} from "@/app/(app)/stocks/actions";
import { AddEtfTradeForm } from "@/components/AddEtfForms";
import AddBondForm from "@/components/AddBondForm";
import AddCryptoForm from "@/components/AddCryptoForm";
import type { BondAddOptions } from "@/lib/bonds";
import type { CryptoAddOptions } from "@/lib/crypto";
import type { EtfAddOptions } from "@/lib/etf";
import type { Wallet } from "@/lib/types";

type TradeKind = "buy" | "sell" | "dividend";

const INITIAL: StockState = {};

/**
 * The "Trade" half of the Add sheet: Buy / Sell / Dividend on a stock ticker.
 *
 * It posts to the very same server actions the Stocks page used (`recordStockTrade`,
 * `recordStockDividend`), so holdings, cost basis and the ledger rows are written exactly as
 * before and every rule (sells beyond units held, unmapped categories, opening positions)
 * stays in one place. The date comes from the sheet header.
 */
export default function AddTradeForm({
  wallets,
  occurredOn,
  defaultWalletId,
  etf,
  bond,
  bondWalletId,
  crypto,
  cryptoWalletId,
  onSaved,
}: {
  wallets: Wallet[];
  occurredOn: string;
  defaultWalletId: number | null;
  etf: EtfAddOptions;
  bond: BondAddOptions;
  /** Where a bond buy or coupon books (the bond wallet setting), if mapped. */
  bondWalletId: number | null;
  crypto: CryptoAddOptions;
  /** Where a crypto buy or sell books (the crypto wallet setting), if mapped. */
  cryptoWalletId: number | null;
  onSaved: (label: string) => void;
}) {
  const [instrument, setInstrument] = useState<"stock" | "etf" | "bond" | "crypto">("stock");

  return (
    <div className="space-y-2">
      <PillSwitcher<"stock" | "etf" | "bond" | "crypto">
        options={[
          { key: "stock", label: "Stock" },
          { key: "etf", label: "ETF (USD)" },
          { key: "bond", label: "Bond" },
          { key: "crypto", label: "Crypto" },
        ]}
        value={instrument}
        onChange={setInstrument}
        ariaLabel="Instrument"
        grow
      />
      {instrument === "stock" ? (
        <StockTradeFields
          wallets={wallets}
          occurredOn={occurredOn}
          defaultWalletId={defaultWalletId}
          onSaved={onSaved}
        />
      ) : instrument === "etf" ? (
        <AddEtfTradeForm options={etf} occurredOn={occurredOn} onSaved={onSaved} />
      ) : instrument === "crypto" ? (
        <AddCryptoForm
          options={crypto}
          wallets={wallets}
          occurredOn={occurredOn}
          defaultWalletId={cryptoWalletId}
          onSaved={onSaved}
        />
      ) : (
        <AddBondForm
          options={bond}
          wallets={wallets}
          occurredOn={occurredOn}
          defaultWalletId={bondWalletId}
          onSaved={onSaved}
        />
      )}
    </div>
  );
}

function StockTradeFields({
  wallets,
  occurredOn,
  defaultWalletId,
  onSaved,
}: {
  wallets: Wallet[];
  occurredOn: string;
  defaultWalletId: number | null;
  onSaved: (label: string) => void;
}) {
  const [kind, setKind] = useState<TradeKind>("buy");
  const [opening, setOpening] = useState(false);

  const [tradeState, tradeAction] = useActionState(recordStockTrade, INITIAL);
  const [divState, divAction] = useActionState(recordStockDividend, INITIAL);
  const state = kind === "dividend" ? divState : tradeState;

  const seen = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!state.ok || !state.nonce || state.nonce === seen.current) return;
    seen.current = state.nonce;
    onSaved(kind === "dividend" ? "Dividend logged" : "Trade recorded");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const isOpening = kind === "buy" && opening;
  const amountLabel =
    kind === "buy" ? "Total paid" : kind === "sell" ? "Total received" : "Dividend received";

  return (
    <form
      action={kind === "dividend" ? divAction : tradeAction}
      className="space-y-2"
      aria-label="Record a stock trade"
    >
      <input type="hidden" name="side" value={kind === "sell" ? "sell" : "buy"} />
      <input type="hidden" name="opening" value={isOpening ? "1" : "0"} />
      <input type="hidden" name="occurred_on" value={occurredOn} />

      <PillSwitcher<TradeKind>
        options={[
          { key: "buy", label: "Buy" },
          { key: "sell", label: "Sell" },
          { key: "dividend", label: "Dividend" },
        ]}
        value={kind}
        onChange={(value) => {
          setKind(value);
          if (value !== "buy") setOpening(false);
        }}
        ariaLabel="Trade type"
        grow
      />

      <input
        name="ticker"
        placeholder="Ticker (e.g. BBCA)"
        aria-label="Ticker"
        required
        autoCapitalize="characters"
        autoComplete="off"
        className="field uppercase"
      />

      <div className={kind === "dividend" ? "" : "grid grid-cols-2 gap-2"}>
        {kind !== "dividend" && (
          <input
            type="number"
            name="lots"
            min={1}
            placeholder="Lots"
            aria-label="Lots"
            required
            className="field"
          />
        )}
        <MoneyInput name="idr" placeholder={amountLabel} ariaLabel={amountLabel} />
      </div>

      {!isOpening && (
        <select
          name="wallet_id"
          defaultValue={defaultWalletId ?? ""}
          aria-label={kind === "dividend" ? "Received in wallet" : "Wallet"}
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

      {kind === "dividend" && (
        <input name="note" placeholder="Note (optional)" aria-label="Note" className="field" />
      )}

      {kind === "buy" && (
        <label className="flex items-start gap-2.5 rounded-[var(--radius-input)] bg-cream-100 p-3">
          <input
            type="checkbox"
            checked={opening}
            onChange={(e) => setOpening(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-forest-800)]"
          />
          <span className="text-[13px] text-ink-700">
            <strong>Opening position.</strong> A holding you already had. It sets the cost
            basis but books no money movement.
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
        {kind === "buy" ? "Record buy" : kind === "sell" ? "Record sell" : "Log dividend"}
      </SubmitButton>
    </form>
  );
}
