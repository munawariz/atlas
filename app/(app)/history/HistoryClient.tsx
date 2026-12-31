"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CLEAR_FILTERS_EVENT,
  HISTORY_FILTERS_KEY,
  applyOverride,
  openEdit,
  registerViewCheck,
  settle,
  useOverrides,
} from "@/lib/editStore";
import { formatDateShort, formatNumber, formatRupiah } from "@/lib/format";
import { isAdjustment } from "@/lib/adjustment";
import { TXN_TYPES, type Category, type Transaction, type TxnType, type Wallet } from "@/lib/types";
import { Search, Check } from "@/components/icons";
import BulkBar from "./BulkBar";

/** Sign prefix + colour per type. Money in is positive-500; money out stays near-black. */
const TYPE_STYLE: Record<TxnType, { prefix: string; className: string }> = {
  expense: { prefix: "−", className: "text-negative-600" },
  income: { prefix: "+", className: "text-positive-600" },
  saving: { prefix: "→", className: "text-info-600" },
  investment: { prefix: "→", className: "text-heading" },
  withdrawal: { prefix: "←", className: "text-info-600" },
  transfer: { prefix: "", className: "text-ink-800" },
};

interface HistoryClientProps {
  transactions: Transaction[];
  categories: Category[];
  wallets: Wallet[];
  monthKey: string;
  /** Rows booked by the forex module — they open the conversion editor, not the sheet. */
  forexTxnIds: number[];
  /**
   * Seeded from the URL's `?type=`/`?category=` (atlas-ux-review.md #6) — e.g. the dashboard's
   * per-category drill-down link. When present these win over whatever sessionStorage had
   * saved, so a deep link always lands on the filter it promised instead of a stale one.
   */
  initialType?: string;
  initialCategoryId?: string;
}

interface Filters {
  query: string;
  type: string;
  categoryId: string;
}

const EMPTY_FILTERS: Filters = { query: "", type: "", categoryId: "" };

/** One lowercase haystack per row: note, category, both wallets, amount raw and formatted. */
function searchText(
  txn: Transaction,
  catById: Map<number, Category>,
  walletById: Map<number, Wallet>
): string {
  return [
    txn.description ?? "",
    txn.category_id != null ? catById.get(txn.category_id)?.name ?? "" : "",
    txn.source_wallet_id != null ? walletById.get(txn.source_wallet_id)?.name ?? "" : "",
    txn.dest_wallet_id != null ? walletById.get(txn.dest_wallet_id)?.name ?? "" : "",
    String(txn.amount),
    formatNumber(txn.amount),
    txn.type,
  ]
    .join(" ")
    .toLowerCase();
}

function passes(txn: Transaction, filters: Filters, text: string): boolean {
  const query = filters.query.trim().toLowerCase();
  if (filters.type && txn.type !== filters.type) return false;
  if (filters.categoryId && txn.category_id !== parseInt(filters.categoryId, 10)) return false;
  return !query || text.includes(query);
}

