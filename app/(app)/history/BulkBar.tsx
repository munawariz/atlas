"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CategoryList, PickerSheet, useVisibleViewport } from "@/components/sheetParts";
import { showToast } from "@/lib/editStore";
import { formatDateShort, formatRupiah, monthName, todayISO } from "@/lib/format";
import type { Category, Transaction, Wallet } from "@/lib/types";
import { bulkDeleteTransactions, bulkPatchTransactions, type BulkChange } from "./actions";

/**
 * The bar that covers the tab bar while selecting. Each action opens a small sheet and one tap
 * applies it; date, wallet and category changes can be undone from the toast, delete cannot.
 */

type Action = "date" | "wallet" | "category" | "delete";


function shift(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return todayISO(new Date(y, m - 1, d + days));
}

const plural = (n: number) => `${n} ${n === 1 ? "entry" : "entries"}`;

/** Which wallet column a (non-transfer) row uses. */
const walletSlot = (t: Transaction) =>
  t.type === "income" || t.type === "withdrawal" ? "dest_wallet_id" : "source_wallet_id";

function monthLabel(iso: string): string {
  const name = monthName(Number(iso.slice(5, 7)));
  return iso.slice(0, 4) === todayISO().slice(0, 4) ? name : `${name} ${iso.slice(0, 4)}`;
}

async function undo(previous: BulkChange[]) {
  showToast({ text: "Undoing…" });
  let error: string | undefined;
  try {
    error = (await bulkPatchTransactions(previous)).error;
  } catch {
    error = "offline";
  }
  showToast(
    error ? { text: "Could not undo", undo: () => void undo(previous) } : { text: "Restored" }
  );
}

