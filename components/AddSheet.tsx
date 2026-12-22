"use client";

import {
  Fragment,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import AddTradeForm from "@/components/AddTradeForm";
import { AddUsdMoveForm } from "@/components/AddEtfForms";
import type { EtfAddOptions } from "@/lib/etf";
import type { BondAddOptions } from "@/lib/bonds";
import type { CryptoAddOptions } from "@/lib/crypto";
import type { ForexAddOptions } from "@/lib/forex";
import AddForexForm from "@/components/AddForexForm";
import { ChevronDown, X } from "@/components/icons";
import {
  TYPE_ACCENT,
  amountFontSize,
} from "@/components/TxnFields";
import {
  addTransaction,
  addTransactions,
  type AddState,
  type DraftTransaction,
} from "@/app/(app)/actions";
import { skipRecurring } from "@/app/(app)/more/recurring/actions";
import { formatDateShort, formatDayLabel, formatNumber, todayISO } from "@/lib/format";
import { dueEntries, type RecurringItem } from "@/lib/recurring";
import type {
  Category,
  CategoryKind,
  RecurringEntry,
  Wallet,
} from "@/lib/types";

/**
 * The Add flow, as a bottom sheet over whatever page you are on.
 *
 * One screen, built to be used with the keyboard open: date chips (Today / Yesterday /
 * Other), the amount, the favorite categories ("All…" opens the full list), one wallet
 * button that remembers the last one used, then Save or Save + next. A category's kind is
 * the transaction type, so there is no type switch. Trade, USD and Forex are text links to
 * their own forms.
 *
 * Transfers and withdrawals are deliberately NOT here — they move money rather than record
 * it, and live as their own feature.
 *
 * This sheet IS the add flow — there is no /add page.
 */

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

const KIND_LABEL: Record<CategoryKind, string> = {
  expense: "Expense",
  income: "Income",
  saving: "Saving",
  investment: "Investment",
};

/** The wallet last used per direction, on this device: money out ("From") and in ("To"). */
const WALLET_KEY = "ft_add_wallet";
/** The old repeat-last snapshot: only read, to seed the wallet the first time. */
const LAST_KEY = "ft_last";

/** Unsaved drafts survive a closed sheet or a reload. */
const DRAFTS_KEY = "ft_drafts";

interface Wallets {
  out: number | null;
  in: number | null;
}

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function yesterdayISO(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return todayISO(d);
}

/** "Tue, 22 Dec" */
function chipDate(iso: string): string {
  return `${formatDayLabel(iso).split(",")[0]}, ${formatDateShort(iso)}`;
}

const parseAmount = (text: string) => parseInt(text.replace(/\D/g, ""), 10) || 0;

/** Keeps the amount field focused, so tapping a button does not drop the keyboard. */
const keepKeyboard = (e: React.MouseEvent) => e.preventDefault();

export default function AddSheet({
  wallets,
  categories,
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
  reviewDue = false,
  onClose,
}: {
  wallets: Wallet[];
  categories: Category[];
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
  /** Opened from "review due": show the due list instead of starting at the amount. */
  reviewDue?: boolean;
  onClose: () => void;
}) {
  // "transaction" is the entry screen; the others are their own forms.
  const [mode, setMode] = useState<"transaction" | "trade" | "usd" | "forex">("transaction");
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [walletPick, setWalletPick] = useState<Wallets>({ out: null, in: null });
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  const [occurredOn, setOccurredOn] = useState(todayISO());
  const [picker, setPicker] = useState<"category" | "wallet" | null>(null);
  const [added, setAdded] = useState({ count: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const [saving, startSave] = useTransition();
  const [draftsOpen, setDraftsOpen] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const viewport = useVisibleViewport(open);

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

  // A fresh flow every time the sheet opens; only the wallet is remembered.
  useEffect(() => {
    if (!open) return;
    setMode("transaction");
    setCategoryId(null);
    setAmount("");
    setDescription("");
    setNoteOpen(false);
    setOccurredOn(todayISO());
    setPicker(null);
    setAdded({ count: 0, total: 0 });
    setError(null);
    setDraftsOpen(reviewDue);
    const seed = readJson<{ walletId?: number }>(LAST_KEY)?.walletId ?? null;
    setWalletPick(readJson<Wallets>(WALLET_KEY) ?? { out: seed, in: seed });
  }, [open, reviewDue]);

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
      if (e.key !== "Escape") return;
      if (picker) setPicker(null);
      else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose, picker]);

  // The dismiss timer lives in its own effect, keyed only by the toast. Sharing the
  // success effect would let its cleanup (onClose gets a new identity when the parent
  // re-renders) clear the timer before it ever fires, stranding the toast on screen.
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 1600);
    return () => clearTimeout(timer);
  }, [toast]);

  // --- The entry ---------------------------------------------------------------
  // The category decides everything: its kind IS the transaction type, which decides
  // whether the wallet is where the money came from or where it landed.
  const active = categories.filter((c) => !c.archived);
  const selected = active.find((c) => c.id === categoryId) ?? null;
  const type: CategoryKind = selected?.kind ?? "expense";
  const side = type === "income" ? "in" : "out";
  const wallet = wallets.find((w) => w.id === walletPick[side]) ?? wallets[0] ?? null;

  const favorites = active.filter((c) => c.is_favorite);
  // A category picked from the full list joins the chips, first, so the choice stays visible.
  const chips =
    selected && !selected.is_favorite ? [selected, ...favorites] : favorites;

  const ready = Boolean(selected && wallet && parseAmount(amount) > 0) && !saving;

  function chooseCategory(id: number) {
    setCategoryId(id);
    setError(null);
    setPicker(null);
    amountRef.current?.focus();
  }

  function save(next: boolean) {
    if (!ready || !selected || !wallet) return;
    setError(null);
    const fd = new FormData();
    fd.set("type", type);
    fd.set("amount", amount);
    fd.set("occurred_on", occurredOn);
    fd.set("description", description);
    fd.set("category_id", String(selected.id));
    fd.set(side === "in" ? "dest_wallet_id" : "source_wallet_id", String(wallet.id));

    startSave(async () => {
      let result: AddState;
      try {
        result = await addTransaction({}, fd);
      } catch {
        return setError("Could not reach Atlas. Check History before trying again.");
      }
      if (!result.ok) return setError(result.error ?? "Could not save that.");

      const remembered = { ...walletPick, [side]: wallet.id };
      setWalletPick(remembered);
      try {
        localStorage.setItem(WALLET_KEY, JSON.stringify(remembered));
      } catch {
        // Non-fatal: the next entry starts on the first wallet.
      }

      if (!next) {
        setToast(result.savedLabel ?? "Saved");
        return onClose();
      }
      // Date and wallet stay for the next one.
      setAdded((a) => ({ count: a.count + 1, total: a.total + parseAmount(amount) }));
      setCategoryId(null);
      setAmount("");
      setDescription("");
      setNoteOpen(false);
      amountRef.current?.focus();
    });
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
  ].reduce((sum, amt) => sum + parseAmount(amt), 0);

  const isOwnForm = mode !== "transaction";
  // The Trade, USD and Forex forms are their own <form>, so the sheet shell is a plain div then.
  const Shell = (isOwnForm ? "div" : "form") as "form";
  const shellProps = isOwnForm
    ? {}
    : {
        onSubmit: (e: React.FormEvent) => {
          e.preventDefault();
          save(false);
        },
      };

  const today = todayISO();
  const yesterday = yesterdayISO();
  const otherDay = occurredOn !== today && occurredOn !== yesterday;
  const chip = (on: boolean) =>
    `flex h-10 items-center justify-center whitespace-nowrap rounded-full border px-3 text-[13px] font-semibold ${
      on ? "border-hero bg-hero text-white" : "border-[var(--border-default)] text-ink-700"
    }`;

  const title =
    mode === "trade"
      ? "Record a trade"
      : mode === "usd"
        ? "Top up / withdraw USD"
        : mode === "forex"
          ? "Convert or spend foreign currency"
          : `Add ${type}`;

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-50"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="absolute inset-0 h-full w-full cursor-default bg-black/40"
          />

          <Shell
            {...shellProps}
            className={`absolute inset-x-0 mx-auto flex max-w-md flex-col rounded-t-[var(--radius-card-lg)] bg-surface ${
              viewport.keyboard ? "" : "safe-bottom"
            }`}
            style={{
              bottom: viewport.keyboard,
              maxHeight: viewport.height ? viewport.height - 8 : "92dvh",
              boxShadow: "var(--shadow-float)",
              animation: "rise 0.34s var(--ease-standard) both",
            }}
          >
            <div className="flex shrink-0 items-center gap-2 px-5 pb-2 pt-3">
              <h2 className="min-w-0 flex-1 truncate font-display text-[18px] font-bold text-ink-900">
                {title}
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="-m-2 p-2 text-ink-500"
              >
                <X size={20} />
              </button>
            </div>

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
                  onClick={() => setOccurredOn(iso)}
                  aria-pressed={occurredOn === iso}
                  className={chip(occurredOn === iso)}
                >
                  {occurredOn === iso ? `${label} · ${chipDate(iso)}` : label}
                </button>
              ))}
              {/* The real date input sits invisibly over the chip, so a tap opens the picker. */}
              <label className={`relative ${chip(otherDay)}`}>
                {otherDay ? chipDate(occurredOn) : "Other"}
                <input
                  type="date"
                  value={occurredOn}
                  onChange={(e) => e.target.value && setOccurredOn(e.target.value)}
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

            {mode !== "transaction" ? (
              <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-1">
                <button
                  type="button"
                  onClick={() => setMode("transaction")}
                  className="mb-2 h-9 text-[13px] font-semibold text-heading"
                >
                  ‹ Back to expense
                </button>
                {mode === "trade" ? (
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
                ) : mode === "usd" ? (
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
                ) : (
                  <AddForexForm
                    options={forex}
                    wallets={wallets}
                    categories={active.filter((c) => c.kind === "expense")}
                    occurredOn={occurredOn}
                    onSaved={(label) => {
                      setToast(label);
                      onClose();
                    }}
                  />
                )}
              </div>
            ) : (
              <>
                <div className="min-h-0 flex-1 overflow-y-auto px-5">
                  {/* --- Due recurring entries and older drafts, saved together --- */}
                  {drafts.length + due.length > 0 && (
                    <section className="mb-2 rounded-[var(--radius-card)] bg-cream-100 px-3">
                      <button
                        type="button"
                        onClick={() => setDraftsOpen((v) => !v)}
                        aria-expanded={draftsOpen}
                        className="label privacy-scope flex h-11 w-full items-center justify-between gap-2"
                      >
                        <span>
                          Drafts ({saveCount}) ·{" "}
                          <span className="tabular-nums normal-case">Rp {formatNumber(draftsTotal)}</span>
                        </span>
                        <span>{draftsOpen ? "Hide" : "Review"}</span>
                      </button>
                      {draftsOpen && (
                        <div className="pb-3">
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
                                      className="h-5 w-5 shrink-0 accent-[var(--color-series-1)]"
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
                                    className="h-11 w-28 shrink-0 rounded-[var(--radius-input)] border border-[var(--border-default)] bg-surface px-2 text-right text-[16px] font-semibold text-ink-900 tabular-nums"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => skipDue(e)}
                                    disabled={bulkPending}
                                    aria-label={`Skip ${name} due ${formatDateShort(e.next_due)}`}
                                    className="h-11 shrink-0 px-1 font-semibold text-heading disabled:opacity-60"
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
                            className="h-11 w-full rounded-[var(--radius-button)] bg-hero text-[15px] font-semibold text-white disabled:opacity-60"
                          >
                            {bulkPending ? "Saving…" : `Save all ${saveCount}`}
                          </button>
                        </div>
                      )}
                    </section>
                  )}

                  <label className="flex items-center justify-center gap-2 py-1">
                    <span className="font-display text-[18px] font-bold text-ink-300">Rp</span>
                    <input
                      ref={amountRef}
                      value={amount}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/\D/g, "");
                        setAmount(raw ? formatNumber(parseInt(raw, 10)) : "");
                      }}
                      inputMode="numeric"
                      autoComplete="off"
                      autoFocus={!reviewDue}
                      placeholder="0"
                      aria-label="Amount in rupiah"
                      // As wide as the number, so "Rp" sits beside it; the whole row is its label.
                      style={{
                        fontSize: `${amountFontSize(amount || "0")}px`,
                        width: `${(amount.length || 1) + 0.5}ch`,
                      }}
                      className="h-14 border-0 bg-transparent p-0 text-center font-display font-extrabold tracking-[-0.03em] text-ink-900 tabular-nums outline-none placeholder:text-ink-200"
                    />
                  </label>

                  {added.count > 0 && (
                    <p role="status" className="privacy-scope pb-1 text-center text-[13px] text-ink-500">
                      {added.count} added ·{" "}
                      <span className="tabular-nums">Rp {formatNumber(added.total)}</span>
                    </p>
                  )}

                  <section aria-label="Category" className="mb-2">
                    <div className="flex items-center justify-between">
                      <span className="label">Category</span>
                      {favorites.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setPicker("category")}
                          aria-haspopup="dialog"
                          className="h-9 px-1 text-[13px] font-semibold text-heading"
                        >
                          All…
                        </button>
                      )}
                    </div>
                    {favorites.length === 0 ? (
                      <CategoryList
                        categories={active}
                        selected={categoryId}
                        onSelect={chooseCategory}
                      />
                    ) : (
                      // At most two rows; a longer list scrolls sideways.
                      <div className="grid auto-cols-max grid-flow-col grid-rows-2 gap-2 overflow-x-auto pb-1">
                        {chips.map((category) => {
                          const on = categoryId === category.id;
                          return (
                            <button
                              key={category.id}
                              type="button"
                              onMouseDown={keepKeyboard}
                              onClick={() => chooseCategory(category.id)}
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
                    )}
                  </section>

                  <div className="flex items-center gap-2 pb-2">
                    {wallet ? (
                      <button
                        type="button"
                        onClick={() => setPicker("wallet")}
                        aria-haspopup="dialog"
                        className="flex h-10 min-w-0 flex-1 items-center justify-between gap-2 rounded-[var(--radius-input)] border border-[var(--border-default)] px-3 text-[14px] text-ink-700"
                      >
                        <span className="truncate">
                          {side === "in" ? "To" : "From"}:{" "}
                          <span className="font-semibold text-ink-900">{wallet.name}</span>
                        </span>
                        <ChevronDown size={16} className="shrink-0 text-ink-500" />
                      </button>
                    ) : (
                      <p className="flex-1 text-[14px] text-ink-500">
                        No wallets yet. Add one under More → Wallets.
                      </p>
                    )}
                    {!noteOpen && (
                      <button
                        type="button"
                        onClick={() => setNoteOpen(true)}
                        className="h-10 shrink-0 px-2 text-[14px] font-semibold text-heading"
                      >
                        + note
                      </button>
                    )}
                  </div>

                  {noteOpen && (
                    <input
                      autoFocus
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Note"
                      aria-label="Note"
                      autoComplete="off"
                      className="field mb-2 h-11"
                    />
                  )}

                  <div className="flex justify-center gap-1 pb-2 text-[12px] text-ink-500">
                    {(
                      [
                        ["trade", "Trade"],
                        ["usd", "USD"],
                        ["forex", "Forex"],
                      ] as const
                    ).map(([key, label], i) => (
                      <Fragment key={key}>
                        {i > 0 && <span className="self-center">·</span>}
                        <button type="button" onClick={() => setMode(key)} className="h-9 px-2 underline">
                          {label}
                        </button>
                      </Fragment>
                    ))}
                  </div>
                </div>

                {/* --- Outside the scroll area, so they stay above the keyboard --- */}
                <div className="shrink-0 border-t border-[var(--border-subtle)] px-5 py-2">
                  {error && (
                    <p role="alert" className="mb-2 text-[13px] font-medium text-negative-600">
                      {error}
                    </p>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      onMouseDown={keepKeyboard}
                      disabled={!ready}
                      className="h-11 flex-1 rounded-[var(--radius-button)] border border-heading text-[15px] font-semibold text-heading disabled:opacity-40"
                    >
                      {saving ? "Saving…" : "Save"}
                    </button>
                    <button
                      type="button"
                      onMouseDown={keepKeyboard}
                      onClick={() => save(true)}
                      disabled={!ready}
                      className="h-11 flex-1 rounded-[var(--radius-button)] bg-lime-500 text-[15px] font-semibold text-on-lime disabled:opacity-40"
                    >
                      Save + next
                    </button>
                  </div>
                </div>
              </>
            )}
          </Shell>

          {picker && (
            <div
              className="fixed inset-x-0 top-0 z-10 flex flex-col justify-end"
              style={{ bottom: viewport.keyboard }}
              role="dialog"
              aria-modal="true"
              aria-label={picker === "category" ? "All categories" : "Wallets"}
            >
              <button
                type="button"
                aria-label="Close list"
                onClick={() => setPicker(null)}
                className="absolute inset-0 h-full w-full cursor-default bg-black/40"
              />
              <div className="relative mx-auto flex max-h-[85%] w-full max-w-md flex-col rounded-t-[var(--radius-card-lg)] bg-surface safe-bottom">
                <div className="flex shrink-0 items-center justify-between gap-2 px-5 pb-2 pt-4">
                  <h2 className="text-[16px] font-bold text-ink-900">
                    {picker === "category" ? "All categories" : side === "in" ? "To" : "From"}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setPicker(null)}
                    aria-label="Close list"
                    className="-m-2 p-2 text-ink-500"
                  >
                    <X size={20} />
                  </button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
                  {picker === "category" ? (
                    <CategoryList
                      categories={active}
                      selected={categoryId}
                      onSelect={chooseCategory}
                    />
                  ) : (
                    wallets.map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => {
                          setWalletPick((p) => ({ ...p, [side]: w.id }));
                          setPicker(null);
                          amountRef.current?.focus();
                        }}
                        aria-pressed={wallet?.id === w.id}
                        className={`block w-full rounded-[var(--radius-input)] px-3 py-3 text-left text-[15px] ${
                          wallet?.id === w.id ? "bg-forest-50 font-semibold text-heading" : "text-ink-700"
                        }`}
                      >
                        {w.name}
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-0 bottom-28 z-40 flex justify-center px-4"
        >
          <span
            className="inline-flex items-center gap-2 rounded-full bg-hero px-5 py-2.5 text-[14px] font-semibold text-white"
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

/** Every category, grouped by kind, with search. */
function CategoryList({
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
 * How much of the screen the on-screen keyboard leaves. Mobile browsers draw it over
 * fixed elements, so the sheet has to lift itself by `keyboard` pixels.
 */
function useVisibleViewport(open: boolean) {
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
