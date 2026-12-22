"use client";

import { useState } from "react";
import { ChevronDown } from "@/components/icons";
import { formatRupiah } from "@/lib/format";
import { usePlan } from "./PlanProvider";

/**
 * Income planned − Automatic − Your budgets = Expected net, pinned under the app header.
 *
 * Every amount carries `tabular-nums` and a class-based colour (never an inline style), which is
 * what the page's `.privacy-scope` mask keys off. Reads from the plan context, so it moves the
 * instant a row is saved in the sheet.
 */
export default function MathStrip({
  showSplit = false,
}: {
  /** Expected cashflow adds "Committed X, Planned Y" under the net. */
  showSplit?: boolean;
}) {
  const { totals, autoItems } = usePlan();
  const [expanded, setExpanded] = useState(false);
  const negative = totals.net < 0;

  return (
    <div className="sticky top-[65px] z-20 -mx-4 bg-cream-100 px-4 pb-2 pt-1">
      <section
        aria-label="Plan maths"
        className="rounded-[var(--radius-card)] bg-surface p-4 shadow-[var(--shadow-xs)]"
      >
        <dl className="space-y-1 text-[14px]">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-ink-700">Income planned</dt>
            <dd className="font-semibold text-ink-900 tabular-nums">
              {formatRupiah(totals.income)}
            </dd>
          </div>

          <div className="flex items-baseline justify-between gap-3">
            <dt className="min-w-0">
              <button
                type="button"
                onClick={() => setExpanded((e) => !e)}
                aria-expanded={expanded}
                disabled={autoItems.length === 0}
                className="inline-flex items-center gap-1 text-left text-ink-700"
              >
                <span aria-hidden>−</span> Automatic ({autoItems.length})
                {autoItems.length > 0 && (
                  <span className={`chevron text-ink-300 ${expanded ? "rotate-180" : ""}`}>
                    <ChevronDown size={14} />
                  </span>
                )}
              </button>
            </dt>
            <dd className="font-semibold text-ink-900 tabular-nums">
              {formatRupiah(totals.auto)}
            </dd>
          </div>

          {expanded && autoItems.length > 0 && (
            <ul className="space-y-0.5 border-l-2 border-[var(--border-subtle)] pl-3 text-[13px]">
              {autoItems.map((item) => (
                <li key={item.key} className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate text-ink-500">
                    {item.label}
                    <span className="text-ink-300"> · {item.note}</span>
                  </span>
                  <span
                    className={`shrink-0 tabular-nums ${
                      item.direction === "in" ? "text-positive-600" : "text-ink-700"
                    }`}
                  >
                    {item.direction === "in" ? "+" : ""}
                    {formatRupiah(item.amount)}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-ink-700">
              <span aria-hidden>−</span> Your budgets
            </dt>
            <dd className="font-semibold text-ink-900 tabular-nums">
              {formatRupiah(totals.budgets)}
            </dd>
          </div>
        </dl>

        <div className="mt-2 flex items-baseline justify-between gap-3 border-t border-[var(--border-subtle)] pt-2">
          <span className="text-[14px] font-semibold text-ink-900">Expected net</span>
          <span
            className={`font-display text-[22px] font-extrabold tracking-[-0.02em] tabular-nums ${
              negative ? "text-negative-600" : "text-ink-900"
            }`}
          >
            {formatRupiah(totals.net)}
          </span>
        </div>

        {showSplit && (
          <p className="mt-0.5 text-right text-[12px] text-ink-500">
            Committed{" "}
            <span className="tabular-nums">{formatRupiah(totals.auto)}</span>
            {", "}Planned{" "}
            <span className="tabular-nums">{formatRupiah(totals.budgets)}</span>
          </p>
        )}

        {negative && (
          <p
            role="status"
            className="mt-2 rounded-[12px] bg-negative-100 px-3 py-2 text-[13px] font-semibold text-negative-600"
          >
            Short by <span className="tabular-nums">{formatRupiah(-totals.net)}</span>
          </p>
        )}
      </section>
    </div>
  );
}
