"use client";

import {
  useActionState,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import PillSwitcher from "@/components/PillSwitcher";
import AddTradeForm from "@/components/AddTradeForm";
import { AddUsdMoveForm } from "@/components/AddEtfForms";
import type { EtfAddOptions } from "@/lib/etf";
import type { BondAddOptions } from "@/lib/bonds";
import type { CryptoAddOptions } from "@/lib/crypto";
import type { ForexAddOptions } from "@/lib/forex";
import AddForexForm from "@/components/AddForexForm";
import SubmitButton from "@/components/SubmitButton";
import { X } from "@/components/icons";
import {
  TYPE_ACCENT,
  amountFontSize,
  walletLabel,
} from "@/components/TxnFields";
import {
  addTransaction,
  addTransactions,
  type AddState,
  type DraftTransaction,
} from "@/app/(app)/actions";
import { skipRecurring } from "@/app/(app)/more/recurring/actions";
import { formatDateShort, formatNumber, todayISO } from "@/lib/format";
import { dueEntries, type RecurringItem } from "@/lib/recurring";
import type {
  Category,
  CategoryGroup,
  CategoryGroupMember,
  CategoryKind,
  RecurringEntry,
  TxnType,
  Wallet,
} from "@/lib/types";

/**
 * The staged Add flow, as a bottom sheet over whatever page you are on.
 *
 * Right under the date sits a horizontally scrollable TAB row over the category picker:
 * Recent (the categories of the last few entries — the default, because most spending is
 * habitual) · Favorite (starred categories) · one tab per user group · All. Tapping a
 * category derives the transaction type from its kind (expense/income/saving/investment),
 * which decides whether the next step asks for the paying wallet (money out) or the
 * receiving wallet (income). Then the amount.
 *
 * Transfers and withdrawals are deliberately NOT here — they move money rather than record
 * it, and live as their own feature.
 *
 * This sheet IS the add flow — there is no /add page.
 */

const INITIAL: AddState = {};
const EMPTY_ETF: EtfAddOptions = {
  brokers: [],
  tickers: [],
  lastTicker: null,
  lastBrokerId: null,
};

const EMPTY_BOND: BondAddOptions = { names: [], scheduled: [] };
const EMPTY_CRYPTO: CryptoAddOptions = { symbols: [] };
const EMPTY_FOREX: ForexAddOptions = { accounts: [] };

const KIND_ORDER: CategoryKind[] = ["expense", "income", "saving", "investment"];

/**
 * Sticky "repeat last" snapshot — the `ft_last` key this component was always meant to own
 * (atlas-ux-review.md #8). `TxnFields` used to carry a near-identical, entirely dead version
 * of this (nothing ever passed it `persist`); it has been removed there and ported here, where
 * the habitual-entry flow actually lives.
 */
const LAST_KEY = "ft_last";

/** Unsaved drafts survive a closed sheet or a reload: the point is entering them through the day. */
const DRAFTS_KEY = "ft_drafts";

interface LastEntry {
  categoryId: number;
  walletId: number;
  amount: string;
}

interface PickerTab {
  key: string;
  label: string;
  categories: Category[];
  emptyMessage: string;
}

export default function AddSheet({
  wallets,
  categories,
  groups,
  members,
  recentCategoryIds,
  recurring,
  stockWalletId = null,
  etfWalletId = null,
  etf = EMPTY_ETF,
  bondWalletId = null,
  bond = EMPTY_BOND,
  cryptoWalletId = null,
  crypto = EMPTY_CRYPTO,
  forex = EMPTY_FOREX,
  open,
  onClose,
}: {
  wallets: Wallet[];
  categories: Category[];
  groups: CategoryGroup[];
  members: CategoryGroupMember[];
  recentCategoryIds: number[];
  recurring: RecurringEntry[];
  /** The mapped default stock wallet, pre-selected on the Trade form. */
  stockWalletId?: number | null;
  /** The mapped default ETF wallet, pre-selected on the USD top-up / withdraw form. */
  etfWalletId?: number | null;
  /** Brokers, known tickers and the last ETF, so an ETF dividend is one field. */
  etf?: EtfAddOptions;
  bondWalletId?: number | null;
  bond?: BondAddOptions;
  cryptoWalletId?: number | null;
  crypto?: CryptoAddOptions;
  forex?: ForexAddOptions;
  open: boolean;
  onClose: () => void;
}) {
  const [state, formAction] = useActionState(addTransaction, INITIAL);

  // "Transaction" is the category flow below; "Trade" is a stock buy / sell / dividend.
  const [mode, setMode] = useState<"transaction" | "trade" | "usd" | "forex">("transaction");
  const [tabKey, setTabKey] = useState("recent");
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [sourceWalletId, setSourceWalletId] = useState<number | null>(null);
  const [destWalletId, setDestWalletId] = useState<number | null>(null);
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [occurredOn, setOccurredOn] = useState(todayISO());
  const [lastEntry, setLastEntry] = useState<LastEntry | null>(null);

  const [drafts, setDrafts] = useState<DraftTransaction[]>([]);
  const [draftsLoaded, setDraftsLoaded] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [bulkPending, startBulk] = useTransition();

  // Recurring entries waiting to be saved. Edits are keyed by entry AND date, so the next
  // occurrence never inherits an amount or an unticked box from the one before it.
  const [dueEdits, setDueEdits] = useState<
    Record<string, { amount?: string; off?: boolean }>
  >({});
  const due = open ? dueEntries(recurring, categories, wallets, todayISO()) : [];
  const dueKey = (e: RecurringItem) => `${e.id}:${e.next_due}`;
  const dueAmount = (e: RecurringItem) =>
    dueEdits[dueKey(e)]?.amount ?? formatNumber(e.amount);
  const dueChosen = due.filter((e) => !dueEdits[dueKey(e)]?.off);
  const editDue = (e: RecurringItem, patch: { amount?: string; off?: boolean }) =>
    setDueEdits((all) => ({ ...all, [dueKey(e)]: { ...all[dueKey(e)], ...patch } }));

  const [toast, setToast] = useState<string | null>(null);
  const lastNonce = useRef<number | undefined>(undefined);
  const bodyRef = useRef<HTMLDivElement>(null);

  // Swipe-through-tabs: a horizontal swipe anywhere on the sheet steps to the
  // neighbouring tab. Start point is captured here; the decision happens on release.
  // The tab row is excluded — it pans horizontally on its own.
  const tabAreaRef = useRef<HTMLDivElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  // A fresh flow every time the sheet opens — staged reveal only works from a blank slate.
  // The one exception is the repeat-last snapshot, read fresh each open so it reflects
  // whatever was most recently saved.
  useEffect(() => {
    if (!open) return;
    setMode("transaction");
    setTabKey("recent");
    setCategoryId(null);
    setSourceWalletId(null);
    setDestWalletId(null);
    setAmount("");
    setDescription("");
    setOccurredOn(todayISO());
    try {
      const raw = localStorage.getItem(LAST_KEY);
      setLastEntry(raw ? (JSON.parse(raw) as LastEntry) : null);
    } catch {
      setLastEntry(null);
    }
  }, [open]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFTS_KEY);
      if (raw) setDrafts(JSON.parse(raw) as DraftTransaction[]);
    } catch {
      // Corrupt entry: start with no drafts.
    }
    setDraftsLoaded(true);
  }, []);

  useEffect(() => {
    if (!draftsLoaded) return;
    try {
      if (drafts.length) localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
      else localStorage.removeItem(DRAFTS_KEY);
    } catch {
      // Non-fatal: drafts just will not survive a reload.
    }
  }, [drafts, draftsLoaded]);

  // The sheet owns the screen while open: lock the page scroll, close on Escape.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  // Each answered step reveals the next below the fold — keep it in view as the sheet grows.
  useEffect(() => {
    // Nothing answered yet: stay at the top, where due entries and drafts are.
    if (!open || categoryId === null) return;
    const el = bodyRef.current;
    if (!el) return;
    const raf = requestAnimationFrame(() =>
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" })
    );
    return () => cancelAnimationFrame(raf);
  }, [open, categoryId, sourceWalletId, destWalletId]);

  // Success: toast and close. The action revalidates the layout, so the same POST response
  // already carries a fresh render of the page underneath — no router.refresh() needed.
  useEffect(() => {
    if (!state.ok || !state.nonce || state.nonce === lastNonce.current) return;
    lastNonce.current = state.nonce;
    setToast(state.savedLabel ?? "Saved");

    // Snapshot what just saved, for next time's "Repeat last" — category, wallet and amount
    // only; description is deliberately per-entry, never sticky.
    const walletId = walletIsDest ? destWalletId : sourceWalletId;
    if (categoryId != null && walletId != null && amount) {
      try {
        localStorage.setItem(
          LAST_KEY,
          JSON.stringify({ categoryId, walletId, amount })
        );
      } catch {
        // Non-fatal: the flow still works, it just will not offer a repeat next time.
      }
    }

    onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, onClose]);

  // The dismiss timer lives in its own effect, keyed only by the toast. Sharing the
  // success effect would let its cleanup (onClose gets a new identity when the parent
  // re-renders) clear the timer before it ever fires, stranding the toast on screen.
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 1600);
    return () => clearTimeout(timer);
  }, [toast]);

  // --- Step 1's tabs: Recent · Favorite · one per group · All ----------------
  const tabs = useMemo<PickerTab[]>(() => {
    const active = categories.filter((c) => !c.archived);
    const byId = new Map(active.map((c) => [c.id, c]));

    const result: PickerTab[] = [
      {
        key: "recent",
        label: "Recent",
        categories: recentCategoryIds
          .map((id) => byId.get(id))
          .filter((c): c is Category => Boolean(c)),
        emptyMessage: "Nothing yet — your latest entries' categories will show here.",
      },
      {
        key: "favorite",
        label: "Favorite",
        categories: active.filter((c) => c.is_favorite),
        emptyMessage:
          "No favorites yet. Star categories under More → Categories.",
      },
    ];

    for (const group of groups) {
      if (group.archived) continue;
      const children = members
        .filter((m) => m.group_id === group.id)
        .map((m) => byId.get(m.category_id))
        .filter((c): c is Category => Boolean(c));
      if (children.length === 0) continue;
      result.push({
        key: `group-${group.id}`,
        label: group.name,
        categories: children,
        emptyMessage: "This group is empty.",
      });
    }

    // "All" keeps kinds together so a long mixed list still scans.
    const all = [...active].sort(
      (a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind)
    );
    result.push({
      key: "all",
      label: "All",
      categories: all,
      emptyMessage: "No categories yet. Add one under More → Categories.",
    });

    return result;
  }, [categories, groups, members, recentCategoryIds]);

  const activeTab = tabs.find((t) => t.key === tabKey) ?? tabs[0];

  function onSheetTouchStart(e: React.TouchEvent) {
    // The tab row owns its own horizontal pan — a swipe there must not also switch tabs.
    if (tabAreaRef.current?.contains(e.target as Node)) {
      touchStart.current = null;
      return;
    }
    const t = e.touches[0];
    touchStart.current = { x: t.clientX, y: t.clientY };
  }

  function onSheetTouchEnd(e: React.TouchEvent) {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    // A deliberate sideways swipe only: far enough, and clearly more horizontal than
    // the vertical scroll gesture the sheet body already owns.
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const index = tabs.findIndex((tab) => tab.key === activeTab.key);
    const next = index + (dx < 0 ? 1 : -1);
    if (next < 0 || next >= tabs.length) return;
    setTabKey(tabs[next].key);
  }

  // --- Steps -----------------------------------------------------------------
  // The category decides everything: its kind IS the transaction type, which decides
  // whether the wallet step asks where the money came from or where it landed.
  const selected = categoryId
    ? categories.find((c) => c.id === categoryId) ?? null
    : null;
  const type: TxnType | null = selected ? selected.kind : null;
  const walletIsDest = type === "income";

  const showWalletStep = selected !== null;
  const detailsReady =
    selected !== null &&
    (walletIsDest ? destWalletId !== null : sourceWalletId !== null);

  function chooseCategory(id: number) {
    setCategoryId(id);
    // A different category may flip the wallet direction — downstream answers are stale.
    setSourceWalletId(null);
    setDestWalletId(null);
  }

  // --- Repeat last: pre-fill category + wallet + amount from the most recent entry, so a
  // run of near-identical entries (the daily cash lunch) costs one tap instead of three.
  const repeatable = useMemo(() => {
    if (!lastEntry) return null;
    const category = categories.find(
      (c) => c.id === lastEntry.categoryId && !c.archived
    );
    const wallet = wallets.find((w) => w.id === lastEntry.walletId);
    if (!category || !wallet) return null;
    return { category, wallet, amount: lastEntry.amount };
  }, [lastEntry, categories, wallets]);

  function repeatLast() {
    if (!repeatable) return;
    const { category, wallet, amount: amt } = repeatable;
    setCategoryId(category.id);
    if (category.kind === "income") {
      setDestWalletId(wallet.id);
      setSourceWalletId(null);
    } else {
      setSourceWalletId(wallet.id);
      setDestWalletId(null);
    }
    setAmount(amt);
  }

  const amountText = amount || "0";

  function addDraft() {
    if (categoryId == null || !type) return;
    setDrafts((d) => [
      ...d,
      {
        type,
        amount,
        occurred_on: occurredOn,
        description,
        category_id: categoryId,
        source_wallet_id: sourceWalletId,
        dest_wallet_id: destWalletId,
      },
    ]);
    setBulkError(null);
    setCategoryId(null);
    setSourceWalletId(null);
    setDestWalletId(null);
    setAmount("");
    setDescription("");
  }

  function saveDrafts() {
    setBulkError(null);
    startBulk(async () => {
      const res = await addTransactions(
        drafts,
        dueChosen.map((e) => ({ id: e.id, due: e.next_due, amount: dueAmount(e) }))
      );
      if (!res.ok) return setBulkError(res.error ?? "Could not save the drafts.");
      setToast(saveCount === 1 ? "1 transaction saved" : `${saveCount} transactions saved`);
      setDrafts([]);
      onClose();
    });
  }

  function skipDue(entry: RecurringItem) {
    setBulkError(null);
    startBulk(async () => {
      const res = await skipRecurring(entry);
      if (!res.ok) setBulkError(res.error ?? "Could not skip that entry.");
    });
  }

  const saveCount = drafts.length + dueChosen.length;
  const draftsTotal = [
    ...drafts.map((d) => d.amount),
    ...dueChosen.map(dueAmount),
  ].reduce((sum, amt) => sum + (parseInt(amt.replace(/\D/g, ""), 10) || 0), 0);

  const isTrade = mode === "trade";
  const isOwnForm = mode !== "transaction";
  // The Trade and USD forms are their own <form>, so the sheet shell is a plain div then.
  const Shell = (isOwnForm ? "div" : "form") as "form";
  const shellProps = isOwnForm
    ? {}
    : { action: formAction, onTouchStart: onSheetTouchStart, onTouchEnd: onSheetTouchEnd };

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-50"
          role="dialog"
          aria-modal="true"
          aria-label="Add a transaction"
        >
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="absolute inset-0 h-full w-full cursor-default bg-ink-900/40"
          />

          <Shell
            {...shellProps}
            className="absolute inset-x-0 bottom-0 mx-auto flex min-h-[50dvh] max-h-[80dvh] max-w-md flex-col rounded-t-[var(--radius-card-lg)] bg-white safe-bottom"
            style={{
              boxShadow: "var(--shadow-float)",
              animation: "rise 0.34s var(--ease-standard) both",
            }}
          >
            {/* Header + tabs must never shrink — when "All" overfills the sheet, flex would
                otherwise compress these fixed-height rows into the grid below. */}
            <div className="flex shrink-0 items-center gap-2 px-5 pb-2 pt-4">
              <h2 className="min-w-0 flex-1 truncate font-display text-[18px] font-bold text-ink-900">
                {isTrade ? "Record a trade" : mode === "usd" ? "Top up / withdraw USD" : mode === "forex" ? "Convert or spend foreign currency" : "Add a transaction"}
              </h2>
              {/* Date, compact in the top-right corner. Almost always "today". */}
              <input
                type="date"
                value={occurredOn}
                onChange={(e) => setOccurredOn(e.target.value)}
                aria-label="Date"
                className="h-9 w-1/3 shrink-0 rounded-[var(--radius-button)] border-0 bg-cream-100 px-2.5 text-[13px] font-semibold text-ink-900"
              />
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="-m-2 p-2 text-ink-500"
              >
                <X size={20} />
              </button>
            </div>

            {/* --- Transaction / Trade ------------------------------------- */}
            <div className="shrink-0 px-5 pb-2">
              <PillSwitcher<"transaction" | "trade" | "usd" | "forex">
                options={[
                  { key: "transaction", label: "Transaction" },
                  { key: "trade", label: "Trade" },
                  { key: "usd", label: "USD" },
                  { key: "forex", label: "Forex" },
                ]}
                value={mode}
                onChange={setMode}
                ariaLabel="What to add"
                grow
              />
            </div>

            {isTrade ? (
              <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-1">
                <AddTradeForm
                  wallets={wallets}
                  occurredOn={occurredOn}
                  defaultWalletId={stockWalletId}
                  etf={etf}
                  bond={bond}
                  bondWalletId={bondWalletId}
                  crypto={crypto}
                  cryptoWalletId={cryptoWalletId}
                  onSaved={(label) => {
                    setToast(label);
                    onClose();
                  }}
                />
              </div>
            ) : mode === "usd" ? (
              <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-1">
                <AddUsdMoveForm
                  options={etf}
                  wallets={wallets}
                  occurredOn={occurredOn}
                  defaultWalletId={etfWalletId}
                  onSaved={(label) => {
                    setToast(label);
                    onClose();
                  }}
                />
              </div>
            ) : mode === "forex" ? (
              <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-1">
                <AddForexForm
                  options={forex}
                  wallets={wallets}
                  categories={categories.filter((c) => !c.archived && c.kind === "expense")}
                  occurredOn={occurredOn}
                  onSaved={(label) => {
                    setToast(label);
                    onClose();
                  }}
                />
              </div>
            ) : (
              <>
            {/* --- The picker tabs, right below the date ------------------- */}
            <div ref={tabAreaRef} className="shrink-0">
              <PillSwitcher
                options={tabs.map((tab) => ({ key: tab.key, label: tab.label }))}
                value={activeTab.key}
                onChange={setTabKey}
                ariaLabel="Category lists"
                bordered={false}
                scrollable
                scrollClassName="px-5 pb-2"
                sizeClassName="h-[38px] px-4 text-[14px]"
                gapClassName="gap-1"
              />
            </div>

            <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
              {/* --- Drafts: staged entries, committed together in one save ---- */}
              {drafts.length + due.length > 0 && (
                <section className="mb-4 rounded-[var(--radius-card)] bg-cream-100 p-3">
                  <div className="label mb-2">
                    Drafts ({saveCount}) · Rp {formatNumber(draftsTotal)}
                  </div>
                  <ul className="mb-3 space-y-1">
                    {due.map((e) => {
                      const name = e.description || e.category.name;
                      return (
                        <li
                          key={dueKey(e)}
                          className="flex items-center gap-2 text-[13px] text-ink-700"
                        >
                          <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2">
                            <input
                              type="checkbox"
                              checked={!dueEdits[dueKey(e)]?.off}
                              onChange={(ev) => editDue(e, { off: !ev.target.checked })}
                              className="h-5 w-5 shrink-0 accent-forest-800"
                            />
                            <span className="min-w-0">
                              <span className="block truncate font-semibold">{name}</span>
                              <span className="block truncate text-ink-500">
                                {e.wallet.name} · {formatDateShort(e.next_due)}
                              </span>
                            </span>
                          </label>
                          {/* Enter is swallowed: it would submit the form below, a different entry. */}
                          <input
                            value={dueAmount(e)}
                            onChange={(ev) => {
                              const raw = ev.target.value.replace(/\D/g, "");
                              editDue(e, {
                                amount: raw ? formatNumber(parseInt(raw, 10)) : "",
                              });
                            }}
                            onKeyDown={(ev) => {
                              if (ev.key === "Enter") ev.preventDefault();
                            }}
                            inputMode="numeric"
                            autoComplete="off"
                            aria-label={`Amount for ${name}`}
                            className="h-11 w-28 shrink-0 rounded-[var(--radius-input)] border border-[var(--border-default)] bg-white px-2 text-right text-[16px] font-semibold text-ink-900 tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() => skipDue(e)}
                            disabled={bulkPending}
                            aria-label={`Skip ${name} due ${formatDateShort(e.next_due)}`}
                            className="h-11 shrink-0 px-1 font-semibold text-forest-800 disabled:opacity-60"
                          >
                            Skip
                          </button>
                        </li>
                      );
                    })}
                    {drafts.map((d, i) => {
                      const cat = categories.find((c) => c.id === d.category_id);
                      const wid =
                        d.type === "income" ? d.dest_wallet_id : d.source_wallet_id;
                      const wallet = wallets.find((w) => w.id === wid);
                      return (
                        <li
                          key={i}
                          className="flex items-center gap-2 text-[13px] text-ink-700"
                        >
                          <span className="min-w-0 flex-1 truncate">
                            <span className="font-semibold">{cat?.name ?? d.type}</span>
                            {" · "}
                            {wallet?.name} · {d.occurred_on.slice(5)}
                            {d.description && ` · ${d.description}`}
                          </span>
                          <span className="shrink-0 font-semibold tabular-nums">
                            {d.amount}
                          </span>
                          <button
                            type="button"
                            aria-label="Remove draft"
                            onClick={() =>
                              setDrafts((all) => all.filter((_, j) => j !== i))
                            }
                            className="-m-1 p-1 text-ink-500"
                          >
                            <X size={16} />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  {bulkError && (
                    <p
                      role="alert"
                      className="mb-2 text-[13px] font-medium text-negative-600"
                    >
                      {bulkError}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={saveDrafts}
                    disabled={bulkPending || saveCount === 0}
                    className="h-11 w-full rounded-[var(--radius-button)] bg-forest-800 text-[15px] font-semibold text-white disabled:opacity-60"
                  >
                    {bulkPending ? "Saving…" : `Save all ${saveCount}`}
                  </button>
                </section>
              )}

              {/* --- Step 1: pick the category from the active tab. A sideways swipe
                     anywhere on the sheet steps through the tabs. ------------------- */}
              <section className="mb-4">
                {activeTab.key === "recent" && repeatable && (
                  <button
                    type="button"
                    onClick={repeatLast}
                    className="mb-2 flex w-full items-center justify-between gap-2 rounded-[var(--radius-input)] border border-dashed border-forest-800 bg-sage-100 px-3 py-2.5 text-left"
                    style={{ animation: "pop 0.22s var(--ease-standard) both" }}
                  >
                    <span className="min-w-0 flex-1 truncate text-[13px] text-forest-800">
                      <span className="font-semibold">Repeat last</span> · Rp{" "}
                      {repeatable.amount} · {repeatable.category.name} ·{" "}
                      {repeatable.wallet.name}
                    </span>
                  </button>
                )}
                {activeTab.categories.length === 0 ? (
                  <p
                    key={activeTab.key}
                    className="text-[14px] text-ink-500"
                    style={{ animation: "pop 0.22s var(--ease-standard) both" }}
                  >
                    {activeTab.emptyMessage}
                  </p>
                ) : (
                  <div
                    key={activeTab.key}
                    className="grid grid-cols-2 gap-2"
                    style={{ animation: "pop 0.22s var(--ease-standard) both" }}
                  >
                    {activeTab.categories.map((category) => {
                      const active = categoryId === category.id;
                      return (
                        <button
                          key={category.id}
                          type="button"
                          onClick={() => chooseCategory(category.id)}
                          aria-pressed={active}
                          className={`flex h-11 items-center justify-center gap-1.5 rounded-[var(--radius-input)] border px-3 text-[14px] transition-colors ${
                            active
                              ? `font-semibold ${TYPE_ACCENT[category.kind].on}`
                              : "border-[var(--border-default)] bg-white font-medium text-ink-700 hover:border-forest-800 hover:text-forest-800"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                              active ? "bg-white/70" : TYPE_ACCENT[category.kind].dot
                            }`}
                          />
                          <span className="truncate">{category.name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* --- Step 2: the wallet the money left, or landed in ------- */}
              {showWalletStep && (
                <section
                  className="mb-4"
                  style={{ animation: "pop 0.22s var(--ease-standard) both" }}
                >
                  <div className="label mb-2">{walletLabel(type!)}</div>
                  {wallets.length === 0 ? (
                    <p className="text-[14px] text-ink-500">
                      No wallets yet. Add one under More → Wallets.
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      {wallets.map((wallet) => {
                        const active = walletIsDest
                          ? destWalletId === wallet.id
                          : sourceWalletId === wallet.id;
                        return (
                          <button
                            key={wallet.id}
                            type="button"
                            onClick={() =>
                              walletIsDest
                                ? setDestWalletId(wallet.id)
                                : setSourceWalletId(wallet.id)
                            }
                            aria-pressed={active}
                            className={`flex h-11 items-center justify-center rounded-[var(--radius-input)] border px-3 text-[14px] transition-colors ${
                              active
                                ? "border-forest-800 bg-forest-800 font-semibold text-white"
                                : "border-[var(--border-default)] bg-white font-medium text-ink-700 hover:border-forest-800 hover:text-forest-800"
                            }`}
                          >
                            <span className="truncate">{wallet.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {/* --- Step 3: the amount, last ------------------------------ */}
              {detailsReady && (
                <div style={{ animation: "pop 0.22s var(--ease-standard) both" }}>
                  <section className="mb-4 rounded-[var(--radius-card)] bg-cream-100 px-5 py-5 text-center">
                    <div className="label mb-2">Amount</div>
                    <div className="flex h-[48px] items-center justify-center gap-2">
                      <span className="font-display text-[18px] font-bold text-ink-300">
                        Rp
                      </span>
                      <input
                        value={amount}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/\D/g, "");
                          setAmount(raw ? formatNumber(parseInt(raw, 10)) : "");
                        }}
                        inputMode="numeric"
                        autoComplete="off"
                        autoFocus
                        placeholder="0"
                        aria-label="Amount in rupiah"
                        style={{ fontSize: `${amountFontSize(amountText)}px` }}
                        className="w-full max-w-[240px] border-0 bg-transparent p-0 text-center font-display font-extrabold tracking-[-0.03em] text-ink-900 tabular-nums outline-none placeholder:text-ink-200"
                      />
                    </div>
                  </section>

                  <section className="mb-4">
                    <label htmlFor="sheet-description" className="label mb-2 block">
                      {type === "saving" || type === "investment"
                        ? "Note"
                        : "Description"}
                    </label>
                    <input
                      id="sheet-description"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Optional"
                      autoComplete="off"
                      className="field"
                    />
                  </section>

                  {state.error && (
                    <p
                      role="alert"
                      className="mb-4 rounded-[var(--radius-input)] bg-negative-100 px-4 py-3 text-[14px] font-medium text-negative-600"
                    >
                      {state.error}
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={addDraft}
                    disabled={!amount}
                    className="mb-2 h-11 w-full rounded-[var(--radius-button)] border border-forest-800 text-[15px] font-semibold text-forest-800 disabled:opacity-40"
                  >
                    Add to draft
                  </button>
                  <SubmitButton pendingChildren="Saving…">Save now</SubmitButton>
                </div>
              )}

              {/* --- Hidden inputs: the actual form payload ---------------- */}
              <input type="hidden" name="type" value={type ?? ""} />
              <input type="hidden" name="amount" value={amount} />
              <input type="hidden" name="category_id" value={categoryId ?? ""} />
              <input
                type="hidden"
                name="source_wallet_id"
                value={sourceWalletId ?? ""}
              />
              <input
                type="hidden"
                name="dest_wallet_id"
                value={destWalletId ?? ""}
              />
              <input type="hidden" name="description" value={description} />
              <input type="hidden" name="occurred_on" value={occurredOn} />
            </div>
              </>
            )}
          </Shell>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-0 bottom-28 z-40 flex justify-center px-4"
        >
          <span
            className="inline-flex items-center gap-2 rounded-full bg-forest-800 px-5 py-2.5 text-[14px] font-semibold text-white"
            style={{
              animation: "pop 0.22s cubic-bezier(0.2, 0.8, 0.2, 1) both",
              boxShadow: "var(--shadow-float)",
            }}
          >
            {toast}
          </span>
        </div>
      )}
    </>
  );
}
