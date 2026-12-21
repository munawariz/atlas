"use client";

import { useState } from "react";
import Collapse from "@/components/Collapse";
import FormSheet from "@/components/FormSheet";
import SortableList, { DragHandle } from "@/components/SortableList";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Ellipsis,
  Pencil,
  Trash,
  X,
} from "@/components/icons";
import { formatRupiah } from "@/lib/format";
import {
  deleteWallet,
  moveWallet,
  renameWallet,
  reorderWallets,
  toggleWalletArchived,
} from "../actions";
import MatchBalanceForm, { type RecentRow } from "./MatchBalanceForm";

export interface WalletItem {
  id: number;
  name: string;
  balance: number;
  archived: boolean;
  /** Archived only: nothing refers to it, so it may be deleted for good. */
  deletable: boolean;
}

/**
 * The wallet list: drag to reorder, a menu per row, and the Match real balance sheet.
 *
 * Active wallets sit in a sortable list; archived ones in a collapsed group below, with
 * Restore. One FormSheet serves every row so only one match sheet is ever open.
 */
export default function WalletList({
  active,
  archived,
  recent,
  today,
}: {
  active: WalletItem[];
  archived: WalletItem[];
  recent: Record<number, RecentRow[]>;
  today: string;
}) {
  const [matchingId, setMatchingId] = useState<number | null>(null);
  const byId = new Map(active.map((w) => [w.id, w]));
  const matching = matchingId != null ? byId.get(matchingId) : undefined;

  return (
    <>
      {active.length === 0 ? (
        <p className="rounded-[var(--radius-card)] bg-white px-5 py-8 text-center text-[14px] text-ink-500 shadow-[var(--shadow-xs)]">
          No wallets yet. Add your first one above.
        </p>
      ) : (
        <SortableList
          className="space-y-2"
          ids={active.map((w) => w.id)}
          onReorder={reorderWallets}
          renderItem={(id, { handleProps, index }) => {
            const wallet = byId.get(id);
            if (!wallet) return null;
            return (
              <WalletRow
                wallet={wallet}
                dragHandle={active.length > 1 ? <DragHandle {...handleProps} /> : undefined}
                canMoveUp={index > 0}
                canMoveDown={index < active.length - 1}
                onMatch={() => setMatchingId(wallet.id)}
              />
            );
          }}
        />
      )}

      {archived.length > 0 && (
        <details className="group overflow-hidden rounded-[var(--radius-card)] bg-white shadow-[var(--shadow-xs)]">
          <summary className="flex items-center gap-3 px-4 py-3">
            <span className="flex-1 text-[15px] font-semibold text-ink-900">
              Archived ({archived.length})
            </span>
            <span className="chevron shrink-0 text-ink-300">
              <ChevronDown size={18} />
            </span>
          </summary>
          <div className="space-y-2 border-t border-[var(--border-subtle)] p-3">
            {archived.map((wallet) => (
              <WalletRow key={wallet.id} wallet={wallet} />
            ))}
          </div>
        </details>
      )}

      <FormSheet
        title={matching ? `Match real balance · ${matching.name}` : "Match real balance"}
        open={matching != null}
        onClose={() => setMatchingId(null)}
      >
        {(close) =>
          matching && (
            <MatchBalanceForm
              key={matching.id}
              walletId={matching.id}
              atlas={matching.balance}
              recent={recent[matching.id] ?? []}
              today={today}
              onDone={close}
            />
          )
        }
      </FormSheet>
    </>
  );
}