export default function HistoryClient({
  transactions: serverRows,
  categories,
  wallets,
  monthKey,
  forexTxnIds,
  initialType = "",
  initialCategoryId = "",
}: HistoryClientProps) {
  const [filters, setFilters] = useState<Filters>({
    ...EMPTY_FILTERS,
    type: initialType,
    categoryId: initialCategoryId,
  });
  const [hydrated, setHydrated] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());

  // Rows as they will be once any save in flight lands; one moved to another month is gone.
  const overrides = useOverrides();
  useEffect(() => settle(serverRows), [serverRows]);
  const transactions = useMemo(
    () =>
      serverRows
        .map((row) => applyOverride(row, overrides))
        .filter(
          (row): row is Transaction =>
            row !== null && row.occurred_on.slice(0, 7) === monthKey.slice(0, 7)
        ),
    [serverRows, overrides, monthKey]
  );

  const forexIds = useMemo(() => new Set(forexTxnIds), [forexTxnIds]);

  const catById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );
  const walletById = useMemo(
    () => new Map(wallets.map((w) => [w.id, w])),
    [wallets]
  );

  // --- Restore, THEN persist (ATLAS.md §14.8) --------------------------------
  // A URL-provided filter is a deliberate deep link — it wins over a stale sessionStorage
  // filter from a previous visit rather than being silently overwritten by it.
  useEffect(() => {
    if (initialType || initialCategoryId) {
      setHydrated(true);
      return;
    }
    try {
      const raw = sessionStorage.getItem(HISTORY_FILTERS_KEY);
      if (raw) setFilters({ ...EMPTY_FILTERS, ...JSON.parse(raw) });
    } catch {
      // Ignore corrupt state and start clean.
    }
    setHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      sessionStorage.setItem(HISTORY_FILTERS_KEY, JSON.stringify(filters));
    } catch {
      // Non-fatal.
    }
  }, [filters, hydrated]);

  useEffect(() => {
    const clear = () => setFilters(EMPTY_FILTERS);
    window.addEventListener(CLEAR_FILTERS_EVENT, clear);
    return () => window.removeEventListener(CLEAR_FILTERS_EVENT, clear);
  }, []);

  useEffect(
    () =>
      registerViewCheck(
        (txn) =>
          txn.occurred_on.slice(0, 7) === monthKey.slice(0, 7) &&
          passes(txn, filters, searchText(txn, catById, walletById))
      ),
    [filters, monthKey, catById, walletById]
  );

  // Built once, so typing costs a substring check per row.
  const searchIndex = useMemo(
    () => new Map(transactions.map((t) => [t.id, searchText(t, catById, walletById)])),
    [transactions, catById, walletById]
  );

  /**
   * Category options are the categories present THIS month, plus whatever is currently
   * selected — so stepping to a month without that category does not silently drop the filter.
   */
  const categoryOptions = useMemo(() => {
    const ids = new Set<number>();
    for (const txn of transactions) {
      if (txn.category_id != null) ids.add(txn.category_id);
    }
    if (filters.categoryId) ids.add(parseInt(filters.categoryId, 10));
    return [...ids]
      .map((id) => catById.get(id))
      .filter((c): c is Category => Boolean(c))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [transactions, filters.categoryId, catById]);

  const visible = useMemo(() => {
    return transactions
      .filter((txn) => passes(txn, filters, searchIndex.get(txn.id) ?? ""))
      .sort((a, b) =>
        a.occurred_on === b.occurred_on
          ? b.id - a.id
          : a.occurred_on < b.occurred_on
            ? 1
            : -1
      );
  }, [transactions, filters, searchIndex]);

  // Group by day for the date headers.
  const groups = useMemo(() => {
    const byDay = new Map<string, Transaction[]>();
    for (const txn of visible) {
      const list = byDay.get(txn.occurred_on);
      if (list) list.push(txn);
      else byDay.set(txn.occurred_on, [txn]);
    }
    return [...byDay.entries()];
  }, [visible]);

  // Rows hidden by a filter or search drop out of the selection count.
  const selectedRows = visible.filter((t) => selected.has(t.id));
  const [busy, setBusy] = useState(false);

  /** Forex legs and balance matches are only ever edited one at a time. */
  const selectable = (txn: Transaction) => !forexIds.has(txn.id) && !isAdjustment(txn);

  function toggleRow(txn: Transaction) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(txn.id)) next.delete(txn.id);
      else next.add(txn.id);
      return next;
    });
  }

  function toggleDay(rows: Transaction[], on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const row of rows) {
        if (on) next.add(row.id);
        else next.delete(row.id);
      }
      return next;
    });
  }

  function exitSelect() {
    setSelectMode(false);
    setSelected(new Set());
  }

  useEffect(exitSelect, [monthKey]);

  // --- Long press starts selecting ------------------------------------------
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const longPressed = useRef(false);

  function cancelPress() {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  }

  useEffect(() => cancelPress, []);

  function pressHandlers(txn: Transaction) {
    return {
      onPointerDown: (e: React.PointerEvent) => {
        longPressed.current = false;
        cancelPress();
        if (e.button !== 0) return;
        press.current = {
          x: e.clientX,
          y: e.clientY,
          timer: setTimeout(() => {
            longPressed.current = true;
            setSelectMode(true);
            setSelected(new Set([txn.id]));
          }, 500),
        };
      },
      onPointerMove: (e: React.PointerEvent) => {
        const p = press.current;
        if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) cancelPress();
      },
      onPointerUp: cancelPress,
      onPointerCancel: cancelPress,
      onPointerLeave: cancelPress,
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    };
  }

  /** The click that ends a long press must not also open or toggle the row. */
  function tap(action: () => void) {
    if (longPressed.current) longPressed.current = false;
    else action();
  }

  function metaLine(txn: Transaction): string {
    const cat = txn.category_id != null ? catById.get(txn.category_id)?.name : null;
    const from =
      txn.source_wallet_id != null
        ? walletById.get(txn.source_wallet_id)?.name
        : null;
    const to =
      txn.dest_wallet_id != null ? walletById.get(txn.dest_wallet_id)?.name : null;

    if (isAdjustment(txn)) return `Match real balance · ${(to ?? from) ?? "?"}`;
    if (txn.type === "transfer") return `${from ?? "?"} → ${to ?? "?"}`;
    if (txn.type === "withdrawal") return `${cat ?? "?"} → ${to ?? "?"}`;
    if (txn.type === "income") return [cat, to].filter(Boolean).join(" · ");
    if (txn.type === "saving" || txn.type === "investment") {
      return `${from ?? "?"} → ${cat ?? "?"}`;
    }
    return [cat, from].filter(Boolean).join(" · ");
  }

  const filtersActive =
    Boolean(filters.query) || Boolean(filters.type) || Boolean(filters.categoryId);

  return (
    <div className="space-y-4 privacy-scope">
      {/* --- Search + filters ---------------------------------------------- */}
      <div className="space-y-2">
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-ink-300">
            <Search size={18} />
          </span>
          <input
            value={filters.query}
            onChange={(e) => setFilters((f) => ({ ...f, query: e.target.value }))}
            placeholder="Search notes, categories, wallets, amounts"
            aria-label="Search transactions"
            className="field pl-11"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <select
            value={filters.type}
            onChange={(e) => setFilters((f) => ({ ...f, type: e.target.value }))}
            aria-label="Filter by type"
            className="field"
          >
            <option value="">All types</option>
            {TXN_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>

          <select
            value={filters.categoryId}
            onChange={(e) =>
              setFilters((f) => ({ ...f, categoryId: e.target.value }))
            }
            aria-label="Filter by category"
            className="field"
          >
            <option value="">All categories</option>
            {categoryOptions.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between">
          <span className="label">
            {visible.length} {visible.length === 1 ? "entry" : "entries"}
          </span>
          <div className="flex items-center gap-3">
            {filtersActive && (
              <button
                type="button"
                onClick={() => setFilters(EMPTY_FILTERS)}
                className="text-[13px] font-semibold text-heading"
              >
                Clear filters
              </button>
            )}
            <button
              type="button"
              onClick={() => (selectMode ? exitSelect() : setSelectMode(true))}
              disabled={busy}
              className="text-[13px] font-semibold text-heading disabled:opacity-40"
            >
              {selectMode ? "Done" : "Select"}
            </button>
          </div>
        </div>
      </div>

      {selectMode && visible.some((t) => !selectable(t)) && (
        <p className="text-[13px] text-ink-500">
          Forex and balance matches are edited one at a time
        </p>
      )}

      {/* --- Rows ------------------------------------------------------------ */}
      {groups.length === 0 ? (
        <p className="rounded-[var(--radius-card)] bg-surface px-5 py-8 text-center text-[14px] text-ink-500 shadow-[var(--shadow-xs)]">
          {transactions.length === 0
            ? "Nothing recorded this month yet."
            : "No entries match those filters."}
        </p>
      ) : (
        <div className="space-y-4">
          {groups.map(([day, rows]) => (
            <section key={day}>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="label">{formatDateShort(day)}</h2>
                {selectMode &&
                  rows.some(selectable) &&
                  (() => {
                    const pickable = rows.filter(selectable);
                    const all = pickable.every((t) => selected.has(t.id));
                    return (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => toggleDay(pickable, !all)}
                        className="-my-2 py-2 pl-4 text-[13px] font-semibold text-heading"
                      >
                        {all ? "Clear day" : "Select day"}
                      </button>
                    );
                  })()}
              </div>
              <div className="overflow-hidden rounded-[var(--radius-card)] bg-surface shadow-[var(--shadow-xs)]">
                {rows.map((txn, i) => {
                  const adjustment = isAdjustment(txn);
                  // An adjustment shows its direction like income/expense do: it moved a
                  // wallet one way, not between two.
                  const style = adjustment
                    ? txn.dest_wallet_id != null
                      ? { prefix: "+", className: "text-positive-600" }
                      : { prefix: "−", className: "text-negative-600" }
                    : TYPE_STYLE[txn.type];
                  const isSelected = selected.has(txn.id);
                  const canSelect = selectable(txn);

                  const body = (
                    <>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold text-ink-900">
                          {txn.description ||
                            (txn.category_id != null
                              ? catById.get(txn.category_id)?.name
                              : null) ||
                            TXN_TYPES.find((t) => t.value === txn.type)?.label}
                        </span>
                        <span className="block truncate text-[13px] text-ink-500">
                          {metaLine(txn)}
                        </span>
                      </span>
                      <span
                        className={`shrink-0 text-[15px] font-bold tabular-nums ${style.className}`}
                      >
                        {style.prefix}
                        {formatRupiah(txn.amount).replace("-", "")}
                      </span>
                    </>
                  );

                  const rowClass = `flex w-full items-center gap-3 px-4 py-3 text-left ${
                    i > 0 ? "border-t border-[var(--border-subtle)]" : ""
                  }`;

                  if (selectMode) {
                    return (
                      <button
                        key={txn.id}
                        type="button"
                        onClick={() => tap(() => toggleRow(txn))}
                        disabled={!canSelect || busy}
                        aria-pressed={isSelected}
                        className={`${rowClass} select-none ${canSelect ? "" : "opacity-40"}`}
                      >
                        <span
                          aria-hidden="true"
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                            isSelected
                              ? "border-hero bg-hero text-white"
                              : "border-[var(--border-default)]"
                          }`}
                        >
                          {isSelected && <Check size={14} />}
                        </span>
                        {body}
                      </button>
                    );
                  }

                  // Forex-booked rows are one leg of a conversion — they still get the
                  // dedicated conversion editor page. A balance adjustment has no fields to
                  // edit (one wallet, one amount): its page only offers delete.
                  if (forexIds.has(txn.id) || adjustment) {
                    return (
                      <Link
                        key={txn.id}
                        href={`/history/${txn.id}`}
                        className={`${rowClass} no-underline`}
                      >
                        {body}
                      </Link>
                    );
                  }

                  return (
                    <button
                      key={txn.id}
                      type="button"
                      {...pressHandlers(txn)}
                      onClick={() => tap(() => openEdit(txn))}
                      aria-haspopup="dialog"
                      className={`${rowClass} select-none [-webkit-touch-callout:none]`}
                    >
                      {body}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Keeps the month in the URL available to the edit page's redirect. */}
      <input type="hidden" value={monthKey} readOnly />

      {selectMode && (
        <BulkBar
          rows={selectedRows}
          wallets={wallets}
          categories={categories}
          monthKey={monthKey}
          onBusy={setBusy}
          onDone={exitSelect}
        />
      )}
    </div>
  );
}
