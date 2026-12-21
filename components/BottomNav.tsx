"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ComponentType } from "react";
import AddSheet from "./AddSheet";
import MoveSheet from "./MoveSheet";
import { OPEN_ADD_EVENT } from "./ReviewDueButton";
import type { EtfAddOptions } from "@/lib/etf";
import type { BondAddOptions } from "@/lib/bonds";
import type { CryptoAddOptions } from "@/lib/crypto";
import type { ForexAddOptions } from "@/lib/forex";
import type {
  Category,
  CategoryGroup,
  CategoryGroupMember,
  RecurringEntry,
  Wallet,
} from "@/lib/types";
import {
  House,
  FileText,
  Plus,
  ArrowUpDown,
  Grid,
  Loader,
  type IconProps,
} from "./icons";

// The design system's tab bar is a flat white row with a lime underline on the active tab and
// no backdrop blur anywhere. Atlas the ledger needs Add to stay the primary action, so the
// centre slot keeps ATLAS.md's raised circle — recoloured to lime-500 with a forest glyph.

type Slot = {
  href: string;
  label: string;
  Icon: ComponentType<IconProps>;
  /** Matches this tab when the pathname equals or sits under any of these. */
  match: string[];
};

// "/add" and "/move" are not routes — those slots open their bottom sheets in place.
// Budgets lives under More.
const SLOTS: Slot[] = [
  { href: "/dashboard", label: "Home", Icon: House, match: ["/dashboard"] },
  { href: "/history", label: "History", Icon: FileText, match: ["/history"] },
  { href: "/add", label: "Add", Icon: Plus, match: ["/add"] },
  { href: "/move", label: "Move", Icon: ArrowUpDown, match: [] },
  { href: "/more", label: "More", Icon: Grid, match: ["/more"] },
];

export default function BottomNav({
  wallets = [],
  categories = [],
  groups = [],
  members = [],
  recentCategoryIds = [],
  recurring = [],
  stockWalletId = null,
  etfWalletId = null,
  etf,
  bondWalletId = null,
  bond,
  cryptoWalletId = null,
  crypto,
  forex,
  loading = false,
}: {
  wallets?: Wallet[];
  categories?: Category[];
  groups?: CategoryGroup[];
  members?: CategoryGroupMember[];
  recentCategoryIds?: number[];
  recurring?: RecurringEntry[];
  stockWalletId?: number | null;
  etfWalletId?: number | null;
  etf?: EtfAddOptions;
  bondWalletId?: number | null;
  bond?: BondAddOptions;
  cryptoWalletId?: number | null;
  crypto?: CryptoAddOptions;
  forex?: ForexAddOptions;
  /** True in the layout's Suspense fallback: same visuals, but the sheets stay closed. */
  loading?: boolean;
}) {
  const pathname = usePathname() || "";
  const [addOpen, setAddOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);

  useEffect(() => {
    if (loading) return;
    const openAdd = () => setAddOpen(true);
    window.addEventListener(OPEN_ADD_EVENT, openAdd);
    return () => window.removeEventListener(OPEN_ADD_EVENT, openAdd);
  }, [loading]);

  // Longest match wins, so /more/budgets lights Budget rather than More.
  const activeHref = SLOTS.reduce<string | null>((best, slot) => {
    const hit = slot.match.some(
      (m) => pathname === m || pathname.startsWith(`${m}/`)
    );
    if (!hit) return best;
    if (!best || slot.href.length > best.length) return slot.href;
    return best;
  }, null);

  return (
    <>
      <nav className="sticky bottom-0 z-30 mt-auto border-t border-[var(--border-subtle)] bg-white safe-bottom">
      <div className="mx-auto flex max-w-md items-start justify-around px-3 pt-3 pb-2">
        {SLOTS.map((slot) => {
          const active = activeHref === slot.href;

          if (slot.href === "/add") {
            return (
              <button
                key={slot.href}
                type="button"
                onClick={() => !loading && setAddOpen(true)}
                aria-label="Add a transaction"
                aria-haspopup="dialog"
                aria-expanded={addOpen}
                className="-mt-7 flex flex-col items-center gap-1.5"
              >
                <span
                  className="flex h-16 w-16 items-center justify-center rounded-full bg-lime-500 text-forest-800 ring-4 ring-white transition-colors hover:bg-lime-600"
                  style={{ boxShadow: "0 18px 44px rgb(0 43 15 / 0.18)" }}
                >
                  <slot.Icon size={28} strokeWidth={2.5} />
                </span>
                <span className="text-[11px] font-semibold text-forest-800">
                  {slot.label}
                </span>
              </button>
            );
          }

          if (slot.href === "/move") {
            return (
              <button
                key={slot.href}
                type="button"
                onClick={() => !loading && setMoveOpen(true)}
                aria-label="Move money"
                aria-haspopup="dialog"
                aria-expanded={moveOpen}
                className="flex flex-col items-center gap-1.5 px-2.5 py-0.5"
              >
                <slot.Icon size={22} className="text-ink-300" />
                <span className="text-[11px] font-semibold text-ink-500">
                  {slot.label}
                </span>
                <span className="h-[3px] w-[18px] rounded-[3px] bg-transparent" />
              </button>
            );
          }

          return (
            <Link
              key={slot.href}
              href={slot.href}
              aria-current={active ? "page" : undefined}
              className="flex flex-col items-center gap-1.5 px-2.5 py-0.5 no-underline"
            >
              <TabBody Icon={slot.Icon} label={slot.label} active={active} />
            </Link>
          );
        })}
        </div>
      </nav>

      {!loading && (
        <>
          <AddSheet
            wallets={wallets}
            categories={categories}
            groups={groups}
            members={members}
            recentCategoryIds={recentCategoryIds}
            recurring={recurring}
            stockWalletId={stockWalletId}
            etfWalletId={etfWalletId}
            etf={etf}
            bondWalletId={bondWalletId}
            bond={bond}
            cryptoWalletId={cryptoWalletId}
            crypto={crypto}
            forex={forex}
            open={addOpen}
            onClose={() => setAddOpen(false)}
          />

          <MoveSheet
            wallets={wallets}
            categories={categories}
            open={moveOpen}
            onClose={() => setMoveOpen(false)}
          />
        </>
      )}
    </>
  );
}

/**
 * Icon + label + underline for one tab. Lives inside the tab's <Link> so `useLinkStatus`
 * can light the tapped tab the instant the navigation starts — the underline moves
 * immediately, and a spinner covers the icon once the trip has taken more than 150ms.
 */
function TabBody({
  Icon,
  label,
  active,
}: {
  Icon: ComponentType<IconProps>;
  label: string;
  active: boolean;
}) {
  const { pending } = useLinkStatus();
  const lit = active || pending;

  return (
    <>
      <span className="relative flex items-center justify-center">
        <Icon size={22} className={lit ? "text-forest-800" : "text-ink-300"} />
        {pending && (
          <span className="pending-reveal absolute inset-0 flex items-center justify-center bg-white">
            <Loader size={20} className="nav-spin text-forest-800" />
          </span>
        )}
      </span>
      <span
        className={`text-[11px] font-semibold ${
          lit ? "text-forest-800" : "text-ink-500"
        }`}
      >
        {label}
      </span>
      <span
        className={`h-[3px] w-[18px] rounded-[3px] ${
          lit ? "bg-lime-500" : "bg-transparent"
        }`}
      />
    </>
  );
}
