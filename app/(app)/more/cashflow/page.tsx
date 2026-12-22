import Link from "next/link";
import MonthSwitcher from "@/components/MonthSwitcher";
import { ChevronLeft } from "@/components/icons";
import { currentMonthKey } from "@/lib/data";
import { getPlanData } from "@/lib/planData";
import { formatMonth, formatRupiah } from "@/lib/format";
import PlanProvider from "@/components/plan/PlanProvider";
import MathStrip from "@/components/plan/MathStrip";
import { CashflowLineButton } from "@/components/plan/PlanRows";

export const dynamic = "force-dynamic";

export const metadata = { title: "Expected cashflow · Atlas" };

export default async function CashflowPage({
  searchParams,
}: {
  searchParams: Promise<{ m?: string }>;
}) {
  const { m } = await searchParams;
  const monthKey = /^\d{4}-\d{2}-\d{2}$/.test(m ?? "") ? (m as string) : currentMonthKey();
  const plan = await getPlanData(monthKey);

  const planned = (kind: string) =>
    plan.lines.filter((l) => l.kind === kind && l.amount > 0);
  const sections: { label: string; kind: string; ids: number[] }[] = [
    { label: "Saving targets", kind: "saving", ids: planned("saving").map((l) => l.id) },
    { label: "Investment targets", kind: "investment", ids: planned("investment").map((l) => l.id) },
    { label: "Expense budgets", kind: "expense", ids: planned("expense").map((l) => l.id) },
    { label: "Income targets", kind: "income", ids: planned("income").map((l) => l.id) },
  ];
  const order = sections.flatMap((s) => s.ids);
  const waitingLines = plan.investmentLines.filter((l) => l.waiting);
  const nothing =
    order.length === 0 && plan.investmentLines.length === 0 && plan.autoItems.length === 0;

  return (
    <div className="space-y-4 privacy-scope">
      <header className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-1">
          <Link
            href="/more"
            aria-label="Back to more"
            className="-ml-2 inline-flex h-9 w-9 items-center justify-center rounded-full text-heading no-underline"
          >
            <ChevronLeft size={20} />
          </Link>
          <h1 className="font-display text-[24px] font-extrabold tracking-[-0.03em] text-ink-900">
            Expected cashflow
          </h1>
        </div>
        <Link
          href={`/more/budgets?m=${monthKey}`}
          className="shrink-0 text-[13px] font-semibold text-heading no-underline"
        >
          Edit budgets →
        </Link>
      </header>

      <MonthSwitcher monthKey={monthKey} />

      <PlanProvider
        monthKey={monthKey}
        monthLabel={formatMonth(monthKey)}
        previousLabel={formatMonth(plan.previousMonth)}
        lines={plan.lines}
        order={order}
        autoItems={plan.autoItems}
        autoNet={plan.autoNet}
        investmentTotal={plan.investmentTotal}
        defaultScope="month"
      >
        <MathStrip showSplit />

        {plan.unpricedTargets.length > 0 && (
          <p className="rounded-[var(--radius-card)] border-l-4 border-warning-500 bg-warning-100 p-4 text-[13px] text-ink-700">
            <strong>{plan.unpricedTargets.join(", ")}</strong>{" "}
            {plan.unpricedTargets.length === 1 ? "has" : "have"} a buy target but no
            price: no live quote, no past buys, no price set on the target. Those
            targets are <strong>not counted</strong> above. Set a price on{" "}
            <Link href={`/stocks/targets?m=${monthKey}`} className="underline">
              the targets page
            </Link>
            .
          </p>
        )}

        {sections.map((s) => {
          const stock =
            s.kind === "investment" ? plan.investmentLines.filter((l) => !l.waiting) : [];
          if (s.ids.length === 0 && stock.length === 0) return null;
          return (
            <section key={s.kind}>
              <h2 className="label mb-3">{s.label}</h2>
              <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-[var(--shadow-xs)]">
                {s.ids.map((id, i) => (
                  <CashflowLineButton key={id} id={id} first={i === 0} />
                ))}
                {stock.map((st, i) => (
                  <Link
                    key={st.ticker}
                    href={`/stocks/targets?m=${monthKey}`}
                    className={`flex items-baseline justify-between gap-3 px-4 py-3 no-underline ${
                      s.ids.length + i > 0 ? "border-t border-[var(--border-subtle)]" : ""
                    }`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium text-ink-900">
                        {st.ticker}
                      </span>
                      <span className="block text-[13px] text-ink-500">{st.note}</span>
                    </span>
                    <span className="shrink-0 text-[15px] font-semibold text-ink-900 tabular-nums">
                      {formatRupiah(st.amount)}
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          );
        })}

        {waitingLines.length > 0 && (
          <section>
            <h2 className="label mb-1">Waiting</h2>
            <p className="mb-3 text-[13px] text-ink-500">
              Buy targets you are holding off on. Still reserved in the total above, so a
              skipped month is not a miss.
            </p>
            <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-[var(--shadow-xs)]">
              {waitingLines.map((st, i) => (
                <Link
                  key={st.ticker}
                  href={`/stocks/targets?m=${monthKey}`}
                  className={`flex items-baseline justify-between gap-3 px-4 py-3 no-underline ${
                    i > 0 ? "border-t border-[var(--border-subtle)]" : ""
                  }`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium text-ink-900">
                      {st.ticker}
                    </span>
                    <span className="block text-[13px] text-ink-500">{st.note} · waiting</span>
                  </span>
                  <span className="shrink-0 text-[15px] font-semibold text-ink-900 tabular-nums">
                    {formatRupiah(st.amount)}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {plan.autoItems.length > 0 && (
          <section>
            <h2 className="label mb-3">Committed (fixed)</h2>
            <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-[var(--shadow-xs)]">
              {plan.autoItems.map((a, i) => (
                <div
                  key={a.key}
                  className={`flex items-baseline justify-between gap-3 px-4 py-3 ${
                    i > 0 ? "border-t border-[var(--border-subtle)]" : ""
                  }`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium text-ink-700">
                      {a.label}
                    </span>
                    <span className="block text-[13px] text-ink-500">{a.note}</span>
                  </span>
                  <span
                    className={`shrink-0 text-[15px] font-semibold tabular-nums ${
                      a.direction === "in" ? "text-positive-600" : "text-ink-700"
                    }`}
                  >
                    {a.direction === "in" ? "+" : ""}
                    {formatRupiah(a.amount)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {nothing && (
          <p className="rounded-[var(--radius-card)] bg-surface px-5 py-8 text-center text-[14px] text-ink-500 shadow-[var(--shadow-xs)]">
            Nothing planned for this month yet. Set some budgets to see what it
            should do.
          </p>
        )}
      </PlanProvider>
    </div>
  );
}
