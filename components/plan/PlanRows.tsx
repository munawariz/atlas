"use client";

import { ChevronRight } from "@/components/icons";
import { BUDGET_PERIODS } from "@/lib/types";
import { formatRupiah } from "@/lib/format";
import { usePlan } from "./PlanProvider";

/** How far through its plan a category is this month, 0 to 1 (capped for the bar). */
function usage(thisMonth: number, monthly: number): number {
  return monthly > 0 ? thisMonth / monthly : 0;
}

/**
 * A read-only Budgets row: name, amount, usage bar. There are no inputs here: a tap opens the
 * edit sheet, where the number is typed on a large field.
 */
export function BudgetRowButton({ id }: { id: number }) {
  const { line, open } = usePlan();
  const l = line(id);
  if (!l) return null;

  const set = l.amount > 0;
  const used = usage(l.thisMonth, l.monthly);
  const over = l.kind === "expense" && used > 1;
  const cadence = BUDGET_PERIODS.find((p) => p.value === l.period)?.label ?? "Monthly";

  return (
    <button
      type="button"
      onClick={() => open(id)}
      className="block w-full rounded-[var(--radius-card)] bg-surface p-4 text-left shadow-[var(--shadow-xs)]"
    >
      <span className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-ink-900">
            {l.name}
          </span>
          <span className="block text-[13px] text-ink-500">
            {cadence}
            {l.period !== "monthly" && set && (
              <>
                {" · "}
                <span className="tabular-nums">{formatRupiah(l.monthly)}</span>/mo
              </>
            )}
            {l.source === "month" && " · this month only"}
          </span>
        </span>
        {set ? (
          <span className="shrink-0 font-display text-[17px] font-bold text-ink-900 tabular-nums">
            {formatRupiah(l.amount)}
          </span>
        ) : (
          <span className="shrink-0 text-[13px] font-semibold text-ink-300">Not set</span>
        )}
        <span className="shrink-0 self-center text-ink-300">
          <ChevronRight size={16} />
        </span>
      </span>
      {set && (
        <span
          className="mt-2 block h-1.5 overflow-hidden rounded-full bg-cream-200"
          aria-hidden
        >
          <span
            className={`block h-full rounded-full ${over ? "bg-negative-500" : "bg-series-1"}`}
            style={{ width: `${Math.min(100, Math.round(used * 100))}%` }}
          />
        </span>
      )}
    </button>
  );
}

/**
 * An editable line on Expected cashflow: this month's plan, with last month's actual beside it.
 * Tapping it opens the same edit sheet, defaulting to "This month only".
 */
export function CashflowLineButton({ id, first }: { id: number; first: boolean }) {
  const { line, open, previousLabel } = usePlan();
  const l = line(id);
  if (!l || l.amount <= 0) return null;

  return (
    <button
      type="button"
      onClick={() => open(id)}
      className={`flex w-full items-baseline justify-between gap-3 px-4 py-3 text-left ${
        first ? "" : "border-t border-[var(--border-subtle)]"
      }`}
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium text-ink-900">{l.name}</span>
        {l.period !== "monthly" && (
          <span className="block text-[13px] text-ink-500">{l.period} budget</span>
        )}
      </span>
      <span className="shrink-0 text-right">
        <span className="block text-[15px] font-semibold text-ink-900 tabular-nums">
          {formatRupiah(l.monthly)}
        </span>
        <span className="block text-[12px] text-ink-300 tabular-nums">
          {previousLabel}: {formatRupiah(l.lastMonth)}
        </span>
      </span>
      <span className="shrink-0 self-center text-ink-300">
        <ChevronRight size={16} />
      </span>
    </button>
  );
}
