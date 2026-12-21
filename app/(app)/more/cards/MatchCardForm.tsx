"use client";

import { useState, useTransition } from "react";
import FormSheet from "@/components/FormSheet";
import PillSwitcher from "@/components/PillSwitcher";
import { formatDateShort, formatNumber, formatRupiah } from "@/lib/format";
import type { RecentRow } from "../wallets/MatchBalanceForm";
import { matchCardToBank } from "./actions";

type Mode = "charge" | "adjust";
type Split = "interest" | "fee" | "split";

interface Props {
  cardId: number;
  cardName: string;
  /** What the page says the card owes, estimates included. */
  atlas: number;
  /** What the ledger alone says, i.e. `atlas` minus the estimates counted into it. */
  ledgerOwed: number;
  /** Estimates already counted into `atlas`; recording a real figure of that kind replaces them. */
  pendingInterest: number;
  pendingFee: number;
  /** The app's own estimate for this cycle, for the prefill and the hint. */
  suggestedInterest: number;
  suggestedFee: number;
  defaultDate: string;
  today: string;
  recent: RecentRow[];
}

export function MatchCardSheet(props: Props) {
  return (
    <FormSheet triggerLabel="Match to bank" title={`Match to bank · ${props.cardName}`}>
      {(close) => <MatchCardForm {...props} onDone={close} />}
    </FormSheet>
  );
}

function digitsOf(raw: string): number {
  const d = raw.replace(/\D/g, "").slice(0, 15);
  return d === "" ? 0 : parseInt(d, 10);
}

