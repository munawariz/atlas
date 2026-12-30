"use client";

import { useEffect, useState } from "react";
import {
  CategoryChips,
  CategoryList,
  DateChips,
  PickerSheet,
  keepKeyboard,
  useVisibleViewport,
} from "@/components/sheetParts";
import { amountFontSize } from "@/components/TxnFields";
import { ChevronDown, Trash, X } from "@/components/icons";
import { sameRow } from "@/lib/editStore";
import { formatNumber } from "@/lib/format";
import {
  TXN_TYPES,
  TYPE_TO_CATEGORY_KIND,
  type Category,
  type Transaction,
  type TxnType,
  type Wallet,
} from "@/lib/types";

/**
 * Edit an existing row in a sheet laid out like Add. The sheet only collects the values:
 * EditHost saves them in the background after it has closed.
 *
 * Forex and adjustment rows never open it; they have their own pages.
 */

const MAX_HEIGHT = 500;

const usesSource = (t: TxnType) => t === "expense" || t === "saving" || t === "investment" || t === "transfer";
const usesDest = (t: TxnType) => t === "income" || t === "withdrawal" || t === "transfer";

function allows(type: TxnType, category: Category): boolean {
  if (type === "transfer") return false;
  if (type === "withdrawal") return category.kind === "saving" || category.kind === "investment";
  return category.kind === TYPE_TO_CATEGORY_KIND[type];
}

const typeLabel = (t: TxnType) => TXN_TYPES.find((x) => x.value === t)?.label ?? t;

/** The row exactly as a save would write it: columns the type does not use are empty. */
function asSaved(t: Transaction): Transaction {
  return {
    ...t,
    description: t.description?.trim() || null,
    category_id: t.type === "transfer" ? null : t.category_id,
    source_wallet_id: usesSource(t.type) ? t.source_wallet_id : null,
    dest_wallet_id: usesDest(t.type) ? t.dest_wallet_id : null,
  };
}

function complete(t: Transaction): boolean {
  if (t.amount <= 0 || !t.occurred_on) return false;
  if (t.type !== "transfer" && t.category_id == null) return false;
  if (usesSource(t.type) && t.source_wallet_id == null) return false;
  if (usesDest(t.type) && t.dest_wallet_id == null) return false;
  return t.type !== "transfer" || t.source_wallet_id !== t.dest_wallet_id;
}

type Picker = "category" | "source" | "dest" | "type" | null;
type Footer = "actions" | "delete" | "discard";

