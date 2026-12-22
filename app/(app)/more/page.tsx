import Link from "next/link";
import {
  ArrowUpRight,
  Bell,
  Bitcoin,
  ChevronDown,
  Coins,
  CreditCard,
  DollarSign,
  FileText,
  Globe,
  LineChart,
  SlidersHorizontal,
  Star,
  Wallet as WalletIcon,
} from "@/components/icons";
import PendingChevron from "@/components/PendingChevron";
import type { ComponentType } from "react";
import type { IconProps } from "@/components/icons";

export const metadata = { title: "More · Atlas" };

interface Item {
  href: string;
  label: string;
  hint: string;
  Icon: ComponentType<IconProps>;
}

const PRIMARY: Item[] = [
  { href: "/more/cashflow", label: "Expected cashflow", hint: "What a month is planned to do", Icon: ArrowUpRight },
];

/** Where money is held or owed: cash wallets, and the cards that are wallets run negative. */
const ACCOUNTS: Item[] = [
  { href: "/more/wallets", label: "Wallets", hint: "Where your cash lives", Icon: WalletIcon },
  { href: "/more/cards", label: "Credit cards", hint: "Bill, minimum payment, interest", Icon: CreditCard },
];

const INVESTMENT: Item[] = [
  { href: "/stocks", label: "Stocks", hint: "Holdings, trades, dividends", Icon: LineChart },
  { href: "/bonds", label: "Bonds", hint: "Principal held and coupons", Icon: FileText },
  { href: "/crypto", label: "Crypto", hint: "Coins held, live value", Icon: Bitcoin },
  { href: "/etf", label: "ETF", hint: "US ETFs and broker cash, in USD", Icon: DollarSign },
  { href: "/more/forex", label: "Forex", hint: "Foreign currency, outside net worth", Icon: Globe },
];

const MANAGE: Item[] = [
  { href: "/more/budgets", label: "Budgets", hint: "Limits and targets per category", Icon: SlidersHorizontal },
  { href: "/more/recurring", label: "Recurring", hint: "Rent, salary, subscriptions", Icon: Bell },
  { href: "/more/paylater", label: "Installments", hint: "What you owe each month", Icon: CreditCard },
  { href: "/more/loans", label: "Lending", hint: "Money other people owe you", Icon: Coins },
  { href: "/more/categories", label: "Categories", hint: "What your transactions get labelled with", Icon: FileText },
  { href: "/charts", label: "Review", hint: "Total worth, debts, where money went", Icon: LineChart },
  { href: "/more/settings", label: "Settings", hint: "Appearance, privacy, backup, log out", Icon: Star },
];

export default function MorePage() {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-[28px] font-extrabold tracking-[-0.03em] text-ink-900">
          More
        </h1>
      </header>

      <ItemList items={PRIMARY} />

      <ItemGroup label="Accounts" Icon={WalletIcon} items={ACCOUNTS} />

      <ItemGroup label="Investment" Icon={LineChart} items={INVESTMENT} />

      <ItemList items={MANAGE} />

    </div>
  );
}

/** A collapsible group of entries, closed at rest so the menu stays one screen. */
function ItemGroup({
  label,
  Icon,
  items,
}: {
  label: string;
  Icon: ComponentType<IconProps>;
  items: Item[];
}) {
  return (
    <details className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-[var(--shadow-xs)]">
      <summary className="flex items-center gap-3 px-4 py-3.5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-cream-100 text-heading">
          <Icon size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-ink-900">{label}</span>
          <span className="block truncate text-[13px] text-ink-500">
            {items.map((item) => item.label).join(" · ")}
          </span>
        </span>
        <span className="chevron text-ink-300">
          <ChevronDown size={18} />
        </span>
      </summary>
      <div className="border-t border-[var(--border-subtle)]">
        {items.map((item, i) => (
          <Row key={item.href} item={item} first={i === 0} />
        ))}
      </div>
    </details>
  );
}

function ItemList({ items }: { items: Item[] }) {
  return (
    <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-[var(--shadow-xs)]">
      {items.map((item, i) => (
        <Row key={item.href} item={item} first={i === 0} />
      ))}
    </div>
  );
}

function Row({ item, first }: { item: Item; first: boolean }) {
  return (
    <Link
      href={item.href}
      className={`flex items-center gap-3 px-4 py-3.5 no-underline ${
        first ? "" : "border-t border-[var(--border-subtle)]"
      }`}
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-cream-100 text-heading">
        <item.Icon size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold text-ink-900">
          {item.label}
        </span>
        <span className="block truncate text-[13px] text-ink-500">
          {item.hint}
        </span>
      </span>
      <PendingChevron size={18} className="shrink-0 text-ink-300" />
    </Link>
  );
}
