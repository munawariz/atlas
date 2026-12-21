"use client";

import { useActionState, useEffect, useState } from "react";
import MoneyInput from "@/components/MoneyInput";
import PillSwitcher from "@/components/PillSwitcher";
import SubmitButton from "@/components/SubmitButton";
import { recordBondTrade, type BondState } from "@/app/(app)/bonds/actions";
import { FREQ_LABEL, type BondSchedule, type CouponFreq } from "@/lib/bondSchedule";
import type { BondAddOptions } from "@/lib/bonds";
import type { Wallet } from "@/lib/types";

type Kind = "buy" | "sell" | "coupon";

const INITIAL: BondState = {};

/**
 * The Bond half of the Add sheet's Trade type: Buy / Sell / Coupon.
 *
 * It posts to the same `recordBondTrade` the Bonds page used, so the ledger rows, units and
 * rules are written exactly as before. A Buy of a bond that has no schedule yet also offers the
 * optional coupon schedule and maturity (stored beside the bond, see lib/bondSchedule.ts).
 */
export default function AddBondForm({
  options,
  wallets,
  occurredOn,
  defaultWalletId,
  onSaved,
}: {
  options: BondAddOptions;
  wallets: Wallet[];
  occurredOn: string;
  defaultWalletId: number | null;
  onSaved: (label: string) => void;
}) {
  const [state, formAction] = useActionState(recordBondTrade, INITIAL);
  const [kind, setKind] = useState<Kind>("buy");
  const [name, setName] = useState("");

  useEffect(() => {
    if (!state.ok) return;
    onSaved(kind === "coupon" ? "Coupon recorded" : kind === "sell" ? "Bond sold" : "Bond bought");
    // Keyed on the nonce so one save fires once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.nonce]);

  const askSchedule = kind === "buy" && name.trim() !== "" && !options.scheduled.includes(name.trim());

  return (
    <form action={formAction} className="space-y-2">
      <input type="hidden" name="side" value={kind} />
      <input type="hidden" name="occurred_on" value={occurredOn} />

      <PillSwitcher<Kind>
        options={[
          { key: "buy", label: "Buy" },
          { key: "sell", label: "Sell" },
          { key: "coupon", label: "Coupon" },
        ]}
        value={kind}
        onChange={setKind}
        ariaLabel="Bond trade"
        grow
      />

      <input
        name="name"
        list="add-bond-names"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Bond series or issue name"
        aria-label="Bond name"
        required
        className="field"
      />
      <datalist id="add-bond-names">
        {options.names.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>

      <div className={kind === "coupon" ? "" : "grid grid-cols-2 gap-2"}>
        <MoneyInput
          name="idr"
          placeholder={
            kind === "buy" ? "Principal paid" : kind === "sell" ? "Amount received" : "Coupon received"
          }
          ariaLabel="Amount"
        />
        {kind !== "coupon" && (
          <input
            name="units"
            inputMode="decimal"
            placeholder="Units"
            aria-label="Units"
            className="field"
          />
        )}
      </div>

      <select
        name="wallet_id"
        defaultValue={defaultWalletId ?? ""}
        aria-label="Wallet"
        className="field"
      >
        <option value="">Choose a wallet</option>
        {wallets.map((w) => (
          <option key={w.id} value={String(w.id)}>
            {w.name}
          </option>
        ))}
      </select>

      {kind === "coupon" && (
        <p className="text-[13px] text-ink-500">
          A coupon is income. It does not change the principal you hold.
        </p>
      )}

      {askSchedule && (
        <div className="space-y-2 rounded-[var(--radius-input)] bg-forest-50 p-3">
          <p className="text-[13px] font-semibold text-ink-900">
            Coupon schedule <span className="font-normal text-ink-500">(optional)</span>
          </p>
          <ScheduleFields />
        </div>
      )}

      {state.error && (
        <p
          role="alert"
          className="rounded-[var(--radius-input)] bg-negative-100 px-4 py-3 text-[14px] font-medium text-negative-600"
        >
          {state.error}
        </p>
      )}

      <SubmitButton pendingChildren="Saving…">
        Record {kind === "buy" ? "buy" : kind === "sell" ? "sell" : "coupon"}
      </SubmitButton>
    </form>
  );
}

/**
 * Coupon frequency, next coupon date, expected amount and maturity. Used by the Add sheet and
 * by the Bonds page's schedule sheet, so a schedule is entered the same way in both.
 */
export function ScheduleFields({ initial }: { initial?: BondSchedule | null }) {
  const [freq, setFreq] = useState<CouponFreq>(initial?.freq ?? "none");
  return (
    <div className="space-y-2">
      <select
        name="coupon_freq"
        value={freq}
        onChange={(e) => setFreq(e.target.value as CouponFreq)}
        aria-label="Coupon schedule"
        className="field"
      >
        {(Object.keys(FREQ_LABEL) as CouponFreq[]).map((f) => (
          <option key={f} value={f}>
            {FREQ_LABEL[f]}
          </option>
        ))}
      </select>
      {freq !== "none" && (
        <>
          <label className="block text-[12px] font-semibold text-ink-500">
            Next coupon date
            <input
              type="date"
              name="next_coupon"
              defaultValue={initial?.next ?? ""}
              aria-label="Next coupon date"
              className="field mt-1"
            />
          </label>
          <MoneyInput
            name="coupon_amount"
            defaultValue={initial?.amount || null}
            placeholder="Expected coupon amount (optional)"
            ariaLabel="Expected coupon amount"
          />
        </>
      )}
      <label className="block text-[12px] font-semibold text-ink-500">
        Maturity date <span className="font-normal">(optional)</span>
        <input
          type="date"
          name="maturity"
          defaultValue={initial?.maturity ?? ""}
          aria-label="Maturity date"
          className="field mt-1"
        />
      </label>
    </div>
  );
}