export default function EditSheet({
  original,
  initial,
  error,
  wallets,
  categories,
  closing,
  onClose,
  onSave,
  onDelete,
}: {
  /** The row as it is now. */
  original: Transaction;
  /** What the fields start with: the row, or the typed values of a save that failed. */
  initial: Transaction;
  error?: string;
  wallets: Wallet[];
  categories: Category[];
  /** Playing the exit animation. */
  closing: boolean;
  onClose: () => void;
  onSave: (next: Transaction) => void;
  /** Gets the typed values, to restore them if the delete fails. */
  onDelete: (typed: Transaction) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [picker, setPicker] = useState<Picker>(null);
  const [pendingType, setPendingType] = useState<TxnType | null>(null);
  const [footer, setFooter] = useState<Footer>("actions");
  const viewport = useVisibleViewport(!closing);

  const { type } = draft;
  const next = asSaved(draft);
  const dirty = !sameRow(next, asSaved(original));
  const canSave = dirty && complete(next);
  const amount = draft.amount ? formatNumber(draft.amount) : "";
  const set = (patch: Partial<Transaction>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setFooter("actions");
  };

  // Categories: the favorites, plus the row's own and the picked one so they are always there.
  const active = categories.filter((c) => !c.archived && allows(type, c));
  const favorites = active.filter((c) => c.is_favorite);
  const pinned = [...new Set([original.category_id, draft.category_id])]
    .map((id) => categories.find((c) => c.id === id))
    .filter((c): c is Category => !!c && allows(type, c) && !favorites.includes(c));
  const chips = [...pinned, ...favorites];
  const listed = [...active, ...pinned.filter((c) => !active.includes(c))];

  const walletChoices = wallets.filter(
    (w) =>
      !w.archived ||
      [original.source_wallet_id, original.dest_wallet_id, draft.source_wallet_id, draft.dest_wallet_id].includes(w.id)
  );
  const walletName = (id: number | null) => wallets.find((w) => w.id === id)?.name;

  /** A new type keeps the wallet, and the category when it is still valid for that type. */
  function switchType(to: TxnType) {
    setDraft((d) => {
      const wallet = usesSource(d.type) ? d.source_wallet_id : d.dest_wallet_id;
      let source = d.source_wallet_id;
      let dest = d.dest_wallet_id;
      if (to === "transfer") {
        if (d.type !== "transfer") [source, dest] = usesSource(d.type) ? [wallet, null] : [null, wallet];
      } else if (usesSource(to)) {
        source = (d.type === "transfer" ? d.source_wallet_id ?? d.dest_wallet_id : wallet) ?? source;
        dest = null;
      } else {
        dest = (d.type === "transfer" ? d.dest_wallet_id ?? d.source_wallet_id : wallet) ?? dest;
        source = null;
      }
      const category = categories.find((c) => c.id === d.category_id);
      return {
        ...d,
        type: to,
        source_wallet_id: source,
        dest_wallet_id: dest,
        category_id: category && allows(to, category) ? d.category_id : null,
      };
    });
    setFooter("actions");
    setPendingType(null);
    setPicker(null);
  }

  function chooseType(to: TxnType) {
    if (to !== type && (to === "transfer" || to === "withdrawal")) setPendingType(to);
    else switchType(to);
  }

  function closePicker() {
    setPicker(null);
    setPendingType(null);
  }

  function requestClose() {
    if (dirty) setFooter("discard");
    else onClose();
  }

  // The sheet owns the screen while open: lock the page scroll.
  useEffect(() => {
    if (closing) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [closing]);

  useEffect(() => {
    if (closing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (picker) closePicker();
      else if (footer !== "actions") setFooter("actions");
      else requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const title = `Edit ${type}`;
  const category = categories.find((c) => c.id === draft.category_id);
  const clearsCategory = !!pendingType && !!category && !allows(pendingType, category);

  const walletButton = (side: "source" | "dest", label: string) => {
    const name = walletName(side === "source" ? draft.source_wallet_id : draft.dest_wallet_id);
    return (
      <button
        type="button"
        onClick={() => setPicker(side)}
        aria-haspopup="dialog"
        className="flex h-10 min-w-0 flex-1 items-center justify-between gap-2 rounded-[var(--radius-input)] border border-[var(--border-default)] px-3 text-[14px] text-ink-700"
      >
        <span className="truncate">
          {label}: <span className="font-semibold text-ink-900">{name ?? "Choose"}</span>
        </span>
        <ChevronDown size={16} className="shrink-0 text-ink-500" />
      </button>
    );
  };

  const pickedWallet = picker === "source" ? draft.source_wallet_id : draft.dest_wallet_id;

  return (
    <div
      className={`fixed inset-0 z-50 ${closing ? "pointer-events-none" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <button
        type="button"
        aria-label="Close"
        onClick={requestClose}
        className="absolute inset-0 h-full w-full cursor-default bg-black/40"
        style={closing ? { animation: "fade-out 0.2s linear both" } : undefined}
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (canSave) onSave(next);
        }}
        className={`absolute inset-x-0 mx-auto flex max-w-md flex-col rounded-t-[var(--radius-card-lg)] bg-surface ${
          viewport.keyboard ? "" : "safe-bottom"
        }`}
        // A fixed height, so nothing typed or picked makes the sheet jump.
        style={{
          bottom: viewport.keyboard,
          height: viewport.height
            ? Math.min(viewport.height - 8, MAX_HEIGHT)
            : `min(92dvh, ${MAX_HEIGHT}px)`,
          boxShadow: "var(--shadow-float)",
          animation: closing
            ? "sink 0.2s var(--ease-standard) both"
            : "rise 0.34s var(--ease-standard) both",
        }}
      >
        <div className="flex shrink-0 items-center gap-2 px-5 pb-2 pt-3">
          <h2 className="min-w-0 truncate font-display text-[18px] font-bold text-ink-900">{title}</h2>
          <button
            type="button"
            onClick={() => setPicker("type")}
            aria-haspopup="dialog"
            aria-label={`Type: ${typeLabel(type)}`}
            className="flex h-9 shrink-0 items-center gap-1 rounded-full border border-[var(--border-default)] px-3 text-[13px] font-semibold text-heading"
          >
            {typeLabel(type)}
            <ChevronDown size={14} />
          </button>
          <span className="flex-1" />
          <button type="button" onClick={requestClose} aria-label="Close" className="-m-2 p-2 text-ink-500">
            <X size={20} />
          </button>
        </div>

        <DateChips value={draft.occurred_on} onChange={(occurred_on) => set({ occurred_on })} />

        <div className="min-h-0 flex-1 overflow-y-auto px-5">
          <label className="flex items-center justify-center gap-2 py-1">
            <span className="font-display text-[20px] font-bold text-ink-300">Rp</span>
            <input
              value={amount}
              onChange={(e) => set({ amount: parseInt(e.target.value.replace(/\D/g, ""), 10) || 0 })}
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              aria-label="Amount in rupiah"
              style={{
                fontSize: `${amountFontSize(amount || "0")}px`,
                width: `${(amount.length || 1) + 0.5}ch`,
              }}
              className="h-14 border-0 bg-transparent p-0 text-center font-display font-extrabold tracking-[-0.03em] text-ink-900 tabular-nums outline-none placeholder:text-ink-200"
            />
          </label>

          {type !== "transfer" && (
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
                  categories={listed}
                  selected={draft.category_id}
                  onSelect={(category_id) => set({ category_id })}
                />
              ) : (
                <CategoryChips
                  categories={chips}
                  selected={draft.category_id}
                  onSelect={(category_id) => set({ category_id })}
                />
              )}
            </section>
          )}

          <div className="flex items-center gap-2 pb-2">
            {usesSource(type) && walletButton("source", "From")}
            {usesDest(type) && walletButton("dest", "To")}
          </div>
          {type === "transfer" &&
            draft.source_wallet_id != null &&
            draft.source_wallet_id === draft.dest_wallet_id && (
              <p className="pb-2 text-[13px] text-negative-600">Pick two different wallets.</p>
            )}

          <input
            value={draft.description ?? ""}
            onChange={(e) => set({ description: e.target.value })}
            placeholder="Note (optional)"
            aria-label="Note"
            autoComplete="off"
            className="field mb-2 h-11"
          />
        </div>

        {/* --- Outside the scroll area, so it stays above the keyboard --- */}
        <div className="shrink-0 border-t border-[var(--border-subtle)] px-5 py-2">
          {error && (
            <p role="alert" className="pb-2 text-[13px] font-medium text-negative-600">
              {error}
            </p>
          )}
          {footer === "actions" ? (
            <div className="flex gap-2">
              <button
                type="button"
                onMouseDown={keepKeyboard}
                onClick={() => setFooter("delete")}
                className="flex h-11 items-center gap-1.5 rounded-[var(--radius-button)] px-3 text-[15px] font-semibold text-negative-600"
              >
                <Trash size={18} />
                Delete
              </button>
              <button
                type="submit"
                onMouseDown={keepKeyboard}
                disabled={!canSave}
                className="h-11 flex-1 rounded-[var(--radius-button)] bg-lime-500 text-[15px] font-semibold text-on-lime disabled:opacity-40"
              >
                Save
              </button>
            </div>
          ) : (
            <div>
              <p className="pb-2 text-[13px] font-medium text-ink-900">
                {footer === "delete"
                  ? "Delete this transaction permanently? This can't be undone."
                  : "Discard changes?"}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setFooter("actions")}
                  className="h-11 flex-1 rounded-[var(--radius-button)] border border-heading text-[15px] font-semibold text-heading"
                >
                  {footer === "delete" ? "Cancel" : "Keep editing"}
                </button>
                <button
                  type="button"
                  onClick={() => (footer === "delete" ? onDelete(draft) : onClose())}
                  className="h-11 flex-1 rounded-[var(--radius-button)] bg-negative-500 text-[15px] font-semibold text-white"
                >
                  {footer === "delete" ? "Delete" : "Discard"}
                </button>
              </div>
            </div>
          )}
        </div>
      </form>

      {picker === "type" && (
        <PickerSheet label="Types" title="Type" keyboard={viewport.keyboard} onClose={closePicker}>
          {TXN_TYPES.map((option) => (
            <div key={option.value}>
              <button
                type="button"
                onClick={() => chooseType(option.value)}
                aria-pressed={type === option.value}
                className={`block w-full rounded-[var(--radius-input)] px-3 py-3 text-left text-[15px] ${
                  type === option.value ? "bg-forest-50 font-semibold text-heading" : "text-ink-700"
                }`}
              >
                {option.label}
              </button>
              {pendingType === option.value && (
                <div
                  ref={(el) => el?.scrollIntoView({ block: "nearest" })}
                  className="mb-1 rounded-[var(--radius-input)] bg-warning-100 p-3"
                >
                  <p className="text-[13px] text-ink-700">
                    Switching to <strong>{option.label}</strong> changes which fields this entry uses
                    {clearsCategory ? " and clears the category you picked" : ""}. Continue?
                  </p>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => switchType(option.value)}
                      className="btn btn-sm bg-warning-500 text-on-lime"
                    >
                      Continue
                    </button>
                    <button type="button" onClick={() => setPendingType(null)} className="btn btn-sm btn-ghost">
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </PickerSheet>
      )}

      {picker === "category" && (
        <PickerSheet label="All categories" title="All categories" keyboard={viewport.keyboard} onClose={closePicker}>
          <CategoryList
            categories={listed}
            selected={draft.category_id}
            onSelect={(category_id) => {
              set({ category_id });
              closePicker();
            }}
          />
        </PickerSheet>
      )}

      {(picker === "source" || picker === "dest") && (
        <PickerSheet
          label="Wallets"
          title={picker === "source" ? "From" : "To"}
          keyboard={viewport.keyboard}
          onClose={closePicker}
        >
          {walletChoices.map((w) => (
            <button
              key={w.id}
              type="button"
              onClick={() => {
                set(picker === "source" ? { source_wallet_id: w.id } : { dest_wallet_id: w.id });
                closePicker();
              }}
              aria-pressed={pickedWallet === w.id}
              className={`block w-full rounded-[var(--radius-input)] px-3 py-3 text-left text-[15px] ${
                pickedWallet === w.id ? "bg-forest-50 font-semibold text-heading" : "text-ink-700"
              }`}
            >
              {w.name}
            </button>
          ))}
        </PickerSheet>
      )}
    </div>
  );
}
