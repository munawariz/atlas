import Link from "next/link";
import { ChevronRight } from "@/components/icons";
import { formatRupiah } from "@/lib/format";
import type { Category } from "@/lib/types";
import { remainingLabel, usageColor } from "@/app/(app)/dashboard/ProgressRing";

export interface BudgetRow {
  category: Category;
  budget: number;
  actual: number;
  pct: number;
  auto: boolean;
}

export interface BudgetCardData {
  kind: "expense" | "income" | "saving";
  label: string;
  rows: BudgetRow[];
  budgetTotal: number;
  actualTotal: number;
}

/**
 * One budget group.
 *
 * `expense` is the Home version: only rows at 80%+ show, the on-track ones sit behind a link
 * row, and there is no total or bar (the month card above it carries those). `income` and
 * `saving` keep the full card with total and bar; Home no longer renders them, they are for
 * /more/budgets and the Saving tab.
 */
export default function BudgetCard({
  card,
  monthKey,
}: {
  card: BudgetCardData;
  monthKey: string;
}) {
  if (card.rows.length === 0) {
    return (
      <div className="rounded-[var(--radius-card)] bg-white p-4 shadow-[var(--shadow-xs)]">
        <div className="label">{card.label}</div>
        <p className="mt-1 text-[13px] text-ink-500">
          Nothing set.{" "}
          <Link href="/more/budgets" className="font-semibold text-forest-800">
            Add one
          </Link>
          .
        </p>
      </div>
    );
  }

  const isLimit = card.kind === "expense";
  const over = card.rows.filter((r) => r.pct > 100).length;
  const near = card.rows.filter((r) => r.pct >= 80 && r.pct <= 100).length;
  const met = card.rows.filter((r) => r.pct >= 100).length;

  if (isLimit) {
    const shown = card.rows.filter((r) => r.pct >= 80);
    const hidden = card.rows.filter((r) => r.pct < 80);
    return (
      <section className="rounded-[var(--radius-card)] bg-white p-4 shadow-[var(--shadow-xs)]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="label">{card.label}</h2>
          <span className="flex gap-1.5">
            {over > 0 && (
              <span className="rounded-full bg-negative-100 px-2 py-0.5 text-[11px] font-bold text-negative-600">
                {over} over
              </span>
            )}
            {near > 0 && (
              <span className="rounded-full bg-warning-100 px-2 py-0.5 text-[11px] font-bold text-warning-600">
                {near} near
              </span>
            )}
          </span>
        </div>

        <div className="mt-2 space-y-1">
          {shown.map((row) => (
            <BudgetLine key={row.category.id} row={row} isLimit monthKey={monthKey} />
          ))}
          {shown.length === 0 && (
            <p className="py-2 text-[13px] text-ink-500">Every limit is on track.</p>
          )}
        </div>

        {hidden.length > 0 && (
          <details className="mt-1 border-t border-[var(--border-subtle)]">
            <summary className="flex min-h-11 items-center justify-between text-[13px] font-semibold text-forest-800">
              Show {hidden.length} on track
              <span className="chevron text-ink-300">
                <ChevronRight size={16} />
              </span>
            </summary>
            <div className="space-y-1">
              {hidden.map((row) => (
                <BudgetLine key={row.category.id} row={row} isLimit monthKey={monthKey} />
              ))}
            </div>
          </details>
        )}
      </section>
    );
  }

  const totalPct = card.budgetTotal > 0 ? (card.actualTotal / card.budgetTotal) * 100 : 0;
  return (
    <div className="rounded-[var(--radius-card)] bg-white p-4 shadow-[var(--shadow-xs)]">
      <div className="flex items-baseline justify-between gap-2">
        <span className="label">{card.label}</span>
        <span className="text-[12px] font-semibold text-ink-500">
          {met} of {card.rows.length} met
        </span>
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <span className="font-display text-[20px] font-bold text-ink-900 tabular-nums">
          {formatRupiah(card.actualTotal)}
        </span>
        <span className="text-[13px] text-ink-500 tabular-nums">
          of {formatRupiah(card.budgetTotal)}
        </span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-cream-200">
        <div
          className="h-full rounded-full bg-forest-800"
          style={{ width: `${Math.min(100, totalPct)}%` }}
        />
      </div>
      <div className="mt-3 space-y-1">
        {card.rows.map((row) => (
          <BudgetLine key={row.category.id} row={row} isLimit={false} monthKey={monthKey} />
        ))}
      </div>
    </div>
  );
}

export function BudgetLine({
  row,
  isLimit,
  monthKey,
}: {
  row: BudgetRow;
  isLimit: boolean;
  monthKey: string;
}) {
  // A direct link into History filtered to this category (atlas-ux-review.md #3).
  return (
    <Link
      href={`/history?m=${monthKey}&category=${row.category.id}`}
      className="flex items-center gap-2 py-1.5 no-underline"
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-semibold text-ink-900">
          {row.category.name}
          {row.auto && <span className="badge ml-1.5">auto</span>}
        </span>
        <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-cream-200">
          <span
            className="block h-full rounded-full"
            style={{
              width: `${Math.min(100, row.pct)}%`,
              background: isLimit ? usageColor(row.pct) : "var(--color-forest-800)",
            }}
          />
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className="block text-[13px] font-bold text-ink-900 tabular-nums">
          {Math.round(row.pct)}%
        </span>
        <span className="block text-[11px] text-ink-500 tabular-nums">
          {isLimit ? remainingLabel(row.actual, row.budget) : formatRupiah(row.budget)}
        </span>
      </span>
      <ChevronRight size={16} className="shrink-0 text-ink-300" />
    </Link>
  );
}