export default function BulkBar({
  rows,
  wallets,
  categories,
  monthKey,
  onBusy,
  onDone,
}: {
  /** The selected rows that are currently visible. */
  rows: Transaction[];
  wallets: Wallet[];
  categories: Category[];
  monthKey: string;
  onBusy: (busy: boolean) => void;
  onDone: () => void;
}) {
  const [action, setAction] = useState<Action | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState("");
  const running = useRef(false);
  const { keyboard } = useVisibleViewport(action !== null);

  // Covers the tab bar without moving anything (globals.css).
  useEffect(() => {
    document.documentElement.dataset.selecting = "";
    return () => {
      delete document.documentElement.dataset.selecting;
    };
  }, []);

  useEffect(() => {
    if (!action) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setAction(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [action]);

  const count = rows.length;
  const total = rows.reduce((sum, t) => sum + t.amount, 0);
  const types = new Set(rows.map((t) => t.type));
  const type = types.size === 1 ? rows[0].type : null;
  const hasTransfer = types.has("transfer");
  const oneCategoryType = type !== null && type !== "transfer";
  const walletHint = hasTransfer ? "Wallet: not for transfers" : null;
  const categoryHint = count > 0 && !oneCategoryType ? "Category: select one type" : null;

  function open(next: Action) {
    setError(null);
    setPicked("");
    setAction(next);
  }

  async function run(
    write: () => Promise<{ error?: string }>,
    done: () => void,
    verb = "save"
  ) {
    if (running.current) return;
    running.current = true;
    setAction(null);
    setError(null);
    setSaving(true);
    onBusy(true);
    let failed: string | undefined;
    try {
      failed = (await write()).error;
    } catch {
      failed = `Could not ${verb}. Check your connection and try again.`;
    }
    running.current = false;
    setSaving(false);
    onBusy(false);
    if (failed) setError(failed);
    else {
      done();
      onDone();
    }
  }

  /** Apply `next` to every selected row, skipping rows it would not change. */
  function change(next: (t: Transaction) => BulkChange["patch"], target?: string) {
    const changes: BulkChange[] = [];
    const previous: BulkChange[] = [];
    for (const row of rows) {
      const patch = next(row);
      const keys = Object.keys(patch) as (keyof BulkChange["patch"])[];
      if (keys.every((k) => patch[k] === row[k])) continue;
      changes.push({ id: row.id, patch });
      previous.push({
        id: row.id,
        patch: Object.fromEntries(keys.map((k) => [k, row[k]])) as BulkChange["patch"],
      });
    }
    if (changes.length === 0) {
      setAction(null);
      onDone();
      showToast({ text: "Nothing to change" });
      return;
    }

    const n = changes.length;
    const dates = changes.map((c) => c.patch.occurred_on).filter((d): d is string => !!d);
    const left = dates.filter((d) => d.slice(0, 7) !== monthKey.slice(0, 7));
    let text = `${n} moved to ${target}`;
    if (left.length > 0) {
      const who = left.length === n ? `${n}` : `${left.length} of ${n}`;
      text = `${who} moved to ${monthLabel(left[0])}`;
    } else if (dates.length > 0) {
      text = new Set(dates).size === 1 ? `${n} moved to ${formatDateShort(dates[0])}` : `${n} moved a day`;
    }

    void run(
      () => bulkPatchTransactions(changes),
      () =>
        showToast({
          text,
          month: left.length > 0 ? `${left[0].slice(0, 7)}-01` : undefined,
          undo: () => void undo(previous),
        })
    );
  }

  const today = todayISO();
  const walletChoices = wallets.filter((w) => !w.archived);
  const categoryChoices = categories.filter((c) => {
    if (c.archived) return false;
    if (type === "withdrawal") return c.kind === "saving" || c.kind === "investment";
    return c.kind === type;
  });

  const option =
    "flex min-h-11 items-center justify-center rounded-[var(--radius-input)] border border-[var(--border-default)] px-3 text-[14px] font-medium text-ink-800";

  let sheet: { label: string; title: string; body: ReactNode } | null = null;
  if (action === "date") {
    sheet = {
      label: "Move to date",
      title: `Date · ${plural(count)}`,
      body: (
        <div className="grid grid-cols-2 gap-2">
          {[
            ["Previous day", -1],
            ["Next day", 1],
          ].map(([label, days]) => (
            <button
              key={label}
              type="button"
              className={option}
              onClick={() => change((t) => ({ occurred_on: shift(t.occurred_on, Number(days)) }))}
            >
              {label}
            </button>
          ))}
          <button type="button" className={option} onClick={() => change(() => ({ occurred_on: today }))}>
            Today
          </button>
          <button
            type="button"
            className={option}
            onClick={() => change(() => ({ occurred_on: shift(today, -1) }))}
          >
            Yesterday
          </button>
          <label className="col-span-2 mt-2 block min-w-0">
            <span className="label mb-1 block">Pick date</span>
            <input
              type="date"
              value={picked}
              onChange={(e) => setPicked(e.target.value)}
              aria-label="Pick date"
              className="field w-full min-w-0"
            />
          </label>
          {/* A separate tap: phone date wheels report a change on every turn. */}
          {/^[12]\d{3}-\d{2}-\d{2}$/.test(picked) && (
            <button
              type="button"
              className="btn btn-primary col-span-2"
              onClick={() => change(() => ({ occurred_on: picked }))}
            >
              Move to {formatDateShort(picked)}
            </button>
          )}
        </div>
      ),
    };
  } else if (action === "wallet") {
    sheet = {
      label: "Wallets",
      title: `Wallet · ${plural(count)}`,
      body: (
        <div className="grid grid-cols-2 gap-2">
          {walletChoices.map((w) => (
            <button
              key={w.id}
              type="button"
              className={option}
              onClick={() => change((t) => ({ [walletSlot(t)]: w.id }), w.name)}
            >
              <span className="truncate">{w.name}</span>
            </button>
          ))}
        </div>
      ),
    };
  } else if (action === "category") {
    sheet = {
      label: "Categories",
      title: `Category · ${plural(count)}`,
      body: (
        <CategoryList
          categories={categoryChoices}
          selected={null}
          onSelect={(id) =>
            change(() => ({ category_id: id }), categoryChoices.find((c) => c.id === id)?.name)
          }
        />
      ),
    };
  } else if (action === "delete") {
    sheet = {
      label: "Delete entries",
      title: "Delete",
      body: (
        <div className="space-y-3">
          <p className="text-[14px] text-ink-700">
            Delete {plural(count)} (<span className="tabular-nums">{formatRupiah(total)}</span>)? This
            can&apos;t be undone.
          </p>
          <div className="flex gap-2">
            <button type="button" className={`${option} flex-1`} onClick={() => setAction(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="flex min-h-11 flex-1 items-center justify-center rounded-[var(--radius-input)] bg-negative-600 px-3 text-[14px] font-semibold text-white"
              onClick={() =>
                void run(
                  () => bulkDeleteTransactions(rows.map((t) => t.id)),
                  () => showToast({ text: `${count} deleted` }),
                  "delete"
                )
              }
            >
              Delete
            </button>
          </div>
        </div>
      ),
    };
  }

  const barButton =
    "flex h-11 items-center justify-center rounded-full border border-[var(--border-default)] text-[13px] font-semibold text-heading disabled:opacity-35";
  const off = count === 0 || saving;

  return createPortal(
    <div className="privacy-scope">
      <div
        role="toolbar"
        aria-label="Bulk actions"
        className="fixed inset-x-0 bottom-0 z-[35] border-t border-[var(--border-subtle)] bg-surface safe-bottom"
      >
        <div className="mx-auto max-w-md px-3 pb-3 pt-2">
          <p aria-live="polite" className="mb-2 text-[14px] font-semibold text-ink-900">
            {saving ? (
              "Saving…"
            ) : (
              <>
                {count} selected · <span className="tabular-nums">{formatRupiah(total)}</span>
              </>
            )}
          </p>
          {error ? (
            <p role="alert" className="mb-2 text-[13px] text-negative-600">
              {error}
            </p>
          ) : (
            (walletHint || categoryHint) && (
              <p className="mb-2 text-[12px] text-ink-500">
                {[walletHint, categoryHint].filter(Boolean).join(" · ")}
              </p>
            )
          )}
          <div className="grid grid-cols-4 gap-2">
            <button type="button" className={barButton} disabled={off} onClick={() => open("date")}>
              Date
            </button>
            <button type="button" className={barButton} disabled={off || hasTransfer} onClick={() => open("wallet")}>
              Wallet
            </button>
            <button type="button" className={barButton} disabled={off || !oneCategoryType} onClick={() => open("category")}>
              Category
            </button>
            <button
              type="button"
              className={`${barButton} !text-negative-600`}
              disabled={off}
              onClick={() => open("delete")}
            >
              Delete
            </button>
          </div>
        </div>
      </div>

      {sheet && count > 0 && (
        <div className="relative z-50">
          <PickerSheet label={sheet.label} title={sheet.title} keyboard={keyboard} onClose={() => setAction(null)}>
            {sheet.body}
          </PickerSheet>
        </div>
      )}
    </div>,
    document.body
  );
}
