import Link from "next/link";
import { ChevronLeft } from "@/components/icons";
import {
  getLoanCollections,
  getLoanPayments,
  getLoans,
  getPaylaterProviders,
  getWallets,
} from "@/lib/data";
import { formatRupiah, todayISO } from "@/lib/format";
import { loanMeta, loanTotals, timeAgo } from "@/lib/loans";
import { getSettings } from "@/lib/settings";
import AddLoanSheet from "./AddLoanSheet";
import PersonCard, { type LoanRow } from "./PersonCard";

export const dynamic = "force-dynamic";

export const metadata = { title: "Lending · Atlas" };

const TABS = [
  { key: "unfinished", label: "Unfinished" },
  { key: "finished", label: "Finished" },
] as const;

export default async function LoansPage({
  searchParams,
}: {
  searchParams: Promise<{ t?: string }>;
}) {
  const { t } = await searchParams;
  const tab = t === "finished" ? "finished" : "unfinished";

  const [loans, payments, collections, wallets, providers, settings] = await Promise.all([
    getLoans(),
    getLoanPayments(),
    getLoanCollections(),
    getWallets(),
    getPaylaterProviders(),
    getSettings(),
  ]);

  const today = todayISO();

  const rows: LoanRow[] = loans.map((loan) => {
    const schedule = payments
      .filter((p) => p.loan_id === loan.id)
      .sort((a, b) => (a.period_month < b.period_month ? -1 : 1));
    const ids = new Set(schedule.map((p) => p.id));
    const received = collections.filter((c) => ids.has(c.payment_id));
    const meta = loanMeta(settings, loan.id);
    const totals = loanTotals(loan.installment, schedule);
    const plan = meta ? meta.plan : schedule.length > 1;
    const lastPaid = received.map((c) => c.occurred_on).sort().pop();
    return {
      loan,
      schedule,
      collections: received,
      meta,
      plan,
      left: totals.left,
      finished: totals.finished,
      status: plan
        ? `${totals.monthsLeft} of ${schedule.length} months left`
        : lastPaid
          ? `Last paid ${timeAgo(lastPaid, today)}`
          : totals.collected > 0
            ? "Partly paid"
            : "Nothing paid yet",
    };
  });

  const total = rows.reduce((sum, r) => sum + r.left, 0);

  // One card per person, biggest balance first. Loans stay separate underneath.
  const people = new Map<string, LoanRow[]>();
  for (const row of rows) {
    if (row.finished !== (tab === "finished")) continue;
    const key = row.loan.person.trim().toLowerCase();
    people.set(key, [...(people.get(key) ?? []), row]);
  }
  const groups = [...people.entries()]
    .map(([key, list]) => ({
      key,
      name: list[0].loan.person.trim(),
      left: list.reduce((sum, r) => sum + r.left, 0),
      rows: list,
    }))
    .sort((a, b) => b.left - a.left || a.name.localeCompare(b.name));

  return (
    <div className="space-y-4 privacy-scope">
      <header className="flex items-center gap-1">
        <Link
          href="/more"
          aria-label="Back to more"
          className="-ml-2 inline-flex h-9 w-9 items-center justify-center rounded-full text-forest-800 no-underline"
        >
          <ChevronLeft size={20} />
        </Link>
        <h1 className="font-display text-[24px] font-extrabold tracking-[-0.03em] text-ink-900">
          Lending
        </h1>
      </header>

      <section className="rounded-[var(--radius-card)] bg-forest-800 p-5 on-forest">
        <div className="label" style={{ color: "var(--color-forest-300)" }}>
          Owed to you
        </div>
        <div className="mt-1 font-display text-[32px] font-extrabold tracking-[-0.03em] text-white tabular-nums">
          {formatRupiah(total)}
        </div>
      </section>

      <nav className="flex gap-2">
        {TABS.map((x) => (
          <Link
            key={x.key}
            href={`/more/loans?t=${x.key}`}
            aria-current={x.key === tab ? "page" : undefined}
            className={`chip no-underline ${x.key === tab ? "chip-on" : ""}`}
          >
            {x.label}
          </Link>
        ))}
      </nav>

      {groups.length === 0 ? (
        <div className="rounded-[var(--radius-card)] bg-white px-5 py-8 text-center text-[14px] text-ink-500 shadow-[var(--shadow-xs)]">
          {loans.length === 0
            ? "Nobody owes you anything yet."
            : tab === "finished"
              ? "Nothing finished yet."
              : "Everything has been paid back."}
        </div>
      ) : (
        <div className="space-y-3">
          {groups.map((group) => (
            <PersonCard
              key={group.key}
              name={group.name}
              left={group.left}
              rows={group.rows}
              wallets={wallets}
            />
          ))}
        </div>
      )}

      <AddLoanSheet providers={providers} wallets={wallets} />
    </div>
  );
}
