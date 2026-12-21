"use client";

import { useState } from "react";
import SpendBreakdown, { type BreakdownSlice } from "./SpendBreakdown";
import { formatRupiahShort } from "@/lib/format";

const SERIES = [
  "var(--color-series-1)",
  "var(--color-series-2)",
  "var(--color-series-3)",
  "var(--color-series-4)",
];

const SIZE = 116;
const STROKE = 18;
const R = (SIZE - STROKE) / 2;
const C = 2 * Math.PI * R;

/**
 * Home's compact breakdown: a 116px donut with the top 3 categories and "Other". "All" swaps
 * in the full tap-to-isolate SpendBreakdown (unchanged).
 */
export default function WhereItWent({
  slices,
  total,
  title,
}: {
  slices: BreakdownSlice[];
  total: number;
  title: string;
}) {
  const [all, setAll] = useState(false);

  if (slices.length === 0 || total <= 0) {
    return (
      <section>
        <h2 className="label mb-3">{title}</h2>
        <SpendBreakdown slices={slices} total={total} />
      </section>
    );
  }

  // Slices arrive sorted, with the last one possibly already an "Other (n)" bucket.
  const top = slices.slice(0, 3);
  const restSlices = slices.slice(3);
  const restTotal = restSlices.reduce((s, x) => s + x.total, 0);
  const restCount = restSlices.reduce(
    (n, s) => n + (s.name.startsWith("Other (") ? Number(s.name.match(/\d+/)?.[0] ?? 1) : 1),
    0
  );
  const rows = [
    ...top.map((s) => ({ name: s.name, total: s.total })),
    ...(restTotal > 0 ? [{ name: `Other (${restCount})`, total: restTotal }] : []),
  ];

  let offset = 0;
  const arcs = rows.map((row, i) => {
    const len = (row.total / total) * C;
    const arc = { len, offset, color: SERIES[i] };
    offset += len;
    return arc;
  });

  return (
    <section
      className={
        all ? "" : "rounded-[var(--radius-card)] bg-white p-4 shadow-[var(--shadow-xs)]"
      }
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="label">{title}</h2>
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          aria-expanded={all}
          className="min-h-8 px-1 text-[13px] font-semibold text-forest-800"
        >
          {all ? "Less" : "All"}
        </button>
      </div>

      {all ? (
        <div className="mt-3">
          <SpendBreakdown slices={slices} total={total} />
        </div>
      ) : (
        <div className="mt-3 flex items-center gap-4">
          <div className="relative shrink-0" style={{ width: SIZE, height: SIZE }}>
            <svg
              width={SIZE}
              height={SIZE}
              viewBox={`0 0 ${SIZE} ${SIZE}`}
              role="img"
              aria-label="Spending by category"
              className="-rotate-90"
            >
              <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke="var(--color-cream-200)" strokeWidth={STROKE} />
              {arcs.map((a, i) => (
                <circle
                  key={i}
                  cx={SIZE / 2}
                  cy={SIZE / 2}
                  r={R}
                  fill="none"
                  stroke={a.color}
                  strokeWidth={STROKE}
                  strokeDasharray={`${Math.max(0, a.len - 1)} ${C}`}
                  strokeDashoffset={-a.offset}
                />
              ))}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-ink-500">
                Spent
              </span>
              <span className="font-display text-[14px] font-extrabold text-ink-900 tabular-nums">
                {formatRupiahShort(total).replace("Rp ", "")}
              </span>
            </div>
          </div>

          <ul className="min-w-0 flex-1 space-y-2">
            {rows.map((row, i) => (
              <li key={row.name} className="flex items-center gap-2 text-[13px]">
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                  style={{
                    background: SERIES[i],
                    boxShadow: i === 1 ? "inset 0 0 0 1px var(--border-subtle)" : undefined,
                  }}
                />
                <span className="min-w-0 flex-1 truncate text-ink-900">{row.name}</span>
                <span className="shrink-0 font-bold text-ink-900 tabular-nums">
                  {Math.round((row.total / total) * 100)}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