function WalletRow({
  wallet,
  dragHandle,
  canMoveUp = false,
  canMoveDown = false,
  onMatch,
}: {
  wallet: WalletItem;
  dragHandle?: React.ReactNode;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onMatch?: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  return (
    <div
      className={`rounded-[var(--radius-card)] bg-white p-3 shadow-[var(--shadow-xs)] ${
        wallet.archived ? "bg-cream-100 shadow-none" : ""
      }`}
    >
      {editing ? (
        <form
          action={async (formData: FormData) => {
            await renameWallet(wallet.id, formData);
            setEditing(false);
          }}
          className="flex items-center gap-2"
        >
          <input
            name="name"
            defaultValue={wallet.name}
            autoFocus
            aria-label="New name"
            className="field h-11 flex-1"
          />
          <button
            type="submit"
            aria-label="Save name"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-button)] bg-forest-800 text-white"
          >
            <Check size={18} />
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            aria-label="Cancel rename"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-button)] text-ink-500"
          >
            <X size={18} />
          </button>
        </form>
      ) : (
        <div className="flex items-center gap-1">
          {dragHandle}
          <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink-900">
            {wallet.name}
          </span>
          {!wallet.archived && (
            <span
              className={`shrink-0 pl-2 text-[15px] font-semibold tabular-nums ${
                wallet.balance < 0 ? "text-negative-600" : "text-ink-900"
              }`}
            >
              {formatRupiah(wallet.balance)}
            </span>
          )}
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
            aria-label={`More actions for ${wallet.name}`}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-500 transition-colors hover:bg-forest-50"
          >
            <Ellipsis size={18} />
          </button>
        </div>
      )}

      <Collapse open={menuOpen && !editing} className="pt-2">
        <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-[var(--radius-input)] bg-cream-100">
          {!wallet.archived && onMatch && (
            <MenuButton
              onClick={() => {
                setMenuOpen(false);
                onMatch();
              }}
            >
              Match real balance
            </MenuButton>
          )}
          <MenuButton
            onClick={() => {
              setMenuOpen(false);
              setEditing(true);
            }}
          >
            <Pencil size={18} />
            Rename
          </MenuButton>
          {canMoveUp && (
            <MenuForm action={moveWallet.bind(null, wallet.id, -1)}>
              <ChevronUp size={18} />
              Move up
            </MenuForm>
          )}
          {canMoveDown && (
            <MenuForm action={moveWallet.bind(null, wallet.id, 1)}>
              <ChevronDown size={18} />
              Move down
            </MenuForm>
          )}
          <MenuForm action={toggleWalletArchived.bind(null, wallet.id, !wallet.archived)}>
            {wallet.archived ? "Restore" : "Archive"}
          </MenuForm>
          {wallet.archived && wallet.deletable && (
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setConfirmingDelete(true);
              }}
              className="flex h-11 w-full items-center gap-2 px-3 text-left text-[14px] font-semibold text-negative-600"
            >
              <Trash size={18} />
              Delete
            </button>
          )}
          {wallet.archived && !wallet.deletable && (
            <p className="px-3 py-2 text-[12px] text-ink-500">
              It has history, so it can only be archived.
            </p>
          )}
        </div>
      </Collapse>

      {confirmingDelete && (
        <div className="mt-3 rounded-[var(--radius-input)] bg-negative-100 p-3">
          <p className="text-[13px] text-negative-600">
            Delete <strong>{wallet.name}</strong> permanently? Nothing is recorded in it, so
            nothing else changes. This can&rsquo;t be undone.
          </p>
          <div className="mt-2 flex gap-2">
            <form
              action={async () => {
                const result = await deleteWallet(wallet.id);
                setDeleteError(result?.error ?? null);
              }}
            >
              <button type="submit" className="btn btn-sm bg-negative-500 text-white">
                Delete
              </button>
            </form>
            <button
              type="button"
              onClick={() => {
                setConfirmingDelete(false);
                setDeleteError(null);
              }}
              className="btn btn-sm btn-ghost"
            >
              Cancel
            </button>
          </div>
          {deleteError && (
            <p role="alert" className="mt-2 text-[13px] font-medium text-negative-600">
              {deleteError}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

const MENU_ITEM =
  "flex h-11 w-full items-center gap-2 px-3 text-left text-[14px] font-semibold text-ink-700";

function MenuButton({
  onClick,
  children,
}: {
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button type="button" onClick={onClick} className={MENU_ITEM}>
      {children}
    </button>
  );
}

function MenuForm({
  action,
  children,
}: {
  action: () => void | Promise<void>;
  children: React.ReactNode;
}) {
  return (
    <form action={action}>
      <button type="submit" className={MENU_ITEM}>
        {children}
      </button>
    </form>
  );
}
