"use client";

import Link from "next/link";
import { useEffect } from "react";
import { isAdjustment } from "@/lib/adjustment";
import { applyOverride, openEdit, settle, useOverrides } from "@/lib/editStore";
import { formatDateShort, formatRupiah } from "@/lib/format";
import type { Category, Transaction, Wallet } from "@/lib/types";

/** A card's latest rows. Tapping one edits it here; forex and adjustments keep their page. */
export default function CardActivity({
  rows,
  cardWalletId,
  categories,
  wallets,
  forexTxnIds,
}: {
  rows: Transaction[];
  cardWalletId: number;
  categories: Category[];
  wallets: Wallet[];
  forexTxnIds: number[];
}) {
  const overrides = useOverrides();
  useEffect(() => settle(rows), [rows]);
  const shown = rows
    .map((row) => applyOverride(row, overrides))
    .filter((row): row is Transaction => row !== null);

  return (
    <div className="border-t border-[var(--border-subtle)]">
      {shown.map((txn, i) => {
        const paysDown = txn.dest_wallet_id === cardWalletId;
        const category = categories.find((c) => c.id === txn.category_id)?.name;
        const from =
          txn.type === "transfer" && paysDown
            ? wallets.find((w) => w.id === txn.source_wallet_id)?.name
            : null;
        const rowClass = `flex w-full items-center gap-2 px-4 py-2.5 text-left no-underline ${
          i > 0 ? "border-t border-[var(--border-subtle)]" : ""
        }`;
        const body = (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-medium text-ink-900">
                {txn.description || category || (paysDown ? "Payment" : "Charge")}
              </span>
              <span className="block text-[12px] text-ink-500">
                {formatDateShort(txn.occurred_on)}
                {category && txn.description ? ` · ${category}` : ""}
                {from ? ` · from ${from}` : ""}
              </span>
            </span>
            <span
              className={`shrink-0 text-[14px] font-semibold tabular-nums ${paysDown ? "text-positive-600" : "text-ink-900"}`}
            >
              {paysDown ? "−" : ""}
              {formatRupiah(txn.amount)}
            </span>
          </>
        );
        return forexTxnIds.includes(txn.id) || isAdjustment(txn) ? (
          <Link key={txn.id} href={`/history/${txn.id}`} className={rowClass}>
            {body}
          </Link>
        ) : (
          <button key={txn.id} type="button" onClick={() => openEdit(txn)} aria-haspopup="dialog" className={rowClass}>
            {body}
          </button>
        );
      })}
    </div>
  );
}