function MatchCardForm({
  cardId,
  atlas,
  ledgerOwed,
  pendingInterest,
  pendingFee,
  suggestedInterest,
  suggestedFee,
  defaultDate,
  today,
  recent,
  onDone,
}: Props & { onDone: () => void }) {
  const [bankStr, setBankStr] = useState("");
  const [mode, setMode] = useState<Mode>("charge");
  const [split, setSplit] = useState<Split>("interest");
  const [interest, setInterest] = useState(0);
  const [fee, setFee] = useState(0);
  const [date, setDate] = useState(defaultDate);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const entered = bankStr !== "";
  const bank = entered ? parseInt(bankStr, 10) : 0;
  const diff = entered ? bank - atlas : 0;

  // What has to be recorded in total for the ledger to land on the bank's figure, given which
  // estimates a real interest or fee row would replace.
  const need = bank - ledgerOwed;
  const chargeOk = entered && diff > 0 && need > 0;
  const effectiveMode: Mode = chargeOk ? mode : "adjust";

  /** Re-seed the amounts when the bank figure or the split style changes. */
  function seed(nextBank: number, style: Split) {
    const n = nextBank - ledgerOwed;
    if (n <= 0) {
      setInterest(0);
      setFee(0);
      return;
    }
    if (style === "interest") {
      setInterest(Math.max(0, n - pendingFee));
      setFee(0);
    } else if (style === "fee") {
      setFee(Math.max(0, n - pendingInterest));
      setInterest(0);
    } else {
      const f = Math.min(suggestedFee, n);
      setFee(f);
      setInterest(n - f);
    }
  }

  function changeBank(raw: string) {
    const d = raw.replace(/\D/g, "").slice(0, 15);
    const str = d === "" ? "" : String(parseInt(d, 10));
    setBankStr(str);
    if (str !== "") {
      const b = parseInt(str, 10);
      // The default: whatever the app estimated, split; otherwise the one it estimated.
      const style: Split =
        suggestedInterest > 0 && suggestedFee > 0
          ? "split"
          : suggestedFee > 0 && suggestedInterest === 0
            ? "fee"
            : "interest";
      setSplit(style);
      seed(b, style);
    }
  }

  const landing =
    ledgerOwed + interest + fee + (interest === 0 ? pendingInterest : 0) + (fee === 0 ? pendingFee : 0);
  const remaining = bank - landing;

  const canBook =
    entered &&
    diff !== 0 &&
    !pending &&
    (effectiveMode === "adjust" || (interest + fee > 0 && remaining === 0 && Boolean(date)));

  function book() {
    setError(null);
    start(async () => {
      const result = await matchCardToBank({
        cardId,
        atlas,
        bank,
        mode: effectiveMode,
        interest: effectiveMode === "charge" ? interest : 0,
        fee: effectiveMode === "charge" ? fee : 0,
        date,
      });
      if (result.ok) onDone();
      else setError(result.error ?? "Could not record that.");
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[14px] text-ink-500">Atlas says</span>
        <span className="font-display text-[18px] font-bold text-ink-900 tabular-nums">
          {formatRupiah(atlas)}
        </span>
      </div>

      <div>
        <label htmlFor="bank-says" className="label mb-1 block">
          Bank says you owe
        </label>
        <div className="flex items-baseline gap-2 border-b-2 border-forest-800 pb-1">
          <span className="font-display text-[20px] font-bold text-ink-500">Rp</span>
          <input
            id="bank-says"
            value={entered ? formatNumber(bank) : ""}
            onChange={(e) => changeBank(e.target.value)}
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            placeholder="0"
            className="w-full min-w-0 bg-transparent text-right font-display text-[36px] font-extrabold leading-tight tracking-[-0.03em] text-ink-900 tabular-nums outline-none placeholder:text-ink-300"
          />
        </div>
      </div>

      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[14px] text-ink-500">Difference</span>
        {entered ? (
          <span
            className={`font-display text-[18px] font-bold tabular-nums ${
              diff === 0 ? "text-ink-500" : diff > 0 ? "text-negative-600" : "text-positive-600"
            }`}
          >
            {diff > 0 ? "+" : ""}
            {formatRupiah(diff)}
          </span>
        ) : (
          <span className="text-[14px] text-ink-300">Type the bank&apos;s figure</span>
        )}
      </div>
      {entered && diff === 0 && (
        <p className="-mt-2 text-[13px] text-ink-500">Atlas already matches. Nothing to record.</p>
      )}
      {entered && diff < 0 && (
        <p className="-mt-2 text-[13px] text-ink-500">
          The bank says you owe less than Atlas, so only an Adjustment fits.
        </p>
      )}

      {(suggestedInterest > 0 || suggestedFee > 0) && (
        <p className="text-[13px] text-ink-500 tabular-nums">
          App estimate for this cycle:{" "}
          {[
            suggestedInterest > 0 && `interest ${formatRupiah(suggestedInterest)}`,
            suggestedFee > 0 && `fee ${formatRupiah(suggestedFee)}`,
          ]
            .filter(Boolean)
            .join(", ")}
          . An estimate, not a fact: the bank&apos;s figure is the one that counts.
        </p>
      )}

      {entered && diff !== 0 && (
        <div className="space-y-3">
          <div>
            <span className="label mb-1 block">Record it as</span>
            <PillSwitcher<Mode>
              options={[
                { key: "charge", label: "Interest or fee" },
                { key: "adjust", label: "Adjustment" },
              ]}
              value={effectiveMode}
              onChange={(m) => {
                if (m === "charge" && !chargeOk) return;
                setMode(m);
              }}
              ariaLabel="Record as"
              grow
            />
          </div>

          {effectiveMode === "charge" ? (
            <div className="space-y-3">
              <PillSwitcher<Split>
                options={[
                  { key: "interest", label: "Interest" },
                  { key: "fee", label: "Fee" },
                  { key: "split", label: "Split" },
                ]}
                value={split}
                onChange={(s) => {
                  setSplit(s);
                  seed(bank, s);
                }}
                ariaLabel="Interest, fee or both"
                grow
              />
              <div className="grid grid-cols-2 gap-3">
                <AmountField
                  label="Interest"
                  value={interest}
                  disabled={split === "fee"}
                  onChange={(v) => {
                    setInterest(v);
                    if (split === "split") setFee(Math.max(0, need - v));
                  }}
                />
                <AmountField
                  label="Fee"
                  value={fee}
                  disabled={split === "interest"}
                  onChange={(v) => {
                    setFee(v);
                    if (split === "split") setInterest(Math.max(0, need - v));
                  }}
                />
              </div>
              {remaining !== 0 && (
                <p className="text-[13px] font-medium text-negative-600 tabular-nums">
                  {remaining > 0 ? "Still to add" : "Over by"} {formatRupiah(Math.abs(remaining))}
                </p>
              )}
              <div>
                <label htmlFor="card-date" className="label mb-1 block">
                  Date
                </label>
                <input
                  id="card-date"
                  type="date"
                  value={date}
                  max={today}
                  onChange={(e) => setDate(e.target.value)}
                  className="field"
                />
              </div>
              <p className="text-[13px] text-ink-500">
                Booked as real expenses on the card, so they count in budgets and charts.
              </p>
            </div>
          ) : (
            <p className="text-[13px] text-ink-500">
              One &ldquo;Adjustment&rdquo; row dated today. It changes what the card owes and
              nothing else: not budgets, spending charts or category totals.
            </p>
          )}
        </div>
      )}

      <section>
        <h3 className="label mb-2">Last 10 transactions on this card</h3>
        {recent.length === 0 ? (
          <p className="text-[13px] text-ink-500">Nothing on this card yet.</p>
        ) : (
          <ul className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-[var(--radius-input)] bg-cream-100">
            {recent.map((row) => (
              <li key={row.id} className="flex items-center gap-3 px-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium text-ink-900">
                    {row.label}
                  </span>
                  <span className="block text-[12px] text-ink-500">{formatDateShort(row.date)}</span>
                </span>
                <span
                  className={`shrink-0 text-[14px] font-semibold tabular-nums ${
                    row.effect < 0 ? "text-negative-600" : "text-positive-600"
                  }`}
                >
                  {row.effect > 0 ? "+" : ""}
                  {formatRupiah(row.effect)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {error && (
        <p
          role="alert"
          className="rounded-[var(--radius-input)] bg-negative-100 px-3 py-2 text-[13px] font-medium text-negative-600"
        >
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={book}
        disabled={!canBook}
        className="btn btn-primary w-full disabled:opacity-50"
      >
        {pending ? "Recording…" : "Record"}
      </button>
    </div>
  );
}

function AmountField({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block">
      <span className="label mb-1 block">{label}</span>
      <input
        value={value > 0 ? formatNumber(value) : ""}
        onChange={(e) => onChange(digitsOf(e.target.value))}
        inputMode="numeric"
        autoComplete="off"
        disabled={disabled}
        placeholder="0"
        aria-label={`${label} amount`}
        className="field tabular-nums disabled:opacity-40"
      />
    </label>
  );
}
