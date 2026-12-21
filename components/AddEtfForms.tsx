"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import MoneyInput from "@/components/MoneyInput";
import PillSwitcher from "@/components/PillSwitcher";
import SubmitButton from "@/components/SubmitButton";
import {
  recordEtfMove,
  recordEtfTrade,
  type EtfState,
} from "@/app/(app)/etf/actions";
import { formatRupiah } from "@/lib/format";
import type { EtfAddOptions } from "@/lib/etf";
import type { Wallet } from "@/lib/types";

const INITIAL: EtfState = {};

const decimal = (v: FormDataEntryValue | null) =>
  parseFloat(String(v ?? "").replace(/[^0-9.]/g, "")) || 0;

/** The broker is prefilled; the picker only appears once a second broker exists. */
function BrokerField({ options }: { options: EtfAddOptions }) {
  const { brokers, lastBrokerId } = options;
  if (brokers.length <= 1) {
    return <input type="hidden" name="account_id" value={brokers[0]?.id ?? ""} />;
  }
  return (
    <select
      name="account_id"
      defaultValue={lastBrokerId ?? brokers[0].id}
      aria-label="Broker"
      className="field"
    >
      {brokers.map((b) => (
        <option key={b.id} value={String(b.id)}>
          {b.name}
        </option>
      ))}
    </select>
  );
}

function NoBroker() {
  return (
    <p className="rounded-[var(--radius-input)] bg-cream-100 p-3 text-[13px] text-ink-700">
      Add a broker on the ETF page first. It keeps your US dollar cash.
    </p>
  );
}

function Error({ message }: { message?: string }) {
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

/** Calls `onSaved` once per successful save (the action returns a fresh nonce each time). */
function useSaved(state: EtfState, onSaved: () => void) {
  const seen = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!state.ok || !state.nonce || state.nonce === seen.current) return;
    seen.current = state.nonce;
    onSaved();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
}

type TradeKind = "buy" | "sell" | "dividend";

/**
 * ETF buy / sell / dividend, in dollars. Posts to the same `recordEtfTrade` the ETF page
 * used, so cash checks, unit checks and the walk are unchanged. The broker and the last ETF
 * are prefilled, so a weekly dividend is one number.
 */
