import { useSyncExternalStore } from "react";
import type { Transaction } from "./types";

// Client-side only. Connects the rows that open the edit sheet (History, Charts, Cards) to the
// one sheet in the app layout, and holds what a row looks like while its save is in flight.

export interface Override {
  /** Versions of the row the server may still be sending before it catches up. */
  stale: Transaction[];
  /** What to show instead; null once deleted. */
  after: Transaction | null;
}

export function sameRow(a: Transaction, b: Transaction): boolean {
  return (
    a.type === b.type &&
    a.amount === b.amount &&
    a.occurred_on === b.occurred_on &&
    (a.description ?? "") === (b.description ?? "") &&
    a.category_id === b.category_id &&
    a.source_wallet_id === b.source_wallet_id &&
    a.dest_wallet_id === b.dest_wallet_id
  );
}

const NONE: ReadonlyMap<number, Override> = new Map();
let overrides = NONE;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const getOverride = (id: number) => overrides.get(id);

export function setOverride(id: number, override: Override | undefined) {
  const next = new Map(overrides);
  if (override) next.set(id, override);
  else next.delete(id);
  overrides = next;
  listeners.forEach((l) => l());
}

export function useOverrides() {
  return useSyncExternalStore(subscribe, () => overrides, () => NONE);
}

/** The row to show for a server row: null when it was just deleted. */
export function applyOverride(
  row: Transaction,
  map: ReadonlyMap<number, Override>
): Transaction | null {
  const o = map.get(row.id);
  return o && o.stale.some((s) => sameRow(s, row)) ? o.after : row;
}

/** Forget overrides the server data has moved past. */
export function settle(rows: Transaction[]) {
  for (const row of rows) {
    const o = overrides.get(row.id);
    if (o && !o.stale.some((s) => sameRow(s, row))) setOverride(row.id, undefined);
  }
}

// --- Opening the sheet -------------------------------------------------------

let host: ((txn: Transaction) => void) | null = null;
let waiting: Transaction | null = null;

export function openEdit(txn: Transaction) {
  if (host) host(txn);
  else waiting = txn;
}

export function registerEditHost(open: (txn: Transaction) => void) {
  host = open;
  if (waiting) open(waiting);
  waiting = null;
  return () => {
    host = null;
  };
}

// --- The toast ---------------------------------------------------------------

export interface Toast {
  text: string;
  /** YYYY-MM-01 a row moved to, for "View". */
  month?: string;
  undo?: () => void;
}

let toastHost: ((toast: Toast) => void) | null = null;

/** Shown by the layout's one toast, so it survives the page that asked for it. */
export function showToast(toast: Toast) {
  toastHost?.(toast);
}

export function registerToastHost(show: (toast: Toast) => void) {
  toastHost = show;
  return () => {
    toastHost = null;
  };
}

// --- What the page underneath is showing -------------------------------------

type ViewCheck = (txn: Transaction) => boolean;
let viewCheck: ViewCheck | null = null;

/** History says which rows its month and filters show, so the toast can report a row leaving. */
export function registerViewCheck(check: ViewCheck) {
  viewCheck = check;
  return () => {
    if (viewCheck === check) viewCheck = null;
  };
}

export function leavesView(before: Transaction, after: Transaction): boolean {
  return viewCheck !== null && viewCheck(before) && !viewCheck(after);
}

export const HISTORY_FILTERS_KEY = "ft_history_filters";
export const CLEAR_FILTERS_EVENT = "ft:clear-history-filters";
