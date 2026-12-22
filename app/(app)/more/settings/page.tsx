import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronLeft, Download } from "@/components/icons";
import PendingChevron from "@/components/PendingChevron";
import { logout } from "../actions";
import AppearanceControl from "./AppearanceControl";
import HideOnOpenSwitch from "./HideOnOpenSwitch";

export const metadata = { title: "Settings · Atlas" };

export default function SettingsPage() {
  return (
    <div className="space-y-6">
      <header className="flex items-center gap-1">
        <Link
          href="/more"
          aria-label="Back to more"
          className="-ml-2 inline-flex h-9 w-9 items-center justify-center rounded-full text-heading no-underline"
        >
          <ChevronLeft size={20} />
        </Link>
        <h1 className="font-display text-[24px] font-extrabold tracking-[-0.03em] text-ink-900">
          Settings
        </h1>
      </header>

      <Section title="Appearance">
        <AppearanceControl />
      </Section>

      <Section title="Privacy">
        <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-[var(--shadow-xs)]">
          <HideOnOpenSwitch />
        </div>
      </Section>

      <Section title="Data">
        <Link
          href="/backup"
          className="flex items-center gap-3 rounded-[var(--radius-card)] bg-hero p-4 no-underline"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-lime-500 text-on-lime">
            <Download size={20} />
          </span>
          <span className="flex-1">
            <span className="block text-[15px] font-semibold text-white">Backup snapshot</span>
            <span className="block text-[13px]" style={{ color: "var(--color-forest-200)" }}>
              Download a year as an Excel workbook
            </span>
          </span>
          <PendingChevron size={18} className="shrink-0 text-forest-300" />
        </Link>
      </Section>

      <Section title="Account">
        <form action={logout}>
          <button type="submit" className="btn btn-outline w-full">
            Log out
          </button>
        </form>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="px-1 text-[12px] font-semibold uppercase tracking-[0.08em] text-ink-500">
        {title}
      </h2>
      {children}
    </section>
  );
}
