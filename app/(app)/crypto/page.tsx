import ConfirmDeleteButton from "@/components/ConfirmDeleteButton";
import RefreshOnFocus from "@/components/RefreshOnFocus";
import { ChevronRight } from "@/components/icons";
import { getCryptoPortfolio, getCryptoTrades } from "@/lib/crypto";
import {
  formatDateShort,
  formatNumber,
  formatRupiah,
  formatUnits,
} from "@/lib/format";
import { deleteCryptoTrade } from "./actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "Crypto · Atlas" };

export default async function CryptoPage() {
  const [portfolio, trades] = await Promise.all([
    getCryptoPortfolio(),
    getCryptoTrades(),
  ]);

  // Total P/L = what sales already made + what the priced coins are up or down right now.
  const totalPl = portfolio.lifetimeRealizedPl + portfolio.unrealizedPl;
  // Percentage against everything ever bought, so it still means something after a sell-out.
  // A coin with no live price is left out of the percentage, like it is left out of the P/L.
  const everBought = trades
    .filter((t) => t.side === "buy" && !portfolio.missing.includes(t.symbol))
    .reduce((sum, t) => sum + t.idr, 0);
  const pctPl = everBought > 0 ? (totalPl / everBought) * 100 : 0;
  const hasHistory = trades.length > 0;

  // Coins fully sold keep their realized P/L visible here, so past trades still count.
  const heldSymbols = new Set(portfolio.holdings.map((h) => h.symbol));
  const soldOutMap = new Map<string, { realizedPl: number; sells: number }>();
  for (const t of trades) {
    if (heldSymbols.has(t.symbol)) continue;
    const entry = soldOutMap.get(t.symbol) ?? { realizedPl: 0, sells: 0 };
    if (t.side === "sell") {
      entry.realizedPl += t.realized_pl ?? 0;
      entry.sells += 1;
    }
    soldOutMap.set(t.symbol, entry);
  }
  const soldOut = [...soldOutMap.entries()]
    .map(([symbol, v]) => ({ symbol, ...v }))
    .sort((a, b) => a.symbol.localeCompare(b.symbol));

  return (
    <div className="space-y-5 privacy-scope">
      <RefreshOnFocus />

      <header>
        <h1 className="font-display text-[28px] font-extrabold tracking-[-0.03em] text-ink-900">
          Crypto
        </h1>
      </header>

      {/* --- Total profit/loss hero ------------------------------------------ */}
      <section className="rounded-[var(--radius-card)] bg-hero p-5 on-forest">
        <div className="label" style={{ color: "var(--color-forest-300)" }}>
          Total profit / loss
        </div>
        <div className="font-display text-[34px] font-extrabold leading-none tracking-[-0.03em] text-white tabular-nums">
          {totalPl < 0 ? "−" : ""}
          {formatRupiah(Math.abs(totalPl))}
        </div>
        {hasHistory && (
          <div
            className="mt-1.5 text-[13px] font-semibold tabular-nums"
            style={{
              color:
                totalPl >= 0
                  ? "var(--color-lime-500)"
                  : "var(--color-negative-500)",
            }}
          >
            {totalPl >= 0 ? "▲" : "▼"} {Math.abs(pctPl).toFixed(1)}%
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-2">
          <div
            className="rounded-[14px] p-3"
            style={{ background: "rgb(255 255 255 / 0.08)" }}
          >
            <div className="label" style={{ color: "var(--color-forest-300)" }}>
              Total invested
            </div>
            <div className="font-display text-[16px] font-bold text-white tabular-nums">
              {formatRupiah(portfolio.totalCost)}
            </div>
          </div>
          <div
            className="rounded-[14px] p-3"
            style={{ background: "rgb(255 255 255 / 0.08)" }}
          >
            <div className="label" style={{ color: "var(--color-forest-300)" }}>
              Coins held
            </div>
            <div className="font-display text-[16px] font-bold text-white">
              {portfolio.holdings.length}
            </div>
          </div>
        </div>

        {portfolio.missing.length > 0 && (
          <p
            className="mt-3 text-[12px]"
            style={{ color: "var(--color-warning-500)" }}
          >
            No live price for {portfolio.missing.join(", ")}. It is left out of the
            profit/loss above until a price is available, so the percentage stays honest.
          </p>
        )}
      </section>

      <p className="text-[13px] text-ink-500">
        Record a buy or sell from Add, then Trade and Crypto.
      </p>

      {/* --- Holdings ------------------------------------------------------ */}
      <section>
        <h2 className="label mb-3">Holdings</h2>
        {portfolio.holdings.length === 0 ? (
          <p className="rounded-[var(--radius-card)] bg-surface px-5 py-8 text-center text-[14px] text-ink-500 shadow-[var(--shadow-xs)]">
            {hasHistory
              ? "No coins held right now. Your past trades still count in the total above."
              : "No coins yet. Add your first trade in Add > Trade > Crypto."}
          </p>
        ) : (
          <div className="space-y-2">
            {portfolio.holdings.map((holding) => {
              const timeline = trades
                .filter((t) => t.symbol === holding.symbol)
                .map((t) => ({
                  id: t.id,
                  date: t.occurred_on,
                  label: `${t.side === "buy" ? "Buy" : "Sell"} ${formatUnits(t.units)}${
                    t.opening ? " · opening" : ""
                  }`,
                  amount: t.idr,
                  tone: t.side === "buy" ? "text-ink-900" : "text-positive-600",
                }));

              return (
                <details
                  key={holding.symbol}
                  className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-[var(--shadow-xs)]"
                >
                  <summary className="flex items-center gap-3 px-4 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-bold text-ink-900">
                        {holding.symbol}
                      </span>
                      <span className="block text-[13px] text-ink-500 tabular-nums">
                        {formatUnits(holding.units)} ·{" "}
                        {formatNumber(Math.round(holding.avgPerUnit))}
                        {holding.price != null && (
                          <> → {formatNumber(Math.round(holding.price))}</>
                        )}
                      </span>
                    </span>

                    <span className="shrink-0 text-right">
                      <span className="block text-[15px] font-bold text-ink-900 tabular-nums">
                        {holding.value == null ? "—" : formatRupiah(holding.value)}
                      </span>
                      {holding.unrealizedPl != null && (
                        <span
                          className={`block text-[12px] font-semibold tabular-nums ${
                            holding.unrealizedPl >= 0
                              ? "text-positive-600"
                              : "text-negative-600"
                          }`}
                        >
                          {holding.unrealizedPl >= 0 ? "▲" : "▼"}{" "}
                          {formatRupiah(Math.abs(holding.unrealizedPl))}
                        </span>
                      )}
                    </span>

                    <span className="chevron shrink-0 text-ink-300">
                      <ChevronRight size={18} />
                    </span>
                  </summary>

                  <div className="border-t border-[var(--border-subtle)] p-4">
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-[13px]">
                      {[
                        ["Average cost", formatRupiah(Math.round(holding.avgPerUnit))],
                        [
                          "Live price",
                          holding.price == null ? "—" : formatRupiah(Math.round(holding.price)),
                        ],
                        ["Invested", formatRupiah(holding.costBasis)],
                        ["Proceeds", formatRupiah(holding.proceeds)],
                        ["Realized P/L", formatRupiah(holding.realizedPl)],
                      ].map(([label, value]) => (
                        <div key={label} className="flex justify-between gap-2">
                          <dt className="text-ink-500">{label}</dt>
                          <dd className="font-semibold text-ink-900 tabular-nums">
                            {value}
                          </dd>
                        </div>
                      ))}
                    </dl>

                    <div className="mt-3 border-t border-[var(--border-subtle)] pt-3">
                      <div className="label mb-1.5">Timeline</div>
                      <ul className="space-y-1">
                        {timeline.map((entry) => (
                          <li
                            key={entry.id}
                            className="flex items-baseline justify-between gap-2 text-[13px]"
                          >
                            <span className="text-ink-700">
                              {entry.label}
                              <span className="ml-1.5 text-ink-300">
                                {formatDateShort(entry.date)}
                              </span>
                            </span>
                            <span
                              className={`font-semibold tabular-nums ${entry.tone}`}
                            >
                              {formatRupiah(entry.amount)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </details>
              );
            })}
          </div>
        )}
      </section>

      {/* --- Sold out ------------------------------------------------------ */}
      {soldOut.length > 0 && (
        <section>
          <h2 className="label mb-3">Sold out</h2>
          <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-[var(--shadow-xs)]">
            {soldOut.map((coin, i) => (
              <div
                key={coin.symbol}
                className={`flex items-center justify-between gap-2 px-4 py-2.5 ${
                  i > 0 ? "border-t border-[var(--border-subtle)]" : ""
                }`}
              >
                <span className="text-[14px] font-medium text-ink-900">
                  {coin.symbol}
                </span>
                <span
                  className={`text-[14px] font-semibold tabular-nums ${
                    coin.realizedPl >= 0 ? "text-positive-600" : "text-negative-600"
                  }`}
                >
                  {coin.realizedPl >= 0 ? "+" : "−"}
                  {formatRupiah(Math.abs(coin.realizedPl))}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* --- Recent activity ----------------------------------------------- */}
      {trades.length > 0 && (
        <section>
          <h2 className="label mb-3">Recent activity</h2>
          <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-[var(--shadow-xs)]">
            {trades.slice(0, 30).map((trade, i) => (
              <div
                key={trade.id}
                className={`flex items-center gap-2 px-4 py-2.5 ${
                  i > 0 ? "border-t border-[var(--border-subtle)]" : ""
                }`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium text-ink-900">
                    {trade.side === "buy" ? "Buy" : "Sell"}{" "}
                    {formatUnits(trade.units)} {trade.symbol}
                    {trade.opening && " · opening"}
                  </span>
                  <span className="block text-[12px] text-ink-500">
                    {formatDateShort(trade.occurred_on)}
                    {trade.realized_pl != null && trade.realized_pl !== 0 && (
                      <span
                        className={`tabular-nums ${
                          trade.realized_pl > 0
                            ? "text-positive-600"
                            : "text-negative-600"
                        }`}
                      >
                        {" "}
                        · {trade.realized_pl > 0 ? "+" : "−"}
                        {formatRupiah(Math.abs(trade.realized_pl))}
                      </span>
                    )}
                  </span>
                </span>
                <span className="shrink-0 text-[14px] font-semibold text-ink-900 tabular-nums">
                  {formatRupiah(trade.idr)}
                </span>
                <ConfirmDeleteButton
                  action={deleteCryptoTrade.bind(null, trade.id)}
                  message={`Delete this ${trade.side} of ${formatUnits(trade.units)} ${trade.symbol}? Every ledger row it booked is removed too.`}
                  triggerLabel={`Delete ${trade.symbol} ${trade.side}`}
                />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
