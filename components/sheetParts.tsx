"use client";

import { useEffect, useState, type ReactNode } from "react";
import { TYPE_ACCENT } from "@/components/TxnFields";
import { X } from "@/components/icons";
import { formatDateShort, formatDayLabel, todayISO } from "@/lib/format";
import type { Category, CategoryKind } from "@/lib/types";

// What the Add and Edit sheets share, so the two look and behave the same.

const KIND_ORDER: CategoryKind[] = ["expense", "income", "saving", "investment"];

const KIND_LABEL: Record<CategoryKind, string> = {
  expense: "Expense",
  income: "Income",
  saving: "Saving",
  investment: "Investment",
};

function yesterdayISO(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return todayISO(d);
}

/** "Tue, 22 Dec" */
function chipDate(iso: string): string {
  return `${formatDayLabel(iso).split(",")[0]}, ${formatDateShort(iso)}`;
}

/** Keeps the amount field focused, so tapping a button does not drop the keyboard. */
export const keepKeyboard = (e: React.MouseEvent) => e.preventDefault();

/** Today | Yesterday | Other. */
export function DateChips({ value, onChange }: { value: string; onChange: (iso: string) => void }) {
  const today = todayISO();
  const yesterday = yesterdayISO();
  const otherDay = value !== today && value !== yesterday;
  const chip = (on: boolean) =>
    `flex h-10 items-center justify-center whitespace-nowrap rounded-full border px-3 text-[13px] font-semibold ${
      on ? "border-hero bg-hero text-white" : "border-[var(--border-default)] text-ink-700"
    }`;

  return (
    <div role="group" aria-label="Date" className="flex shrink-0 gap-2 px-5 pb-2">
      {(
        [
          ["Today", today],
          ["Yesterday", yesterday],
        ] as const
      ).map(([label, iso]) => (
        <button
          key={label}
          type="button"
          onMouseDown={keepKeyboard}
          onClick={() => onChange(iso)}
          aria-pressed={value === iso}
          className={chip(value === iso)}
        >
          {value === iso ? `${label} · ${chipDate(iso)}` : label}
        </button>
      ))}
      {/* The real date input sits invisibly over the chip, so a tap opens the picker. */}
      <label className={`relative ${chip(otherDay)}`}>
        {otherDay ? chipDate(value) : "Other"}
        <input
          type="date"
          value={value}
          onChange={(e) => e.target.value && onChange(e.target.value)}
          onClick={(e) => {
            try {
              e.currentTarget.showPicker();
            } catch {
              // Older browsers open it on tap by themselves.
            }
          }}
          aria-label="Other date"
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </label>
    </div>
  );
}

/** Favorite categories: at most two rows; a longer list scrolls sideways. */
export function CategoryChips({
  categories,
  selected,
  onSelect,
}: {
  categories: Category[];
  selected: number | null;
  onSelect: (id: number) => void;
}) {
  return (
    <div className="grid auto-cols-max grid-flow-col grid-rows-2 gap-2 overflow-x-auto pb-1">
      {categories.map((category) => {
        const on = selected === category.id;
        return (
          <button
            key={category.id}
            type="button"
            onMouseDown={keepKeyboard}
            onClick={() => onSelect(category.id)}
            aria-pressed={on}
            className={`flex h-10 items-center justify-center gap-1.5 rounded-full border px-3.5 text-[14px] ${
              on
                ? `font-semibold ${TYPE_ACCENT[category.kind].on}`
                : "border-[var(--border-default)] font-medium text-ink-700"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                on ? "bg-white/70" : TYPE_ACCENT[category.kind].dot
              }`}
            />
            <span className="max-w-[140px] truncate">{category.name}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Every category, grouped by kind, with search. */
export function CategoryList({
  categories,
  selected,
  onSelect,
}: {
  categories: Category[];
  selected: number | null;
  onSelect: (id: number) => void;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const matches = categories.filter((c) => c.name.toLowerCase().includes(q));

  if (categories.length === 0) {
    return (
      <p className="text-[14px] text-ink-500">
        No categories yet. Add one under More → Categories.
      </p>
    );
  }

  return (
    <div>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          // Enter in the search box must not submit the entry behind it.
          if (e.key === "Enter") e.preventDefault();
        }}
        placeholder="Search"
        aria-label="Search categories"
        autoComplete="off"
        className="field mb-2 h-11"
      />
      {matches.length === 0 && (
        <p className="py-4 text-center text-[14px] text-ink-500">No matches.</p>
      )}
      {KIND_ORDER.map((kind) => {
        const rows = matches.filter((c) => c.kind === kind);
        if (rows.length === 0) return null;
        return (
          <section key={kind} className="mb-3">
            <div className="label mb-1">{KIND_LABEL[kind]}</div>
            <div className="grid grid-cols-2 gap-2">
              {rows.map((category) => {
                const on = selected === category.id;
                return (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => onSelect(category.id)}
                    aria-pressed={on}
                    className={`flex h-11 items-center justify-center rounded-[var(--radius-input)] border px-3 text-[14px] ${
                      on
                        ? `font-semibold ${TYPE_ACCENT[category.kind].on}`
                        : "border-[var(--border-default)] font-medium text-ink-700"
                    }`}
                  >
                    <span className="truncate">{category.name}</span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/**
 * A list that slides over a sheet. Render it as a SIBLING of the sheet panel: the panel's
 * entrance transform would otherwise trap a fixed child inside it.
 */
export function PickerSheet({
  label,
  title,
  keyboard,
  onClose,
  children,
}: {
  label: string;
  title: string;
  keyboard: number;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="fixed inset-x-0 top-0 z-10 flex flex-col justify-end"
      style={{ bottom: keyboard }}
      role="dialog"
      aria-modal="true"
      aria-label={label}
    >
      <button
        type="button"
        aria-label="Close list"
        onClick={onClose}
        className="absolute inset-0 h-full w-full cursor-default bg-black/40"
      />
      <div className="relative mx-auto flex max-h-[85%] w-full max-w-md flex-col rounded-t-[var(--radius-card-lg)] bg-surface safe-bottom">
        <div className="flex shrink-0 items-center justify-between gap-2 px-5 pb-2 pt-4">
          <h2 className="text-[16px] font-bold text-ink-900">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close list" className="-m-2 p-2 text-ink-500">
            <X size={20} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">{children}</div>
      </div>
    </div>
  );
}

/**
 * How much of the screen the on-screen keyboard leaves. Mobile browsers draw it over
 * fixed elements, so the sheet has to lift itself by `keyboard` pixels.
 */
export function useVisibleViewport(open: boolean) {
  const [viewport, setViewport] = useState({ height: 0, keyboard: 0 });
  useEffect(() => {
    const vv = window.visualViewport;
    if (!open || !vv) return;
    const update = () =>
      setViewport({
        height: vv.height,
        keyboard: Math.max(0, window.innerHeight - vv.height - vv.offsetTop),
      });
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, [open]);
  return viewport;
}
