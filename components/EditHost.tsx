"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import EditSheet from "@/components/EditSheet";
import { deleteTransactionSheet, updateTransactionSheet } from "@/app/(app)/history/actions";
import {
  CLEAR_FILTERS_EVENT,
  HISTORY_FILTERS_KEY,
  getOverride,
  leavesView,
  registerEditHost,
  registerToastHost,
  setOverride,
  type Override,
  type Toast,
} from "@/lib/editStore";
import { monthName, todayISO } from "@/lib/format";
import type { Category, Transaction, Wallet } from "@/lib/types";

/**
 * The one edit sheet, kept in the app layout so a save outlives the sheet and the page it was
 * opened from: the sheet closes at once, the row changes, and a failure brings both back.
 */

interface Session {
  key: number;
  original: Transaction;
  initial: Transaction;
  error?: string;
  closing?: boolean;
}

const EXIT_MS = 200;

function toForm(t: Transaction): FormData {
  const data = new FormData();
  for (const key of [
    "type",
    "amount",
    "occurred_on",
    "description",
    "category_id",
    "source_wallet_id",
    "dest_wallet_id",
  ] as const) {
    data.set(key, String(t[key] ?? ""));
  }
  return data;
}

function movedText(iso: string): string {
  const year = iso.slice(0, 4);
  const name = monthName(Number(iso.slice(5, 7)));
  return `Moved to ${name}${year === todayISO().slice(0, 4) ? "" : ` ${year}`}`;
}

export default function EditHost({
  wallets,
  categories,
}: {
  /** All of them, archived included: an old row may still use one. */
  wallets: Wallet[];
  categories: Category[];
}) {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  /** Saves that failed, waiting for the sheet to be free. */
  const [failed, setFailed] = useState<Session[]>([]);
  const [toast, setToast] = useState<Toast | null>(null);
  const [inFlight, setInFlight] = useState(0);
  const nextKey = useRef(0);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(
    () =>
      registerEditHost((txn) =>
        setSession({ key: ++nextKey.current, original: txn, initial: txn })
      ),
    []
  );

  useEffect(() => () => clearTimeout(toastTimer.current), []);

  useEffect(() => {
    if (session || failed.length === 0) return;
    setSession(failed[0]);
    setFailed((list) => list.slice(1));
  }, [session, failed]);

  const close = useCallback(() => {
    setSession((s) => s && { ...s, closing: true });
    setTimeout(() => setSession((s) => (s?.closing ? null : s)), EXIT_MS);
  }, []);

  const showToast = useCallback((next: Toast) => {
    setToast(next);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(
      () => setToast(null),
      next.undo ? 6000 : next.month ? 5000 : 1600
    );
  }, []);

  useEffect(() => registerToastHost(showToast), [showToast]);

  /** `after` is null for a delete. */
  async function write(original: Transaction, typed: Transaction, after: Transaction | null) {
    const id = original.id;
    const previous = getOverride(id);
    const mine: Override = { stale: [...(previous?.stale ?? []), original], after };
    const moved = after && leavesView(original, after) ? after.occurred_on : null;
    close();
    setOverride(id, mine);
    setInFlight((n) => n + 1);

    let error: string | undefined;
    try {
      const result = after
        ? await updateTransactionSheet(id, {}, toForm(after))
        : await deleteTransactionSheet(id, {}, new FormData());
      error = result.error;
    } catch {
      error = `Could not ${after ? "save" : "delete"}. Check your connection and try again.`;
    }
    setInFlight((n) => n - 1);

    if (error) {
      if (getOverride(id) === mine) setOverride(id, previous);
      setFailed((list) => [...list, { key: ++nextKey.current, original, initial: typed, error }]);
    } else if (moved) {
      showToast({ text: movedText(moved), month: `${moved.slice(0, 7)}-01` });
    } else {
      showToast({ text: after ? "Saved" : "Deleted" });
    }
  }

  function view(month: string) {
    setToast(null);
    try {
      sessionStorage.removeItem(HISTORY_FILTERS_KEY);
    } catch {
      // Non-fatal.
    }
    window.dispatchEvent(new Event(CLEAR_FILTERS_EVENT));
    router.push(`/history?m=${month}`);
  }

  return (
    <>
      {session && (
        <EditSheet
          key={session.key}
          original={session.original}
          initial={session.initial}
          error={session.error}
          closing={!!session.closing}
          wallets={wallets}
          categories={categories}
          onClose={close}
          onSave={(next) => write(session.original, next, next)}
          onDelete={(typed) => write(session.original, typed, null)}
        />
      )}

      {(toast || inFlight > 0) && (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-0 bottom-28 z-40 flex justify-center px-4"
        >
          <span
            className="inline-flex items-center gap-3 rounded-full bg-hero px-5 py-2.5 text-[14px] font-semibold text-white"
            style={{
              animation: "pop 0.22s cubic-bezier(0.2, 0.8, 0.2, 1) both",
              boxShadow: "var(--shadow-float)",
            }}
          >
            {toast?.text ?? "Saving…"}
            {toast?.month && (
              <button
                type="button"
                onClick={() => view(toast.month as string)}
                className="pointer-events-auto -my-2.5 py-2.5 font-bold text-lime-500 underline"
              >
                View
              </button>
            )}
            {toast?.undo && (
              <button
                type="button"
                onClick={() => {
                  const undo = toast.undo;
                  setToast(null);
                  undo?.();
                }}
                className="pointer-events-auto -my-2.5 py-2.5 font-bold text-lime-500 underline"
              >
                Undo
              </button>
            )}
          </span>
        </div>
      )}
    </>
  );
}
