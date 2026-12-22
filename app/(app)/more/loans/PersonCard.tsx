"use client";

import { useState } from "react";
import FormSheet from "@/components/FormSheet";
import { formatRupiah } from "@/lib/format";
import { slotCollected, type LoanMeta } from "@/lib/loans";
import type { Loan, LoanCollection, LoanPayment, Wallet } from "@/lib/types";
import GotPaidForm from "./GotPaidForm";
import LoanDetail from "./LoanDetail";

export interface LoanRow {
  loan: Loan;
  /** Scheduled months, oldest first. */
  schedule: LoanPayment[];
  collections: LoanCollection[];
  meta: LoanMeta | null;
  plan: boolean;
  left: number;
  finished: boolean;
  status: string;
}

export default function PersonCard({
  name,
  left,
  rows,
  wallets,
}: {
  name: string;
  left: number;
  rows: LoanRow[];
  wallets: Wallet[];
}) {
  const [payingId, setPayingId] = useState<number | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const paying = rows.find((r) => r.loan.id === payingId);
  const open = rows.find((r) => r.loan.id === openId);

  /** The month "Got paid" applies to: the oldest one still short. */
  const due = paying?.schedule.find(
    (p) => slotCollected(paying.loan.installment, p) < paying.loan.installment
  );

  return (
    <section className="rounded-[var(--radius-card)] bg-surface p-4 shadow-[var(--shadow-xs)]">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="label min-w-0 truncate">{name}</h2>
        <span className="shrink-0 text-[13px] font-bold text-ink-500 tabular-nums">
          {formatRupiah(left)}
        </span>
      </div>

      <ul className="mt-2">
        {rows.map((r) => (
          <li
            key={r.loan.id}
            className="flex items-center gap-3 border-t border-[var(--border-subtle)]"
          >
            <button
              type="button"
              onClick={() => setOpenId(r.loan.id)}
              aria-haspopup="dialog"
              className="min-h-11 min-w-0 flex-1 py-2 text-left"
            >
              <span className="block font-display text-[20px] font-extrabold tracking-[-0.03em] text-ink-900 tabular-nums">
                {formatRupiah(r.left)}
              </span>
              <span className="block text-[13px] text-ink-500">{r.status}</span>
              {(r.loan.note || r.loan.lender) && (
                <span className="block truncate text-[13px] text-ink-300">
                  {[r.loan.note, r.loan.lender && `via ${r.loan.lender}`]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              )}
            </button>
            {!r.finished && (
              <button
                type="button"
                onClick={() => setPayingId(r.loan.id)}
                aria-haspopup="dialog"
                className="btn btn-outline btn-sm shrink-0"
              >
                Got paid
              </button>
            )}
          </li>
        ))}
      </ul>

      <FormSheet
        title={`Got paid by ${name}`}
        open={paying != null && due != null}
        onClose={() => setPayingId(null)}
      >
        {(close) =>
          paying &&
          due && (
            <GotPaidForm
              key={due.id}
              loan={paying.loan}
              slot={due}
              plan={paying.plan}
              wallets={wallets}
              onSaved={close}
            />
          )
        }
      </FormSheet>

      <FormSheet title={name} open={open != null} onClose={() => setOpenId(null)}>
        {(close) =>
          open && <LoanDetail key={open.loan.id} row={open} wallets={wallets} onDone={close} />
        }
      </FormSheet>
    </section>
  );
}
