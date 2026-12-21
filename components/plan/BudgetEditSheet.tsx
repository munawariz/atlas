"use client";

import { useState, useTransition } from "react";
import PillSwitcher from "@/components/PillSwitcher";
import { adjustAmount, type Adjust } from "@/lib/planMath";
import { BUDGET_PERIODS, type BudgetPeriod, type SaveScope } from "@/lib/types";
import { formatNumber, formatRupiah } from "@/lib/format";
import {
  clearBudgetOverride,
  saveBudget,
} from "@/app/(app)/more/budgets/actions";
import { setCategoryPeriod } from "@/app/(app)/more/actions";
import type { EffectiveLine } from "./PlanProvider";

/** The sheet offers two scopes. "All months" is the existing `forward` rule: this month on. */
type SheetScope = "month" | "forward";

const SCOPE_HINT: Record<SheetScope, string> = {
  month: "A one-off for this month. Later months keep the recurring rule.",
  forward:
    "This month and every month after it. Earlier months keep the numbers they had.",
};

const AMOUNT_LABEL: Record<BudgetPeriod, string> = {
  daily: "Per day",
  weekly: "Per week",
  monthly: "Per month",
  yearly: "Whole-year limit",
};

const CHIPS: { label: string; adjust: Adjust }[] = [
  { label: "-100rb", adjust: { kind: "add", by: -100_000 } },
  { label: "-10%", adjust: { kind: "scale", by: 0.9 } },
  { label: "-25%", adjust: { kind: "scale", by: 0.75 } },
  { label: "+100rb", adjust: { kind: "add", by: 100_000 } },
];

const digits = (v: string) => parseInt(v.replace(/\D/g, "") || "0", 10);

export default function BudgetEditSheet({
  line,
  monthKey,
  monthLabel,
  previousLabel,
  defaultScope,
  hasNext,
  onSaved,
  onDone,
}: {
  line: EffectiveLine;
  monthKey: string;
  monthLabel: string;
  previousLabel: string;
  defaultScope: SaveScope;
  hasNext: boolean;
  onSaved: (edit: {
    amount: number;
    period: BudgetPeriod;
    source: "month" | "rule" | "none";
  }) => void;
  onDone: (goNext: boolean) => void;
}) {
  const [raw, setRaw] = useState(line.amount > 0 ? formatNumber(line.amount) : "");
  const [period, setPeriod] = useState<BudgetPeriod>(line.period);
  const [scope, setScope] = useState<SheetScope>(
    defaultScope === "month" ? "month" : "forward"
  );
  const [pending, start] = useTransition();
  const amount = digits(raw);

  function save(goNext: boolean) {
    start(async () => {
      if (period !== line.period) {
        const pf = new FormData();
        pf.set("period", period);
        await setCategoryPeriod(line.id, pf);
      }
      const fd = new FormData();
      fd.set("category_id", String(line.id));
      fd.set("month", monthKey);
      fd.set("scope", scope);
      fd.set("amount", String(amount));
      await saveBudget(fd);
      onSaved({ amount, period, source: scope === "month" ? "month" : "rule" });
      onDone(goNext);
    });
  }

  function clearOverride() {
    start(async () => {
      const fd = new FormData();
      fd.set("category_id", String(line.id));
      fd.set("month", monthKey);
      await clearBudgetOverride(fd);
      onDone(false);
    });
  }

  return (
    <div className="space-y-4">
      <p className="text-[13px] text-ink-500">
        {monthLabel}
        {line.lastMonth > 0 && (
          <>
            {" · "}
            {previousLabel}: <span className="tabular-nums">{formatRupiah(line.lastMonth)}</span>
          </>
        )}
      </p>

      <div>
        <label htmlFor="plan-amount" className="label mb-1 block">
          {AMOUNT_LABEL[period]}
        </label>
        <div className="flex items-baseline gap-2 border-b-2 border-forest-800 pb-1">
          <span className="font-display text-[20px] font-bold text-ink-500">Rp</span>
          <input
            id="plan-amount"
            value={raw}
            onChange={(e) => {
              const n = digits(e.target.value);
              setRaw(n > 0 ? formatNumber(n) : "");
            }}
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            placeholder="0"
            aria-label={AMOUNT_LABEL[period]}
            className="w-full min-w-0 bg-transparent text-right font-display text-[40px] font-extrabold leading-tight tracking-[-0.03em] text-ink-900 tabular-nums outline-none placeholder:text-ink-300"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Quick adjust">
        {CHIPS.map((chip) => (
          <button
            key={chip.label}
            type="button"
            onClick={() => {
              const next = adjustAmount(amount, chip.adjust);
              setRaw(next > 0 ? formatNumber(next) : "");
            }}
            className="chip"
          >
            {chip.label}
          </button>
        ))}
      </div>

      <div>
        <span className="label mb-1 block">Applies to</span>
        <PillSwitcher<SheetScope>
          options={[
            { key: "month", label: "This month only" },
            { key: "forward", label: "All months" },
          ]}
          value={scope}
          onChange={setScope}
          ariaLabel="Applies to"
          grow
        />
        <p className="mt-1.5 text-[13px] text-ink-500">{SCOPE_HINT[scope]}</p>
      </div>

      <label className="flex items-center justify-between gap-2">
        <span className="label">Period</span>
        <select
          value={period}
          onChange={(e) => setPeriod(e.target.value as BudgetPeriod)}
          aria-label="Budget period"
          className="field h-10 w-auto py-0 text-[14px]"
        >
          {BUDGET_PERIODS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </label>

      <div className="flex gap-2 pt-1">
        <button
          type="button"
          disabled={pending}
          onClick={() => save(false)}
          className="btn btn-primary flex-1"
        >
          {pending ? "Saving…" : "Save"}
        </button>
        {hasNext && (
          <button
            type="button"
            disabled={pending}
            onClick={() => save(true)}
            className="btn btn-outline flex-1"
          >
            Save and next
          </button>
        )}
      </div>

      {line.source === "month" && (
        <button
          type="button"
          disabled={pending}
          onClick={clearOverride}
          className="btn btn-sm btn-ghost w-full"
        >
          Remove this month&rsquo;s override
        </button>
      )}
    </div>
  );
}
