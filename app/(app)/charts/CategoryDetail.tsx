"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { applyOverride, openEdit, settle, useOverrides } from "@/lib/editStore";
import { formatDateShort, formatRupiahShort, monthName, monthNameShort } from "@/lib/format";
import type { CategoryReview } from "@/lib/review";
import type { Transaction } from "@/lib/types";

const monthNumber = (month: string) => Number(month.slice(5, 7));
const BAR_HEIGHT = 64;

/** An opened category: tap a month to list its biggest transactions, tap it again to go back. */
export default function CategoryDetail({
  name,
  monthly,
  biggest,
  period,
  rows,
  forexTxnIds,
}: {
  name: string;
  monthly: CategoryReview["monthly"];
  biggest: CategoryReview["biggest"];
  period: string;
  /** The full rows behind the listed transactions. */
  rows: Transaction[];
  forexTxnIds: number[];
}) {
  const overrides = useOverrides();
  useEffect(() => settle(rows), [rows]);
  const [selected, setSelected] = useState<string | null>(null);
  const month = monthly.find((m) => m.month === selected);
  const scale = BAR_HEIGHT / Math.max(1, ...monthly.map((m) => m.amount));
  const spansYears = monthly[0]?.month.slice(0, 4) !== monthly.at(-1)?.month.slice(0, 4);
  const title = month
    ? `Biggest in ${monthName(monthNumber(month.month))}${spansYears ? ` ${month.month.slice(0, 4)}` : ""}`
    : period;
  const list = month ? month.biggest : biggest;

  return (
    <div className="mb-3 rounded-[14px] bg-cream-100 p-3">
      <div className="overflow-x-auto">
        <div className="flex items-stretch gap-1.5">
          {monthly.map((m) => (
            <button
              key={m.month}
              type="button"
              aria-pressed={m.month === selected}
              onClick={() => setSelected(m.month === selected ? null : m.month)}
              className={`flex min-h-11 min-w-11 flex-1 cursor-pointer flex-col items-center rounded-[10px] pt-1 pb-1 text-ink-700 ${
                m.month === selected ? "bg-surface shadow-sm" : month ? "opacity-40" : ""
              }`}
            >
              <span className="flex w-full flex-col justify-end" style={{ height: BAR_HEIGHT + 18 }}>
                <span className="priv-center block whitespace-nowrap text-center text-[10px] font-bold tabular-nums">
                  {m.amount === 0 ? "0" : formatRupiahShort(m.amount).replace("Rp ", "")}
                </span>
                {m.amount > 0 && (
                  <span
                    className="mt-1 block rounded-t-[6px]"
                    style={{ height: m.amount * scale, background: "var(--color-series-1)" }}
                  />
                )}
              </span>
              <span className={`mt-1.5 text-[11px] ${m.month === selected ? "font-bold text-ink-900" : "font-medium"}`}>
                {monthNameShort(monthNumber(m.month))}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div aria-live="polite">
        <div className="mt-3">
          <p className="label text-ink-500">{title}</p>
        </div>
        {list.length === 0 ? (
          <p className="py-3 text-[13px] text-ink-500">{month ? "Nothing this month" : "Nothing in this range"}</p>
        ) : (
          <ul>
            {list.map((t) => {
              const row = rows.find((r) => r.id === t.id);
              const txn = row ? applyOverride(row, overrides) : undefined;
              if (txn === null) return null;
              const itemClass =
                "flex min-h-11 w-full items-center gap-3 text-left text-[13px] text-ink-800 no-underline";
              const body = (
                <>
                  <span className="min-w-0 flex-1 truncate">
                    {formatDateShort(txn?.occurred_on ?? t.date)} ·{" "}
                    {(txn ? txn.description : t.description) || name}
                  </span>
                  <span className="font-bold tabular-nums">{formatRupiahShort(txn?.amount ?? t.amount)}</span>
                </>
              );
              return (
                <li key={t.id}>
                  {txn && !forexTxnIds.includes(t.id) ? (
                    <button type="button" onClick={() => openEdit(txn)} aria-haspopup="dialog" className={itemClass}>
                      {body}
                    </button>
                  ) : (
                    <Link href={`/history/${t.id}`} className={itemClass}>
                      {body}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
