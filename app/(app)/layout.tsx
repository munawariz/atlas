import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import BottomNav from "@/components/BottomNav";
import DetailsMotion from "@/components/DetailsMotion";
import PrivacyToggle from "@/components/PrivacyToggle";
import RouteProgress from "@/components/RouteProgress";
import {
  getCategories,
  getCategoryGroups,
  getGroupMembers,
  getRecentCategoryIds,
  getRecurringEntries,
  getWallets,
} from "@/lib/data";
import { getBondAddOptions } from "@/lib/bonds";
import { getCryptoAddOptions } from "@/lib/crypto";
import { getForexAddOptions } from "@/lib/forex";
import { getEtfAddOptions } from "@/lib/etf";
import { getSettings, mappedWalletId } from "@/lib/settings";

// The Add sheet lives in the tab bar, so every page needs its options at hand. Fetching
// them here — behind Suspense — rather than in the layout body keeps the shell synchronous:
// header, nav and the page skeleton stream immediately instead of waiting on six queries.
async function NavWithOptions() {
  const [wallets, categories, groups, members, recentCategoryIds, recurring, settings, etf, bond, crypto, forex] =
    await Promise.all([
      getWallets(),
      getCategories(),
      getCategoryGroups(),
      getGroupMembers(),
      getRecentCategoryIds(),
      getRecurringEntries(),
      getSettings(),
      getEtfAddOptions(),
      getBondAddOptions(),
      getCryptoAddOptions(),
      getForexAddOptions(),
    ]);

  return (
    <BottomNav
      wallets={wallets}
      categories={categories}
      groups={groups}
      members={members}
      recentCategoryIds={recentCategoryIds}
      recurring={recurring}
      stockWalletId={mappedWalletId(settings, wallets, "wallet_stock")}
      etfWalletId={mappedWalletId(settings, wallets, "wallet_etf")}
      etf={etf}
      bondWalletId={mappedWalletId(settings, wallets, "wallet_bond")}
      bond={bond}
      cryptoWalletId={mappedWalletId(settings, wallets, "wallet_crypto")}
      crypto={crypto}
      forex={forex}
    />
  );
}

export default function AppLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col">
      <RouteProgress />
      <DetailsMotion />
      {/*
        Solid white header, no backdrop-filter. A sticky element that also has a backdrop
        filter silently stops sticking in Chromium (ATLAS.md §14.1) — and the design system
        forbids frosted glass anywhere regardless.
      */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-white safe-top">
        <div className="flex items-center justify-between px-4 py-3">
          <Link href="/dashboard" className="flex items-center gap-2.5 no-underline">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-forest-800">
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                {/* The four-point sparkle — the system's only decorative mark. */}
                <path
                  d="M12 2c.6 5.2 4.2 8.8 9.4 9.4v1.2C16.2 13.2 12.6 16.8 12 22h-1.2C10.2 16.8 6.6 13.2 1.4 12.6v-1.2C6.6 10.8 10.2 7.2 10.8 2z"
                  fill="var(--color-lime-500)"
                />
              </svg>
            </span>
            <span className="font-display text-[22px] font-extrabold lowercase tracking-[-0.045em] text-ink-900">
              atlas
            </span>
          </Link>

          {/*
            Global control, not a per-page one: the masking it drives (globals.css
            .privacy-scope) is CSS-driven off a class on <html> and already applies to every
            page that opts in. Hoisting the one control here (atlas-ux-review.md #10) means
            all thirteen masked pages get it, not just the five that used to render it inline.
          */}
          <div className="flex items-center gap-2">
            <PrivacyToggle className="text-forest-800" />
            <Link
              href="/more"
              className="inline-flex h-10 items-center rounded-full border border-[var(--border-default)] px-4 text-[13px] font-semibold text-forest-800 no-underline transition-colors hover:bg-forest-50"
            >
              Account
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 px-4 pt-4 pb-24">{children}</main>

      <Suspense fallback={<BottomNav loading />}>
        <NavWithOptions />
      </Suspense>
    </div>
  );
}
