import Link from "next/link";
import ConfirmDeleteButton from "@/components/ConfirmDeleteButton";
import { ChevronDown, ChevronLeft } from "@/components/icons";
import { getCategories, getRecurringEntries, getWallets } from "@/lib/data";
import { formatDateShort, formatRupiah } from "@/lib/format";
import RecurringForm, { AddRecurringSheet } from "./RecurringForm";
import { deleteRecurring } from "./actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "Recurring · Atlas" };

export default async function RecurringPage() {
  const [entries, categories, wallets] = await Promise.all([
    getRecurringEntries(),
    getCategories(),
    getWallets(),
  ]);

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
          Recurring
        </h1>
      </header>

      <p className="text-[14px] text-ink-500">
        Rent, salary, subscriptions. Each one waits in the Add sheet from its due
        date, and nothing is recorded until you save it there.
      </p>

      <AddRecurringSheet categories={categories} wallets={wallets} />

      {entries.length === 0 ? (
        <p className="rounded-[var(--radius-card)] bg-surface px-5 py-8 text-center text-[14px] text-ink-500 shadow-[var(--shadow-xs)]">
          No recurring entries yet.
        </p>
      ) : (
        <div className="space-y-2">
          {entries.map((entry) => {
            const category = categories.find((c) => c.id === entry.category_id);
            const wallet = wallets.find((w) => w.id === entry.wallet_id);
            const name = entry.description || category?.name || "Recurring entry";
            return (
              // Keyed by content: a saved edit remounts the row closed, on its new values.
              <details
                key={JSON.stringify(entry)}
                className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-[var(--shadow-xs)]"
              >
                <summary className="flex items-center gap-3 px-4 py-3.5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-ink-900">
                      {name}
                    </span>
                    {category && wallet ? (
                      <span className="block truncate text-[13px] text-ink-500">
                        Next {formatDateShort(entry.next_due)} ·{" "}
                        {entry.period === "weekly" ? "Weekly" : "Monthly"} · {wallet.name}
                      </span>
                    ) : (
                      <span className="block text-[13px] text-negative-600">
                        Paused: choose another {category ? "wallet" : "category"}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-[15px] font-bold text-ink-900 tabular-nums">
                    {formatRupiah(entry.amount)}
                  </span>
                  <span className="chevron text-ink-300">
                    <ChevronDown size={18} />
                  </span>
                </summary>
                <div className="space-y-2 border-t border-[var(--border-subtle)] p-4">
                  <RecurringForm
                    categories={categories}
                    wallets={wallets}
                    entry={entry}
                  />
                  <ConfirmDeleteButton
                    action={deleteRecurring.bind(null, entry.id)}
                    message={`Stop repeating ${name}? Transactions already saved stay in History.`}
                    variant="block"
                  />
                </div>
              </details>
            );
          })}
        </div>
      )}
    </div>
  );
}
