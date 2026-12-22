"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import SubmitButton from "@/components/SubmitButton";
import { formatNumber, formatRupiah, todayISO } from "@/lib/format";
import type { Wallet } from "@/lib/types";
import { payPaylaterMonths, type InstallmentState } from "./actions";
import type { Row } from "./ProviderCard";

const EMPTY: InstallmentState = {};

/** "Check & Pay all": compare with the provider's bill, fix amounts, untick, pay. */
export default function PayAllForm({
  rows,
  monthKey,
  wallets,
  onPaid,
}: {
  /** The unpaid rows only. */
  rows: Row[];
  monthKey: string;
  wallets: Wallet[];
  onPaid: () => void;
}) {
  const [state, formAction] = useActionState(payPaylaterMonths, EMPTY);
  const [ticked, setTicked] = useState(() => new Set(rows.map((r) => r.item.id)));
  const [amounts, setAmounts] = useState<Record<number, number>>(() =>
    Object.fromEntries(rows.map((r) => [r.item.id, r.item.monthly_amount]))
  );
  const [wallet, setWallet] = useState(String(wallets[0]?.id ?? ""));
  const [date, setDate] = useState(todayISO);
  const lastNonce = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!state.ok || !state.nonce || state.nonce === lastNonce.current) return;
    lastNonce.current = state.nonce;
    onPaid();
  }, [state, onPaid]);

  const chosen = rows.filter((r) => ticked.has(r.item.id));
  const total = chosen.reduce((sum, r) => sum + (amounts[r.item.id] ?? 0), 0);
  const incomplete =
    chosen.length === 0 || chosen.some((r) => !(amounts[r.item.id] > 0));

  function toggle(id: number) {
    setTicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="month" value={monthKey} />

      <div className="font-display text-[32px] font-extrabold tracking-[-0.03em] text-ink-900 tabular-nums">
        {formatRupiah(total)}
      </div>

      <ul className="space-y-2">
        {rows.map((r) => {
          const id = r.item.id;
          const on = ticked.has(id);
          return (
            <li key={id} className="flex items-center gap-2">
              <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2">
                <input
                  type="checkbox"
                  name="item_ids"
                  value={id}
                  checked={on}
                  onChange={() => toggle(id)}
                  className="h-5 w-5 shrink-0 accent-[var(--color-series-1)]"
                />
                <span className={`min-w-0 ${on ? "" : "opacity-50"}`}>
                  <span className="block truncate text-[15px] font-semibold text-ink-900">
                    {r.item.item}
                  </span>
                  <span className="block text-[12px] text-ink-500">
                    {r.monthsLeft} of {r.totalMonths} months left
                    {r.monthsLeft === 1 && " · last month"}
                    {r.forPerson && ` · for ${r.forPerson}`}
                  </span>
                </span>
              </label>
              <input
                name={`amount_${id}`}
                value={amounts[id] ? formatNumber(amounts[id]) : ""}
                onChange={(e) =>
                  setAmounts((prev) => ({
                    ...prev,
                    [id]: parseInt(e.target.value.replace(/\D/g, "") || "0", 10),
                  }))
                }
                disabled={!on}
                inputMode="numeric"
                autoComplete="off"
                aria-label={`Amount for ${r.item.item}`}
                className="field w-32 shrink-0 text-right tabular-nums disabled:opacity-50"
              />
            </li>
          );
        })}
      </ul>

      <select
        name="wallet_id"
        value={wallet}
        onChange={(e) => setWallet(e.target.value)}
        aria-label="Pay from wallet"
        className="field"
      >
        <option value="">Choose a wallet</option>
        {wallets.map((w) => (
          <option key={w.id} value={String(w.id)}>
            {w.name}
          </option>
        ))}
      </select>

      <input
        type="date"
        name="occurred_on"
        value={date}
        onChange={(e) => setDate(e.target.value)}
        aria-label="Payment date"
        className="field"
      />

      {state.error && (
        <p
          role="alert"
          className="rounded-[var(--radius-input)] bg-negative-100 px-3 py-2 text-[13px] font-medium text-negative-600"
        >
          {state.error}
        </p>
      )}

      <SubmitButton
        className="btn btn-primary w-full"
        pendingChildren="Paying…"
        disabled={incomplete}
      >
        <span className="tabular-nums">Pay {formatRupiah(total)}</span>
      </SubmitButton>
    </form>
  );
}
