import Link from "next/link";
import MonthSwitcher from "@/components/MonthSwitcher";
import { ChevronDown, ChevronLeft } from "@/components/icons";
import { currentMonthKey } from "@/lib/data";
import { getPlanData } from "@/lib/planData";
import { formatMonth, formatRupiah } from "@/lib/format";
import type { CategoryKind } from "@/lib/types";
import PlanProvider from "@/components/plan/PlanProvider";
import MathStrip from "@/components/plan/MathStrip";
import { BudgetRowButton } from "@/components/plan/PlanRows";

export const dynamic = "force-dynamic";

export const metadata = { title: "Budgets · Atlas" };

const TABS: { kind: CategoryKind; label: string; blurb: string }[] = [
  { kind: "expense", label: "Expense", blurb: "A limit. Going over is what the dashboard warns you about." },
  { kind: "income", label: "Income", blurb: "A target. Meeting it is the win." },
  { kind: "saving", label: "Saving", blurb: "A target for money you intend to set aside." },
];

export default async function BudgetsPage({
  searchParams,
}: {
  searchParams: Promise<{ m?: string; k?: string; only?: string }>;
}) {
  const { m, k, only } = await searchParams;
  const monthKey = /^\d{4}-\d{2}-\d{2}$/.test(m ?? "") ? (m as string) : currentMonthKey();
  const activeKind = (TABS.some((t) => t.kind === k) ? k : "expense") as CategoryKind;
  const onlyBudgeted = only === "1";

  const plan = await getPlanData(monthKey);
  const tab = TABS.find((t) => t.kind === activeKind) ?? TABS[0];

  const kindRows = plan.lines.filter((l) => l.kind === activeKind);
  const isSet = (l: { amount: number }) => l.amount > 0;
  const unsetCount = kindRows.filter((l) => !isSet(l)).length;
  const rows = kindRows
    .filter((l) => !onlyBudgeted || isSet(l))
    .sort((a, b) => Number(isSet(b)) - Number(isSet(a)));

  // Derived rows of this tab's kind collapse into one line at the bottom; they still count in the strip.
  const autoHere = plan.autoItems.filter((a) => a.kind === activeKind);
  const autoHereTotal = autoHere.reduce((s, a) => s + a.amount, 0);

  return (
    <div className="space-y-4 privacy-scope">
      <header className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-1">
          <Link
            href="/more"
            aria-label="Back to more"
            className="-ml-2 inline-flex h-9 w-9 items-center justify-center rounded-full text-forest-800 no-underline"
          >
            <ChevronLeft size={20} />
          </Link>
          <h1 className="font-display text-[24px] font-extrabold tracking-[-0.03em] text-ink-900">
            Budgets
          </h1>
        </div>
        <Link
          href={`/more/cashflow?m=${monthKey}`}
          className="shrink-0 text-[13px] font-semibold text-forest-800 no-underline"
        >
          Expected cashflow →
        </Link>
      </header>

      <MonthSwitcher
        monthKey={monthKey}
        params={onlyBudgeted ? { k: activeKind, only: "1" } : { k: activeKind }}
      />

      <PlanProvider
        monthKey={monthKey}
        monthLabel={formatMonth(monthKey)}
        previousLabel={formatMonth(plan.previousMonth)}
        lines={plan.lines}
        order={rows.filter(isSet).concat(rows.filter((r) => !isSet(r))).map((r) => r.id)}
        autoItems={plan.autoItems}
        autoNet={plan.autoNet}
        investmentTotal={plan.investmentTotal}
        defaultScope="forward"
      >
        <MathStrip />

        <details className="overflow-hidden rounded-[var(--radius-card)] bg-sage-100">
          <summary className="flex items-center gap-2 px-4 py-3 text-[14px] font-semibold text-forest-800">
            <span className="flex-1">How budgets work</span>
            <span className="chevron text-forest-800">
              <ChevronDown size={18} />
            </span>
          </summary>
          <div className="space-y-2 px-4 pb-4 text-[13px] text-ink-700">
            <p>
              <strong>Cadence.</strong> A daily or weekly budget is converted to a
              monthly equivalent (×30.4 and ×4.345) wherever totals are shown, so
              the numbers stay comparable. A yearly budget is one whole-year limit,
              divided by twelve.
            </p>
            <p>
              <strong>Automatic.</strong> Loan collection and each installment
              category are derived from their own schedules, so there is nothing to
              type. They are grouped in one line at the bottom of the list and
              still count in the maths above.
            </p>
            <p>
              <strong>Editing.</strong> Tap a row to change it. &ldquo;This month
              only&rdquo; touches just this month; &ldquo;All months&rdquo; sets
              it from this month on and leaves earlier months as they were.
            </p>
          </div>
        </details>

        <nav className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <Link
              key={t.kind}
              href={`/more/budgets?m=${monthKey}&k=${t.kind}${onlyBudgeted ? "&only=1" : ""}`}
              aria-current={t.kind === activeKind ? "page" : undefined}
              className={`chip no-underline ${t.kind === activeKind ? "chip-on" : ""}`}
            >
              {t.label}
            </Link>
          ))}
          {(onlyBudgeted || unsetCount > 0) && (
            <Link
              href={`/more/budgets?m=${monthKey}&k=${activeKind}${onlyBudgeted ? "" : "&only=1"}`}
              aria-current={onlyBudgeted ? "page" : undefined}
              className={`chip no-underline ${onlyBudgeted ? "chip-on" : ""}`}
            >
              {onlyBudgeted ? `Show all ${kindRows.length}` : "Only budgeted"}
            </Link>
          )}
        </nav>

        <p className="text-[13px] text-ink-500">{tab.blurb}</p>

        <div className="space-y-2">
          {rows.map((l) => (
            <BudgetRowButton key={l.id} id={l.id} />
          ))}

          {rows.length === 0 && (
            <div className="rounded-[var(--radius-card)] bg-white px-5 py-8 text-center text-[14px] text-ink-500 shadow-[var(--shadow-xs)]">
              {onlyBudgeted && kindRows.length > 0 ? (
                <>
                  <p>No {tab.label.toLowerCase()} category has a budget yet.</p>
                  <Link
                    href={`/more/budgets?m=${monthKey}&k=${activeKind}`}
                    className="mt-1 inline-block text-[13px] font-semibold text-forest-800 no-underline"
                  >
                    Show all {kindRows.length} →
                  </Link>
                </>
              ) : (
                <>
                  <p>No {tab.label.toLowerCase()} categories yet.</p>
                  <Link
                    href="/more/categories"
                    className="mt-1 inline-block text-[13px] font-semibold text-forest-800 no-underline"
                  >
                    Add one in Categories →
                  </Link>
                </>
              )}
            </div>
          )}

          {autoHere.length > 0 && (
            <details className="rounded-[var(--radius-card)] border border-dashed border-[var(--border-subtle)]">
              <summary className="flex items-center gap-2 px-4 py-3 text-[14px] text-ink-700">
                <span className="min-w-0 flex-1 font-semibold">
                  Automatic · {autoHere.length} item{autoHere.length === 1 ? "" : "s"}
                </span>
                <span className="font-semibold tabular-nums">{formatRupiah(autoHereTotal)}</span>
                <span className="chevron text-ink-300">
                  <ChevronDown size={16} />
                </span>
              </summary>
              <ul className="space-y-1 px-4 pb-3 text-[13px]">
                {autoHere.map((a) => (
                  <li key={a.key} className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate text-ink-500">
                      {a.label}
                      <span className="text-ink-300"> · {a.note}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-ink-700">
                      {formatRupiah(a.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </PlanProvider>
    </div>
  );
}
