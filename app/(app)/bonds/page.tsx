import ConfirmDeleteButton from "@/components/ConfirmDeleteButton";
import {
  getBondGoal,
  getBondPortfolio,
  getBondSchedules,
  getBondTrades,
} from "@/lib/bonds";
import {
  FREQ_LABEL,
  goalProgress,
  pendingCoupon,
} from "@/lib/bondSchedule";
import { formatDateShort, formatRupiah, todayISO } from "@/lib/format";
import { BondGoalSheet, BondScheduleSheet } from "./BondForms";
import { deleteBondTrade } from "./actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "Bonds · Atlas" };

/** A date that may be years away, so it carries the year. */
const withYear = (iso: string) => `${formatDateShort(iso)} ${iso.slice(0, 4)}`;

export default async function BondsPage() {
  const [portfolio, trades, schedules, goal] = await Promise.all([
    getBondPortfolio(),
    getBondTrades(),
    getBondSchedules(),
    getBondGoal(),
  ]);

  const today = todayISO();
  const held = portfolio.holdings.filter((h) => h.units > 0);
  const hasBonds = portfolio.holdings.length > 0;

  // The coupon that comes first among bonds still held, and the nearest maturity.
  let nextCoupon: { name: string; date: string; amount: number } | null = null;
  let nextMaturity: { name: string; date: string } | null = null;
  for (const h of held) {
    const schedule = schedules.get(h.name);
    const date = pendingCoupon(schedule);
    if (date && (!nextCoupon || date < nextCoupon.date)) {
      const last = trades.find((t) => t.name === h.name && t.side === "coupon");
      nextCoupon = { name: h.name, date, amount: schedule?.amount || last?.idr || 0 };
    }
    const maturity = schedule?.maturity;
    if (maturity && maturity >= today && (!nextMaturity || maturity < nextMaturity.date)) {
      nextMaturity = { name: h.name, date: maturity };
    }
  }

  const now = { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) };
  const progress = goal ? goalProgress(goal, portfolio.totalInvested, now) : null;

  return (
    <div className="space-y-5 privacy-scope">
      <header>
        <h1 className="font-display text-[28px] font-extrabold tracking-[-0.03em] text-ink-900">
          Bonds
        </h1>
      </header>

      {hasBonds ? (
        <section className="rounded-[var(--radius-card)] bg-hero p-5 on-forest">
          <div className="label" style={{ color: "var(--color-forest-300)" }}>
            Total invested
          </div>
          <div className="font-display text-[34px] font-extrabold leading-none tracking-[-0.03em] text-white tabular-nums">
            {formatRupiah(portfolio.totalInvested)}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2">
            <div
              className="flex items-baseline justify-between gap-3 rounded-[14px] px-3 py-2.5"
              style={{ background: "rgb(255 255 255 / 0.08)" }}
            >
              <span className="label" style={{ color: "var(--color-forest-300)" }}>
                Coupons received
              </span>
              <span className="font-display text-[15px] font-bold text-white tabular-nums">
                {formatRupiah(portfolio.totalCoupons)}
              </span>
            </div>
            <div
              className="flex items-baseline justify-between gap-3 rounded-[14px] px-3 py-2.5"
              style={{ background: "rgb(255 255 255 / 0.08)" }}
            >
              <span className="label" style={{ color: "var(--color-forest-300)" }}>
                Next coupon
              </span>
              {nextCoupon ? (
                <span className="flex flex-wrap items-baseline justify-end gap-x-2 text-[13px] text-white">
                  <span>{formatDateShort(nextCoupon.date)}</span>
                  {nextCoupon.amount > 0 && (
                    <span className="font-display text-[15px] font-bold tabular-nums">
                      {formatRupiah(nextCoupon.amount)}
                    </span>
                  )}
                </span>
              ) : (
                <span className="text-[13px] text-white">None scheduled</span>
              )}
            </div>
            <div
              className="flex items-baseline justify-between gap-3 rounded-[14px] px-3 py-2.5"
              style={{ background: "rgb(255 255 255 / 0.08)" }}
            >
              <span className="label" style={{ color: "var(--color-forest-300)" }}>
                Next maturity
              </span>
              <span className="text-[13px] text-white">
                {nextMaturity
                  ? `${withYear(nextMaturity.date)} · ${nextMaturity.name}`
                  : "None set"}
              </span>
            </div>
          </div>
        </section>
      ) : (
        <section className="rounded-[var(--radius-card)] bg-surface p-5 shadow-[var(--shadow-xs)]">
          <h2 className="font-display text-[17px] font-bold text-ink-900">No bonds yet</h2>
          <p className="mt-1 text-[14px] text-ink-500">
            Bonds are the long-term part of your plan: you record what you buy and the coupons
            they pay, and Atlas reminds you when one is due.
          </p>
          <p className="mt-2 text-[14px] font-semibold text-ink-900">
            Add your first bond in Add &gt; Trade &gt; Bond.
          </p>
        </section>
      )}

      {/* --- Retirement goal (optional) ------------------------------------ */}
      <section className="rounded-[var(--radius-card)] bg-surface p-4 shadow-[var(--shadow-xs)]">
        <h2 className="label mb-2">Retirement goal</h2>
        {goal && progress ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
              <span className="font-display text-[17px] font-bold text-ink-900 tabular-nums">
                {formatRupiah(portfolio.totalInvested)}
              </span>
              <span className="flex items-baseline gap-1.5 text-[13px] text-ink-500">
                <span>of</span>
                <span className="tabular-nums">{formatRupiah(goal.target)}</span>
                <span>by {goal.year}</span>
              </span>
            </div>
            <div
              className="h-2 overflow-hidden rounded-full bg-forest-50"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress.fraction * 100)}
              aria-label="Retirement goal progress"
            >
              <div
                className="h-full rounded-full bg-series-1"
                style={{ width: `${Math.max(2, Math.round(progress.fraction * 100))}%` }}
              />
            </div>
            <p className="text-[13px] text-ink-500">
              {progress.reached ? (
                "You have reached this goal."
              ) : progress.monthlyNeeded === null ? (
                `The target year has passed. ${Math.round(progress.fraction * 100)}% reached.`
              ) : (
                <span className="flex flex-wrap items-baseline gap-x-1.5">
                  <span>{Math.round(progress.fraction * 100)}% there. About</span>
                  <span className="font-semibold text-ink-900 tabular-nums">
                    {formatRupiah(progress.monthlyNeeded)}
                  </span>
                  <span>a month for {progress.months} months. This is an estimate: it assumes no returns.</span>
                </span>
              )}
            </p>
          </div>
        ) : (
          <p className="mb-1 text-[14px] text-ink-500">
            Set a target amount and year to see how far along you are.
          </p>
        )}
        <div className="mt-2">
          <BondGoalSheet goal={goal} />
        </div>
      </section>

      {hasBonds && (
        <section>
          <h2 className="label mb-3">Holdings</h2>
          <div className="space-y-2">
            {portfolio.holdings.map((holding) => {
              const schedule = schedules.get(holding.name) ?? null;
              const next = pendingCoupon(schedule);
              return (
                <article
                  key={holding.name}
                  className="rounded-[var(--radius-card)] bg-surface p-4 shadow-[var(--shadow-xs)]"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink-900">
                      {holding.name}
                    </span>
                    <span className="shrink-0 font-display text-[17px] font-bold text-ink-900 tabular-nums">
                      {formatRupiah(holding.invested)}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-baseline gap-x-4 gap-y-0.5 text-[13px] text-ink-500">
                    {holding.units > 0 && (
                      <span className="tabular-nums">{holding.units.toLocaleString()} units</span>
                    )}
                    <span className="flex items-baseline gap-1 text-positive-600">
                      <span className="tabular-nums">{formatRupiah(holding.coupons)}</span>
                      <span>coupons</span>
                    </span>
                    {schedule?.maturity && (
                      <span>Matures {withYear(schedule.maturity)}</span>
                    )}
                    {schedule && schedule.freq !== "none" && (
                      <span>
                        {FREQ_LABEL[schedule.freq]}
                        {next ? ` · next ${formatDateShort(next)}` : ""}
                      </span>
                    )}
                  </div>
                  {holding.units > 0 && (
                    <div className="mt-2">
                      <BondScheduleSheet name={holding.name} schedule={schedule} />
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      <p className="px-1 text-[13px] text-ink-500">
        Record a buy, sell or coupon from <strong>Add</strong>, then <strong>Trade</strong> and{" "}
        <strong>Bond</strong>.
      </p>

      {trades.length > 0 && (
        <section>
          <h2 className="label mb-3">Recent activity</h2>
          <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-[var(--shadow-xs)]">
            {trades.slice(0, 25).map((trade, i) => (
              <div
                key={trade.id}
                className={`flex items-center gap-2 px-4 py-2.5 ${
                  i > 0 ? "border-t border-[var(--border-subtle)]" : ""
                }`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium text-ink-900">
                    {trade.side === "buy" ? "Buy" : trade.side === "sell" ? "Sell" : "Coupon"}{" "}
                    {trade.name}
                  </span>
                  <span className="block text-[12px] text-ink-500">
                    {formatDateShort(trade.occurred_on)}
                    {trade.units > 0 && ` · ${trade.units.toLocaleString()} units`}
                  </span>
                </span>
                <span
                  className={`shrink-0 text-[14px] font-semibold tabular-nums ${
                    trade.side === "buy" ? "text-ink-900" : "text-positive-600"
                  }`}
                >
                  {formatRupiah(trade.idr)}
                </span>
                <ConfirmDeleteButton
                  action={deleteBondTrade.bind(null, trade.id)}
                  message={`Delete this ${trade.side} of ${trade.name}? Its ledger row is removed too.`}
                  triggerLabel={`Delete ${trade.name} ${trade.side}`}
                />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
