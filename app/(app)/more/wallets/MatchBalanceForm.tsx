"use client";

import { useState, useTransition } from "react";
import { formatDateShort, formatNumber, formatRupiah } from "@/lib/format";
import { bookAdjustment } from "../actions";

export interface RecentRow {
  id: number;
  date: string;
  label: string;
  /** Signed: how this row moved the wallet. */
  effect: number;
}

/**
 * The body of the "Match real balance" sheet.
 *
 * Shows what Atlas says, takes what the wallet really holds, and books ONE adjustment for the
 * difference. The last ten rows sit underneath so the user can hunt for the mistake first —
 * an adjustment is the fallback, not the first move.
 */
export default function MatchBalanceForm({
  walletId,
  atlas,
  recent,
  today,
  onDone,
}: {
  walletId: number;
  atlas: number;
  recent: RecentRow[];
  today: string;
  onDone: () => void;
}) {
  const [digitsStr, setDigitsStr] = useState("");
  const [negative, setNegative] = useState(false);
  const [date, setDate] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const entered = digitsStr !== "";
  const magnitude = entered ? parseInt(digitsStr, 10) : 0;
  const real = negative && magnitude !== 0 ? -magnitude : magnitude;
  const diff = entered ? real - atlas : 0;
  const canBook = entered && diff !== 0 && Boolean(date) && !pending;

  function book() {
    setError(null);
    start(async () => {
      const result = await bookAdjustment({ walletId, atlas, real, date });
      if (result.ok) onDone();
      else setError(result.error ?? "Could not book the adjustment.");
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
        <label htmlFor="real-balance" className="label mb-1 block">
          Real balance
        </label>
        <div className="flex items-baseline gap-2 border-b-2 border-forest-800 pb-1">
          <button
            type="button"
            onClick={() => setNegative((n) => !n)}
            aria-pressed={negative}
            aria-label={negative ? "Balance is negative, tap for positive" : "Make the balance negative"}
            title="A credit card runs negative: tap for what you owe"
            className={`h-8 w-8 shrink-0 self-center rounded-full text-[18px] font-bold leading-none ${
              negative ? "bg-negative-100 text-negative-600" : "bg-cream-200 text-ink-500"
            }`}
          >
            −
          </button>
          <span className="font-display text-[20px] font-bold text-ink-500">Rp</span>
          <input
            id="real-balance"
            value={entered ? formatNumber(magnitude) : ""}
            onChange={(e) => {
              const raw = e.target.value.replace(/\D/g, "").slice(0, 15);
              setDigitsStr(raw === "" ? "" : String(parseInt(raw, 10)));
            }}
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
              diff === 0 ? "text-ink-500" : diff < 0 ? "text-negative-600" : "text-positive-600"
            }`}
          >
            {diff > 0 ? "+" : ""}
            {formatRupiah(diff)}
          </span>
        ) : (
          <span className="text-[14px] text-ink-300">Type the real balance</span>
        )}
      </div>
      {entered && diff === 0 && (
        <p className="-mt-2 text-[13px] text-ink-500">Atlas already matches. Nothing to adjust.</p>
      )}

      <div>
        <label htmlFor="adjust-date" className="label mb-1 block">
          Date
        </label>
        <input
          id="adjust-date"
          type="date"
          value={date}
          max={today}
          onChange={(e) => setDate(e.target.value)}
          className="field"
        />
      </div>

      <section>
        <h3 className="label mb-2">Last 10 transactions in this wallet</h3>
        {recent.length === 0 ? (
          <p className="text-[13px] text-ink-500">Nothing in this wallet yet.</p>
        ) : (
          <ul className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-[var(--radius-input)] bg-cream-100">
            {recent.map((row) => (
              <li key={row.id} className="flex items-center gap-3 px-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium text-ink-900">
                    {row.label}
                  </span>
                  <span className="block text-[12px] text-ink-500">
                    {formatDateShort(row.date)}
                  </span>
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
        {pending ? "Booking…" : "Book adjustment"}
      </button>
    </div>
  );
}
