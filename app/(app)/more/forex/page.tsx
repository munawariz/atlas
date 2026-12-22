import Link from "next/link";
import ConfirmDeleteButton from "@/components/ConfirmDeleteButton";
import SubmitButton from "@/components/SubmitButton";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import { getCategories, monthKeyOf } from "@/lib/data";
import {
  forexAvgCost,
  getForexAccounts,
  getForexRate,
  getForexSpendCategories,
  getForexTransactions,
} from "@/lib/forex";
import { formatDateShort, formatMonth, formatRupiah } from "@/lib/format";
import { ForexAddCurrency } from "./ForexForms";
import { deleteForexAccount, deleteForexTransaction, setForexBalance } from "./actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "Forex · Atlas" };

export default async function ForexPage() {
  const [accounts, categories] = await Promise.all([
    getForexAccounts(),
    getCategories(true),
  ]);
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));

  const cards = await Promise.all(
    accounts.map(async (account) => {
      const [txns, rate] = await Promise.all([
        getForexTransactions(account.id),
        getForexRate(account.currency),
      ]);

      const avgCost = forexAvgCost(txns);
      const invested = Math.round(avgCost * account.units);
      const value = Math.round(rate * account.units);
      const gain = value - invested;
      const pct = invested > 0 ? (gain / invested) * 100 : 0;

      return { account, txns, rate, avgCost, invested, value, gain, pct };
    })
  );

  // One month-grouped log across every currency.
  const allTxns = cards
    .flatMap((card) =>
      card.txns.map((txn) => ({ ...txn, currency: card.account.currency }))
    )
    .sort((a, b) => (a.occurred_on < b.occurred_on ? 1 : -1));

  const spendCats = await getForexSpendCategories(
    allTxns
      .filter((t) => t.direction === "spend" && t.txn_id != null)
      .map((t) => t.txn_id as number)
  );

  const byMonth = new Map<string, typeof allTxns>();
  for (const txn of allTxns) {
    const month = monthKeyOf(txn.occurred_on);
    const list = byMonth.get(month) ?? [];
    list.push(txn);
    byMonth.set(month, list);
  }

  return (
    <div className="space-y-5 privacy-scope">
      <header className="flex items-center gap-1">
        <Link
          href="/more"
          aria-label="Back to more"
          className="-ml-2 inline-flex h-9 w-9 items-center justify-center rounded-full text-heading no-underline"
        >
          <ChevronLeft size={20} />
        </Link>
        <h1 className="font-display text-[24px] font-extrabold tracking-[-0.03em] text-ink-900">
          Forex
        </h1>
      </header>

      <p className="text-[14px] text-ink-500">Held separately because rates move.</p>

      <ForexAddCurrency />

      {cards.length === 0 ? (
        <p className="rounded-[var(--radius-card)] bg-surface px-5 py-8 text-center text-[14px] text-ink-500 shadow-[var(--shadow-xs)]">
          No currencies yet.
        </p>
      ) : (
        <>
          <div className="space-y-3">
            {cards.map((card) => {
              const cur = card.account.currency;
              return (
                <section
                  key={card.account.id}
                  className="rounded-[var(--radius-card)] bg-surface p-5 shadow-[var(--shadow-xs)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="label">{card.account.name}</div>

                    {/* Rare actions live in a small menu, not on the card face. */}
                    <details className="relative">
                      <summary
                        aria-label={`Options for ${cur}`}
                        className="cursor-pointer list-none px-2 text-[18px] leading-none text-ink-500"
                      >
                        ⋯
                      </summary>
                      <div className="absolute right-0 z-10 mt-1 w-[260px] space-y-3 rounded-[var(--radius-card)] bg-surface p-3 shadow-[var(--shadow-md,0_8px_24px_rgb(0_0_0/0.12))]">
                        <form action={setForexBalance} className="space-y-1.5">
                          <input type="hidden" name="account_id" value={card.account.id} />
                          <div className="text-[13px] font-semibold text-ink-900">Set balance</div>
                          <div className="flex gap-2">
                            <input
                              name="units"
                              inputMode="decimal"
                              defaultValue={card.account.units}
                              aria-label={`Corrected ${cur} balance`}
                              className="field flex-1"
                            />
                            <SubmitButton className="btn btn-sm btn-outline shrink-0">
                              Set
                            </SubmitButton>
                          </div>
                          <p className="text-[12px] text-ink-500">
                            Fixes a drift. No transaction is booked.
                          </p>
                        </form>
                        <div className="border-t border-[var(--border-subtle)] pt-3">
                          <ConfirmDeleteButton
                            action={deleteForexAccount.bind(null, card.account.id)}
                            message={`Delete ${cur} entirely? This removes every conversion and spending recorded against it and all of its ledger rows. There is no per-row way to rebuild this.`}
                            variant="block"
                            triggerLabel={`Delete ${cur}`}
                            className="btn btn-ghost w-full text-[13px] text-negative-600"
                          />
                        </div>
                      </div>
                    </details>
                  </div>

                  <div className="mt-1 font-display text-[34px] font-extrabold leading-none tracking-[-0.03em] text-ink-900">
                    <span className="tabular-nums">{card.account.units.toLocaleString()}</span>{" "}
                    <span className="text-[18px] font-bold text-ink-500">{cur}</span>
                  </div>

                  <dl className="mt-3 space-y-1 text-[13px]">
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-500">Average rate paid</dt>
                      <dd className="font-semibold text-ink-900 tabular-nums">
                        {formatRupiah(Math.round(card.avgCost))} per {cur}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-500">Worth today</dt>
                      <dd className="font-semibold text-ink-900 tabular-nums">
                        {card.rate > 0 ? formatRupiah(card.value) : "No live rate"}
                      </dd>
                    </div>
                  </dl>

                  {card.rate > 0 && (
                    <p
                      className={`mt-2 text-[13px] font-semibold tabular-nums ${
                        card.gain >= 0 ? "text-positive-600" : "text-negative-600"
                      }`}
                    >
                      {card.gain >= 0 ? "▲" : "▼"} {formatRupiah(Math.abs(card.gain))} (
                      {card.pct.toFixed(1)}%) vs what you paid
                    </p>
                  )}
                  <p className="mt-1 text-[12px] text-ink-500">
                    {card.rate > 0 && (
                      <>
                        <span className="tabular-nums">
                          Live rate {formatRupiah(Math.round(card.rate))} per {cur}
                        </span>
                        .{" "}
                      </>
                    )}
                    Cash and e-money {cur} count as part of this balance.
                  </p>
                </section>
              );
            })}
          </div>

          <p className="text-[13px] text-ink-500">
            Convert or spend from Add, then Forex.
          </p>
        </>
      )}

      {byMonth.size > 0 && (
        <section className="space-y-3">
          <h2 className="label">History</h2>
          {[...byMonth.entries()].map(([month, txns]) => (
            <div key={month}>
              <div className="mb-1.5 text-[13px] font-semibold text-ink-500">
                {formatMonth(month)}
              </div>
              <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-[var(--shadow-xs)]">
                {txns.map((txn, i) => (
                  <div
                    key={txn.id}
                    className={`flex items-center gap-2 px-4 py-2.5 ${
                      i > 0 ? "border-t border-[var(--border-subtle)]" : ""
                    }`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-medium text-ink-900">
                        {txn.direction === "buy"
                          ? "Buy"
                          : txn.direction === "spend"
                            ? "Spent"
                            : "Sell"}{" "}
                        {txn.units.toLocaleString()} {txn.currency}
                      </span>
                      <span className="block text-[12px] text-ink-500">
                        {formatDateShort(txn.occurred_on)}
                        {txn.direction === "spend" && txn.txn_id != null && (
                          <>
                            {" "}
                            ·{" "}
                            {categoryName.get(spendCats.get(txn.txn_id) ?? -1) ?? "Uncategorized"}
                          </>
                        )}
                        {txn.realized_pl != null && txn.realized_pl !== 0 && (
                          <span
                            className={`tabular-nums ${
                              txn.realized_pl > 0
                                ? "text-positive-600"
                                : "text-negative-600"
                            }`}
                          >
                            {" "}
                            · {txn.realized_pl > 0 ? "+" : "−"}
                            {formatRupiah(Math.abs(txn.realized_pl))}
                          </span>
                        )}
                      </span>
                    </span>
                    <span className="shrink-0 text-[14px] font-semibold text-ink-900 tabular-nums">
                      {formatRupiah(txn.idr)}
                    </span>
                    <ConfirmDeleteButton
                      action={deleteForexTransaction.bind(null, txn.id)}
                      message={
                        txn.direction === "spend"
                          ? "Delete this spending? It removes the rupiah expense and puts the amount back into your balance."
                          : "Delete this conversion? It reverses both ledger rows it booked and restores the balance it moved."
                      }
                      triggerLabel={txn.direction === "spend" ? "Delete spending" : "Delete conversion"}
                    />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