export function AddEtfTradeForm({
  options,
  occurredOn,
  onSaved,
}: {
  options: EtfAddOptions;
  occurredOn: string;
  onSaved: (label: string) => void;
}) {
  const [kind, setKind] = useState<TradeKind>("dividend");
  const [state, formAction] = useActionState(recordEtfTrade, INITIAL);
  useSaved(state, () => onSaved(kind === "dividend" ? "Dividend logged" : "Trade recorded"));

  if (options.brokers.length === 0) return <NoBroker />;

  const usdLabel =
    kind === "buy" ? "USD paid" : kind === "sell" ? "USD received" : "Dividend (USD)";

  return (
    <form action={formAction} className="space-y-2" aria-label="Record an ETF trade">
      <input type="hidden" name="side" value={kind} />
      <input type="hidden" name="occurred_on" value={occurredOn} />

      <PillSwitcher<TradeKind>
        options={[
          { key: "dividend", label: "Dividend" },
          { key: "buy", label: "Buy" },
          { key: "sell", label: "Sell" },
        ]}
        value={kind}
        onChange={setKind}
        ariaLabel="Trade type"
        grow
      />

      <BrokerField options={options} />

      <input
        name="ticker"
        list="add-etf-tickers"
        defaultValue={options.lastTicker ?? ""}
        placeholder="Ticker (e.g. VOO)"
        aria-label="ETF ticker"
        required
        autoCapitalize="characters"
        autoComplete="off"
        className="field uppercase"
      />
      <datalist id="add-etf-tickers">
        {options.tickers.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>

      <div className={kind === "dividend" ? "" : "grid grid-cols-2 gap-2"}>
        {kind !== "dividend" && (
          <input
            name="units"
            inputMode="decimal"
            placeholder="Units"
            aria-label="Units"
            className="field"
          />
        )}
        <input
          // A dividend is one number: the cursor lands here.
          key={kind}
          name="usd"
          inputMode="decimal"
          placeholder={usdLabel}
          aria-label={usdLabel}
          autoFocus={kind === "dividend"}
          className="field text-right tabular-nums"
        />
      </div>

      {kind === "dividend" && (
        <p className="text-[13px] text-ink-500">
          Added to the broker&apos;s USD cash. It reaches your rupiah books as profit when you
          withdraw.
        </p>
      )}

      <Error message={state.error} />

      <SubmitButton pendingChildren="Saving…">
        {kind === "buy" ? "Record buy" : kind === "sell" ? "Record sell" : "Log dividend"}
      </SubmitButton>
    </form>
  );
}

/**
 * Top up or withdraw USD. Type the rupiah and the dollars; the rate is just their ratio,
 * shown read-only so it can be compared with the broker's. No fee or tax fields: whatever the
 * conversion cost is already inside the two amounts. Posts to `recordEtfMove`, so the ledger
 * rows and the cost-basis walk are the ones the ETF page always booked.
 */
export function AddUsdMoveForm({
  options,
  wallets,
  occurredOn,
  defaultWalletId,
  onSaved,
}: {
  options: EtfAddOptions;
  wallets: Wallet[];
  occurredOn: string;
  defaultWalletId: number | null;
  onSaved: (label: string) => void;
}) {
  const [side, setSide] = useState<"topup" | "withdraw">("topup");
  const [rate, setRate] = useState<number | null>(null);
  const [state, formAction] = useActionState(recordEtfMove, INITIAL);
  useSaved(state, () => onSaved(side === "topup" ? "USD topped up" : "USD withdrawn"));

  if (options.brokers.length === 0) return <NoBroker />;

  const recompute = (form: HTMLFormElement) => {
    const data = new FormData(form);
    const idr = decimal(data.get("idr"));
    const usd = decimal(data.get("usd"));
    setRate(idr > 0 && usd > 0 ? idr / usd : null);
  };

  const topup = side === "topup";

  return (
    <form
      action={formAction}
      onChange={(e) => recompute(e.currentTarget)}
      className="space-y-2"
      aria-label="Top up or withdraw USD"
    >
      <input type="hidden" name="side" value={side} />
      <input type="hidden" name="occurred_on" value={occurredOn} />

      <PillSwitcher<"topup" | "withdraw">
        options={[
          { key: "topup", label: "Top up" },
          { key: "withdraw", label: "Withdraw" },
        ]}
        value={side}
        onChange={setSide}
        ariaLabel="Direction"
        grow
      />

      <BrokerField options={options} />

      <div className="grid grid-cols-2 gap-2">
        <MoneyInput
          key={`idr-${side}`}
          name="idr"
          placeholder={topup ? "Rupiah sent" : "Rupiah received"}
          ariaLabel={topup ? "Rupiah sent" : "Rupiah received"}
        />
        <input
          key={`usd-${side}`}
          name="usd"
          inputMode="decimal"
          placeholder={topup ? "USD received" : "USD sent"}
          aria-label={topup ? "USD received" : "USD sent"}
          className="field text-right tabular-nums"
        />
      </div>

      <p className="text-right text-[13px] font-semibold text-ink-700" aria-live="polite">
        <span className="tabular-nums">
          {rate === null ? "Rate —" : `Rate ${formatRupiah(Math.round(rate))} per $1`}
        </span>
      </p>

      <select
        name="wallet_id"
        defaultValue={defaultWalletId ?? ""}
        aria-label={topup ? "Paid from wallet" : "Received into wallet"}
        className="field"
      >
        <option value="">
          {topup ? "Paid from which wallet?" : "Received into which wallet?"}
        </option>
        {wallets.map((w) => (
          <option key={w.id} value={String(w.id)}>
            {w.name}
          </option>
        ))}
      </select>

      <Error message={state.error} />

      <SubmitButton pendingChildren="Saving…">
        {topup ? "Record top-up" : "Record withdrawal"}
      </SubmitButton>
    </form>
  );
}
