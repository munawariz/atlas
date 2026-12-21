"use client";

import { useRef, useState, useTransition } from "react";
import MoneyInput from "@/components/MoneyInput";
import { Calendar } from "@/components/icons";
import { formatRupiah } from "@/lib/format";
import { confirmBondCoupon, skipBondCoupon } from "@/app/(app)/bonds/actions";

export interface CouponDueItem {
  name: string;
  due: string;
  /** "12 Dec" style date, formatted on the server. */
  dueLabel: string;
  overdue: boolean;
  amount: number;
}

/**
 * "Coupon due this week" on Home. One tap on Confirm books the coupon through the same path
 * as an Add-sheet coupon (the amount is editable first); Skip moves the date on without
 * booking. The server moves the date before it books, so a second tap cannot book twice.
 */
export default function CouponDueCard({ items }: { items: CouponDueItem[] }) {
  return (
    <section className="overflow-hidden rounded-[var(--radius-card)] bg-white shadow-[var(--shadow-xs)]">
      <div className="flex items-center justify-between px-4 pb-1.5 pt-3.5">
        <h2 className="label">Coupon due this week</h2>
      </div>
      <ul>
        {items.map((item) => (
          <CouponRow key={`${item.name}:${item.due}`} item={item} />
        ))}
      </ul>
    </section>
  );
}

function CouponRow({ item }: { item: CouponDueItem }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const amountRef = useRef<HTMLDivElement>(null);

  function amount(): string {
    return editing || item.amount === 0 ? (amountRef.current?.querySelector("input")?.value ?? "") : String(item.amount);
  }

  function run(kind: "confirm" | "skip") {
    setError(null);
    start(async () => {
      const res =
        kind === "confirm"
          ? await confirmBondCoupon(item.name, item.due, amount())
          : await skipBondCoupon(item.name, item.due);
      if (res.error) setError(res.error);
    });
  }

  return (
    <li className="space-y-2 border-t border-[var(--border-subtle)] px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-lime-200 text-forest-800">
          <Calendar size={16} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-semibold text-ink-900">
            Coupon {item.name}
          </span>
          <span className="block text-[12px] text-ink-500">
            {item.overdue ? `Overdue since ${item.dueLabel}` : `Due ${item.dueLabel}`}
          </span>
        </span>
      </div>
      <div className="flex items-center gap-2">
        <div ref={amountRef} className="min-w-0 flex-1">
          {editing || item.amount === 0 ? (
            <MoneyInput
              name="amount"
              defaultValue={item.amount || null}
              placeholder="Coupon amount"
              ariaLabel={`Coupon amount for ${item.name}`}
            />
          ) : (
            <div className="flex items-baseline gap-2">
              <span className="font-display text-[17px] font-bold text-positive-600 tabular-nums">
                +{formatRupiah(item.amount)}
              </span>
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="text-[13px] font-semibold text-forest-800"
              >
                Edit
              </button>
            </div>
          )}
        </div>
        <button
          type="button"
          disabled={pending}
          onClick={() => run("confirm")}
          className="btn btn-primary btn-sm shrink-0"
        >
          {pending ? "Saving…" : "Confirm"}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => run("skip")}
          aria-label={`Skip ${item.name} coupon due ${item.dueLabel}`}
          className="btn btn-ghost btn-sm shrink-0"
        >
          Skip
        </button>
      </div>
      {error && (
        <p role="alert" className="text-[13px] font-medium text-negative-600">
          {error}
        </p>
      )}
    </li>
  );
}
