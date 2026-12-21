import Link from "next/link";
import { currentMonthKey, deriveWalletBalances, getCategories, getWallets } from "@/lib/data";
import { todayISO } from "@/lib/format";
import { walletEffect, isAdjustment } from "@/lib/adjustment";
import { getWalletRecentTransactions, getWalletUsage } from "@/lib/walletData";
import { ChevronLeft } from "@/components/icons";
import AddWalletForm from "./AddWalletForm";
import WalletList, { type WalletItem } from "./WalletList";
import type { RecentRow } from "./MatchBalanceForm";

export const dynamic = "force-dynamic";

export const metadata = { title: "Wallets · Atlas" };

export default async function WalletsPage() {
  const [wallets, balances, categories] = await Promise.all([
    getWallets(true),
    deriveWalletBalances(currentMonthKey()),
    getCategories(true),
  ]);
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const walletName = new Map(wallets.map((w) => [w.id, w.name]));

  const activeWallets = wallets.filter((w) => !w.archived);
  const archivedWallets = wallets.filter((w) => w.archived);

  // The sheet shows the last ten rows of whichever wallet is opened; loading them here keeps
  // opening it instant. A wallet list is short, so this is a handful of small queries.
  const [recentLists, usage] = await Promise.all([
    Promise.all(activeWallets.map((w) => getWalletRecentTransactions(w.id, 10))),
    Promise.all(archivedWallets.map((w) => getWalletUsage(w.id))),
  ]);

  const recent: Record<number, RecentRow[]> = {};
  activeWallets.forEach((wallet, i) => {
    recent[wallet.id] = recentLists[i].map((txn) => {
      const other =
        txn.type === "transfer" && !isAdjustment(txn)
          ? walletName.get(
              (txn.source_wallet_id === wallet.id ? txn.dest_wallet_id : txn.source_wallet_id) ?? -1
            )
          : null;
      return {
        id: txn.id,
        date: txn.occurred_on,
        label:
          txn.description ||
          (txn.category_id != null ? catName.get(txn.category_id) : null) ||
          (other ? `Transfer · ${other}` : "Transfer"),
        effect: walletEffect(txn, wallet.id),
      };
    });
  });

  const active: WalletItem[] = activeWallets.map((w) => ({
    id: w.id,
    name: w.name,
    balance: balances.get(w.id) ?? 0,
    archived: false,
    deletable: false,
  }));
  const archived: WalletItem[] = archivedWallets.map((w, i) => ({
    id: w.id,
    name: w.name,
    balance: balances.get(w.id) ?? 0,
    archived: true,
    deletable: usage[i] === 0,
  }));

  return (
    <div className="space-y-5 privacy-scope">
      <header className="flex items-center gap-1">
        <Link
          href="/more"
          aria-label="Back to more"
          className="-ml-2 inline-flex h-9 w-9 items-center justify-center rounded-full text-forest-800 no-underline"
        >
          <ChevronLeft size={20} />
        </Link>
        <h1 className="font-display text-[24px] font-extrabold tracking-[-0.03em] text-ink-900">
          Wallets
        </h1>
      </header>

      <p className="text-[14px] text-ink-500">
        Wallets hold real cash. Their total is your net worth; savings and
        investment buckets sit outside it. If a balance is off, open a wallet&rsquo;s
        menu and choose <strong>Match real balance</strong>. A credit card is a wallet
        too, one that runs negative by what you owe; add it on{" "}
        <Link href="/more/cards" className="font-semibold text-forest-800">
          Credit cards
        </Link>{" "}
        so it gets a bill and a due date.
      </p>

      <AddWalletForm />

      <WalletList active={active} archived={archived} recent={recent} today={todayISO()} />
    </div>
  );
}
