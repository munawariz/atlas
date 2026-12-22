import Link from "next/link";
import { ChevronDown, ChevronLeft, ChevronRight } from "@/components/icons";
import { getReviewInput } from "@/lib/reviewData";
import {
  addMonths,
  buildReview,
  clampRange,
  monthOf,
  semesterOf,
  type CategoryReview,
  type Review,
} from "@/lib/review";
import {
  formatDateShort,
  formatMonth,
  formatRupiah,
  formatRupiahShort,
  monthName,
  monthNameShort,
} from "@/lib/format";

export const dynamic = "force-dynamic";

export const metadata = { title: "Review · Atlas" };

const TOP = 5;
const CARD = "rounded-[24px] bg-surface p-5 shadow-sm";
const HAIRLINE = { borderColor: "var(--border-subtle)" };
const MONTH_PARAM = /^\d{4}-(0[1-9]|1[0-2])$/;

const monthNumber = (month: string) => Number(month.slice(5, 7));
const short = (n: number) => formatRupiahShort(n).replace("Rp ", "");
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "–" : ""}${short(Math.abs(n))}`;
const href = (from: string, to: string) => `/charts?from=${from.slice(0, 7)}&to=${to.slice(0, 7)}`;
const dayLabel = (iso: string) => `${Number(iso.slice(8, 10))} ${monthName(monthNumber(iso))}`;

function rangeLabel(from: string, to: string): string {
  if (from === to) return formatMonth(from);
  if (from.slice(0, 4) !== to.slice(0, 4)) return `${formatMonth(from)} – ${formatMonth(to)}`;
  return `${monthNameShort(monthNumber(from))} – ${formatMonth(to)}`;
}

/** An amount, masked by the privacy toggle like every other figure. */
function Money({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <span className={`tabular-nums ${className}`}>{children}</span>;
}

/** One bar per month with its amount above; months below zero hang under the baseline. */
function Bars({
  data,
  height,
  fill,
  tone,
}: {
  data: { month: string; value: number; estimate?: boolean }[];
  height: number;
  fill: string;
  tone: string;
}) {
  const top = Math.max(0, ...data.map((d) => d.value));
  const bottom = Math.max(0, ...data.map((d) => -d.value));
  const scale = height / (top + bottom || 1);

  return (
    <div className="overflow-x-auto">
      <ol className="flex items-stretch gap-1.5">
        {data.map((d) => (
          <li key={d.month} className="flex min-w-11 flex-1 flex-col items-center">
            <div className="flex w-full flex-col justify-end" style={{ height: top * scale + 18 }}>
              <Money className={`priv-center block whitespace-nowrap text-center text-[10px] font-bold ${tone}`}>
                {d.value === 0 ? "0" : `${d.estimate ? "≈" : ""}${short(d.value)}`}
              </Money>
              {d.value > 0 && (
                <div className="mt-1 rounded-t-[6px]" style={{ height: d.value * scale, background: fill }} />
              )}
            </div>
            {bottom > 0 && (
              <div className="w-full" style={{ height: bottom * scale }}>
                {d.value < 0 && (
                  <div
                    className="rounded-b-[6px]"
                    style={{ height: -d.value * scale, background: "var(--color-negative-500)" }}
                  />
                )}
              </div>
            )}
            <span className={`mt-1.5 text-[11px] font-medium opacity-80 ${tone}`}>
              {monthNameShort(monthNumber(d.month))}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function CategoryRow({ category, versus }: { category: CategoryReview; versus: string }) {
  const { delta, budget } = category;
  return (
    <details className="group/row border-t first:border-t-0" style={HAIRLINE}>
      <summary className="flex min-h-12 cursor-pointer list-none flex-col justify-center gap-1 py-2.5 [&::-webkit-details-marker]:hidden">
        <span className="flex w-full items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-[14px] font-bold text-ink-900">
            {category.name}
          </span>
          <Money className="text-[14px] font-bold text-ink-900">{formatRupiahShort(category.amount)}</Money>
          <ChevronRight size={16} className="shrink-0 text-ink-300 group-open/row:rotate-90" />
        </span>
        {(delta !== null || budget) && (
          <span className="flex w-full flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[12px]">
            {delta === null ? (
              <span />
            ) : delta === 0 ? (
              <span className="text-ink-500">same as {versus}</span>
            ) : (
              <span className={delta > 0 ? "text-negative-600" : "text-positive-600"}>
                {delta > 0 ? "▲" : "▼"} <Money>{formatRupiahShort(Math.abs(delta))}</Money> vs {versus}
              </span>
            )}
            {budget && (
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  budget.over > 0
                    ? "bg-negative-100 text-negative-600"
                    : "bg-positive-100 text-positive-600"
                }`}
              >
                {budget.over > 0
                  ? `over budget ${budget.over} of ${budget.months} ${budget.months === 1 ? "month" : "months"}`
                  : "within budget"}
              </span>
            )}
          </span>
        )}
      </summary>

      <div className="mb-3 rounded-[14px] bg-cream-100 p-3">
        <Bars
          data={category.monthly.map((m) => ({ month: m.month, value: m.amount }))}
          height={64}
          fill="var(--color-series-1)"
          tone="text-ink-700"
        />
        {category.biggest.length > 0 && (
          <>
            <div className="mt-3">
              <p className="label text-ink-500">Biggest transactions</p>
            </div>
            <ul>
              {category.biggest.map((t) => (
                <li key={t.id}>
                  <Link
                    href={`/history/${t.id}`}
                    className="flex min-h-11 items-center gap-3 text-[13px] text-ink-800 no-underline"
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {formatDateShort(t.date)} · {t.description || category.name}
                    </span>
                    <Money className="font-bold">{formatRupiahShort(t.amount)}</Money>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </details>
  );
}

function RangePicker({ review, first, last, today }: { review: Review; first: string; last: string; today: string }) {
  const semester = semesterOf(review.from);
  const previous = semesterOf(addMonths(semester.from, -6));
  const next = semesterOf(addMonths(semester.from, 6));
  const options: string[] = [];
  for (let m = last; m >= first; m = addMonths(m, -1)) options.push(m);

  const arrow = (target: { from: string; to: string }, enabled: boolean, label: string, icon: React.ReactNode) =>
    enabled ? (
      <Link
        href={href(target.from, target.to)}
        aria-label={label}
        className="flex size-11 items-center justify-center text-heading"
      >
        {icon}
      </Link>
    ) : (
      <span aria-hidden className="flex size-11 items-center justify-center text-ink-300 opacity-50">
        {icon}
      </span>
    );

  return (
    <div>
      <div className="flex items-center rounded-[16px] bg-surface px-1 shadow-sm">
        {arrow(previous, previous.to >= first, "Previous semester", <ChevronLeft size={20} />)}
        <p className="flex-1 text-center text-[15px] font-bold text-ink-900">
          {rangeLabel(review.from, review.to)}
        </p>
        {arrow(next, next.from <= monthOf(today), "Next semester", <ChevronRight size={20} />)}
      </div>

      {/* Keyed so it closes again once the new range has loaded. */}
      <details key={`${review.from}${review.to}`} className="text-center">
        <summary className="inline-flex min-h-11 cursor-pointer list-none items-center text-[13px] font-semibold text-heading underline [&::-webkit-details-marker]:hidden">
          Other range
        </summary>
        <form action="/charts" className={`${CARD} flex flex-wrap items-end gap-3 text-left`}>
          {(["from", "to"] as const).map((name) => (
            <label key={name} className="min-w-0 flex-1">
              <span className="label text-ink-500">{name === "from" ? "From" : "To"}</span>
              <select
                name={name}
                defaultValue={review[name].slice(0, 7)}
                className="mt-1 h-11 w-full rounded-[12px] border bg-surface px-2 text-[14px] text-ink-900"
                style={{ borderColor: "var(--border-default)" }}
              >
                {options.map((m) => (
                  <option key={m} value={m.slice(0, 7)}>
                    {formatMonth(m)}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <button type="submit" className="h-11 rounded-[10px] bg-hero px-4 text-[14px] font-bold text-white">
            Show
          </button>
        </form>
      </details>
    </div>
  );
}

export default async function ReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const [params, input] = await Promise.all([searchParams, getReviewInput()]);
  const current = semesterOf(monthOf(input.today));
  const asked = (value: string | undefined, fallback: string) =>
    value && MONTH_PARAM.test(value) ? `${value}-01` : fallback;
  const fallback = asked(params.from, "") ? semesterOf(asked(params.from, "")) : current;
  const range = clampRange(
    asked(params.from, fallback.from),
    asked(params.to, fallback.to),
    input.openingMonth,
    input.today
  );
  const review = buildReview(input, range.from, range.to);

  const { start, end, why, everyday, inProgress } = review;
  const approx = inProgress ? "" : "≈";
  const semester = semesterOf(review.from);
  const isSemester = semester.from === review.from && semester.to === review.to;
  const versus = isSemester
    ? "last semester"
    : review.months === 1
      ? "the month before"
      : `the ${review.months} months before`;
  const since = review.startDate.slice(0, 4) === review.endDate.slice(0, 4)
    ? dayLabel(review.startDate)
    : `${dayLabel(review.startDate)} ${review.startDate.slice(0, 4)}`;

  const change = end.total - start.total;
  const debtOf = (w: Review["end"]) => w.installments + Math.max(0, w.cardOwed);
  const owed = debtOf(end);
  const owedChange = owed - debtOf(start);
  const restTotal = review.rest.reduce((sum, c) => sum + c.amount, 0);

  const whyRows = [
    ["Earned", why.earned],
    ["Everyday spending", why.everyday],
    ["New installment purchases", why.installments],
    ["Trading losses", why.losses],
    ["Other", why.other],
  ] as const;

  return (
    <div className="space-y-4 privacy-scope">
      <header>
        <h1 className="font-display text-[28px] font-extrabold tracking-[-0.03em] text-ink-900">
          Review
        </h1>
      </header>

      <RangePicker
        review={review}
        first={addMonths(input.openingMonth, 1)}
        last={current.to}
        today={input.today}
      />

      <section className="on-forest rounded-[28px] bg-hero p-5 text-white shadow-md">
        <h2 className="label" style={{ color: "var(--color-forest-100)" }}>
          Total worth
        </h2>
        <p className="mt-1 font-display text-[34px] font-extrabold tracking-[-0.02em]">
          <Money className="priv-left">
            {approx}
            {formatRupiahShort(end.total)}
          </Money>
        </p>
        <p className="text-[13px] font-semibold" style={{ color: "var(--color-lime-500)" }}>
          {change === 0 ? (
            `Unchanged since ${since}`
          ) : (
            <>
              {change > 0 ? "▲" : "▼"} <Money>≈{formatRupiahShort(Math.abs(change))}</Money>{" "}
              {change > 0 ? "richer" : "poorer"} than {since}
              {inProgress ? " so far" : ""}
            </>
          )}
        </p>

        <div className="mt-4">
          <Bars
            data={review.bars.map((b) => ({ month: b.month, value: b.total, estimate: b.estimate }))}
            height={96}
            fill="var(--color-lime-500)"
            tone="text-white"
          />
        </div>

        <div className="mb-2 mt-5">
          <h3 className="label" style={{ color: "var(--color-forest-100)" }}>
            Why it changed
          </h3>
        </div>
        <dl>
          {whyRows.map(([name, value]) => (
            <div
              key={name}
              className="flex min-h-10 items-center justify-between gap-3 border-t text-[13px]"
              style={{ borderColor: "rgb(255 255 255 / 0.14)" }}
            >
              <dt style={{ color: "var(--color-forest-100)" }}>{name}</dt>
              <dd className="font-bold">
                <Money>
                  {value !== 0 && (name === "New installment purchases" || name === "Other") ? "≈" : ""}
                  {signed(value)}
                </Money>
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-[11px]" style={{ color: "var(--color-forest-100)" }}>
          ≈ Estimate: in past months, installments and money lent are counted from their first
          scheduled payment.
        </p>
      </section>

      <section className={CARD}>
        <h2 className="label text-ink-500">Debts</h2>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
          <span className="font-display text-[22px] font-extrabold text-ink-900">
            {inProgress ? "You owe" : "You owed"}{" "}
            <Money className="priv-left">
              {approx}
              {formatRupiahShort(owed)}
            </Money>
          </span>
          {owedChange !== 0 && (
            <span
              className={`text-[13px] font-bold ${owedChange < 0 ? "text-positive-600" : "text-negative-600"}`}
            >
              {owedChange < 0 ? "▼" : "▲"} <Money>≈{short(Math.abs(owedChange))}</Money>
            </span>
          )}
        </p>
        <dl className="mt-2 text-[13px]">
          <div className="flex min-h-10 items-center justify-between border-t" style={HAIRLINE}>
            <dt className="text-ink-700">Paylater installments</dt>
            <dd className="font-bold text-ink-900">
              <Money>
                {approx}
                {formatRupiahShort(end.installments)}
              </Money>
            </dd>
          </div>
          <div className="flex min-h-10 items-center justify-between border-t" style={HAIRLINE}>
            <dt className="text-ink-700">{end.cardOwed < 0 ? "Credit card (in credit)" : "Credit card"}</dt>
            <dd className="font-bold text-ink-900">
              <Money>{formatRupiahShort(Math.abs(end.cardOwed))}</Money>
            </dd>
          </div>
        </dl>
        {review.installmentsEnd && (
          <p className="mt-2 text-[12px] text-ink-500">
            At the current schedule, installments end in {monthName(monthNumber(review.installmentsEnd))}{" "}
            {review.installmentsEnd.slice(0, 4)}.
          </p>
        )}
      </section>

      <section className={CARD}>
        <h2 className="label text-ink-500">Where it went</h2>
        <p className="mt-1 text-[14px] leading-snug text-ink-800">
          Everyday spending {inProgress ? "is" : "was"}{" "}
          {everyday.delta === null ? (
            <>
              <Money>{formatRupiah(everyday.total)}</Money>
              {inProgress ? " so far" : ""}. There are no earlier records to compare with.
            </>
          ) : everyday.delta === 0 ? (
            `the same as ${versus}${inProgress ? " so far" : ""}.`
          ) : (
            <>
              <Money>{formatRupiahShort(Math.abs(everyday.delta))}</Money>{" "}
              {everyday.delta > 0 ? "higher" : "lower"} than {versus}
              {inProgress ? " so far" : ""}
              {everyday.driver ? `, mostly ${everyday.driver}` : ""}.
            </>
          )}
        </p>

        <div className="mt-2">
          {everyday.categories.slice(0, TOP).map((c) => (
            <CategoryRow key={c.id ?? "none"} category={c} versus={versus} />
          ))}
        </div>
        {everyday.categories.length === 0 && (
          <p className="py-3 text-[13px] text-ink-500">No everyday spending in this range.</p>
        )}
        {everyday.categories.length > TOP && (
          <details className="group/all border-t" style={HAIRLINE}>
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center gap-1 text-[13px] font-bold text-heading [&::-webkit-details-marker]:hidden">
              <span className="group-open/all:hidden">Show all categories</span>
              <span className="hidden group-open/all:inline">Show fewer</span>
              <ChevronDown size={16} className="group-open/all:rotate-180" />
            </summary>
            {everyday.categories.slice(TOP).map((c) => (
              <CategoryRow key={c.id ?? "none"} category={c} versus={versus} />
            ))}
          </details>
        )}
      </section>

      {review.rest.length > 0 && (
        <details className={`group/rest ${CARD} py-2`}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
            <span className="flex-1 text-[14px] font-bold text-ink-900">Installments, lending, losses</span>
            <Money className="text-[14px] font-bold text-ink-900">{formatRupiahShort(restTotal)}</Money>
            <ChevronDown size={16} className="shrink-0 text-ink-300 group-open/rest:rotate-180" />
          </summary>
          <div className="border-t" style={HAIRLINE}>
            {review.rest.map((c) => (
              <CategoryRow key={c.id ?? "none"} category={c} versus={versus} />
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
