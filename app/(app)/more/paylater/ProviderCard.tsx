"use client";

import { useState } from "react";
import FormSheet from "@/components/FormSheet";
import { Check } from "@/components/icons";
import { formatRupiah } from "@/lib/format";
import type { PaylaterItem, PaylaterProvider, Wallet } from "@/lib/types";
import ItemDetail from "./ItemDetail";
import PayAllForm from "./PayAllForm";

export interface Row {
  item: PaylaterItem;
  /** Paid month -> what it booked, or null for "paid, no expense recorded". */
  payments: Record<string, number | null>;
  monthsLeft: number;
  totalMonths: number;
  /** Set when this installment was bought for someone who is paying it back. */
  forPerson?: string;
}

export default function ProviderCard({
  name,
  rows,
  monthKey,
  wallets,
  providers,
}: {
  name: string;
  rows: Row[];
  monthKey: string;
  wallets: Wallet[];
  providers: PaylaterProvider[];
}) {
  const [paying, setPaying] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);

  const unpaid = rows.filter((r) => !(monthKey in r.payments));
  const due = unpaid.reduce((sum, r) => sum + r.item.monthly_amount, 0);
  const open = rows.find((r) => r.item.id === openId);

  return (
    <section className="rounded-[var(--radius-card)] bg-white p-4 shadow-[var(--shadow-xs)]">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="label min-w-0 truncate">{name}</h2>
        <span className="shrink-0 font-display text-[22px] font-extrabold tracking-[-0.03em] text-ink-900 tabular-nums">
          {formatRupiah(due)}
        </span>
      </div>

      <ul className="mt-2">
        {rows.map((r) => {
          const paid = monthKey in r.payments;
          const amount = r.payments[monthKey] ?? r.item.monthly_amount;
          return (
            <li key={r.item.id} className="border-t border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setOpenId(r.item.id)}
                aria-haspopup="dialog"
                className="flex min-h-11 w-full items-center gap-3 py-2 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold text-ink-900">
                    {r.item.item}
                  </span>
                  <span className="block text-[13px] text-ink-500">
                    {r.monthsLeft} of {r.totalMonths} months left
                    {r.forPerson && ` · for ${r.forPerson}`}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span
                    className={`block text-[15px] font-bold tabular-nums ${
                      paid ? "text-ink-300" : "text-ink-900"
                    }`}
                  >
                    {formatRupiah(amount)}
                  </span>
                  {paid && (
                    <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-forest-800">
                      <Check size={12} />
                      Paid
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {unpaid.length > 0 && (
        <button
          type="button"
          onClick={() => setPaying(true)}
          className="btn btn-primary btn-sm mt-2 w-full"
        >
          Check &amp; Pay all
        </button>
      )}

      {/* The sheets sit outside the card's flow but inside .privacy-scope, so masking holds. */}
      <FormSheet title={name} open={paying} onClose={() => setPaying(false)}>
        {(close) => (
          <PayAllForm
            key={monthKey}
            rows={unpaid}
            monthKey={monthKey}
            wallets={wallets}
            onPaid={close}
          />
        )}
      </FormSheet>

      <FormSheet
        title={open?.item.item ?? ""}
        open={open != null}
        onClose={() => setOpenId(null)}
      >
        {open && (
          <ItemDetail
            key={open.item.id}
            row={open}
            monthKey={monthKey}
            wallets={wallets}
            providers={providers}
          />
        )}
      </FormSheet>
    </section>
  );
}
