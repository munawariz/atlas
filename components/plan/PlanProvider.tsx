"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import FormSheet from "@/components/FormSheet";
import { monthlyOf, planTotals, type PlanTotals } from "@/lib/planMath";
import type { AutoItem, PlanLine } from "@/lib/planData";
import type { BudgetPeriod, SaveScope } from "@/lib/types";
import BudgetEditSheet from "./BudgetEditSheet";

export interface EffectiveLine extends PlanLine {
  /** Monthly equivalent of the (possibly just-edited) amount. */
  monthly: number;
}

interface Edit {
  amount: number;
  period: BudgetPeriod;
  source: PlanLine["source"];
}

interface PlanContextValue {
  monthKey: string;
  monthLabel: string;
  previousLabel: string;
  autoItems: AutoItem[];
  totals: PlanTotals;
  /** The line as it looks right now, including an edit the server has not echoed back yet. */
  line: (id: number) => EffectiveLine | undefined;
  open: (id: number) => void;
}

const PlanContext = createContext<PlanContextValue | null>(null);

export function usePlan(): PlanContextValue {
  const ctx = useContext(PlanContext);
  if (!ctx) throw new Error("usePlan must be used inside <PlanProvider>");
  return ctx;
}

/**
 * Holds the plan for one month on the client so the sticky math strip, the rows and the edit
 * sheet stay in step: saving a row updates "Your budgets" and "Expected net" at once, before the
 * server round-trip lands. When fresh server data arrives the optimistic edits are dropped,
 * because the server numbers now include them.
 */
export default function PlanProvider({
  monthKey,
  monthLabel,
  previousLabel,
  lines,
  order,
  autoItems,
  autoNet,
  investmentTotal,
  defaultScope,
  children,
}: {
  monthKey: string;
  monthLabel: string;
  previousLabel: string;
  lines: PlanLine[];
  /** Row ids in the order the page shows them: the sheet's "Save and next" walks this list. */
  order: number[];
  autoItems: AutoItem[];
  autoNet: number;
  investmentTotal: number;
  /** "month" on Expected cashflow, "forward" (shown as "All months") on Budgets. */
  defaultScope: SaveScope;
  children: ReactNode;
}) {
  const [edits, setEdits] = useState<Record<number, Edit>>({});
  const [editing, setEditing] = useState<number | null>(null);

  useEffect(() => {
    setEdits({});
  }, [lines]);

  const effective = useMemo(() => {
    const map = new Map<number, EffectiveLine>();
    for (const l of lines) {
      const e = edits[l.id];
      const amount = e?.amount ?? l.amount;
      const period = e?.period ?? l.period;
      map.set(l.id, {
        ...l,
        amount,
        period,
        source: e?.source ?? l.source,
        monthly: monthlyOf(amount, period),
      });
    }
    return map;
  }, [lines, edits]);

  const totals = useMemo(
    () =>
      planTotals(
        [...effective.values()].map((l) => ({ kind: l.kind, monthly: l.monthly })),
        autoNet,
        investmentTotal
      ),
    [effective, autoNet, investmentTotal]
  );

  const line = useCallback((id: number) => effective.get(id), [effective]);
  const open = useCallback((id: number) => setEditing(id), []);
  const close = useCallback(() => setEditing(null), []);

  const value = useMemo<PlanContextValue>(
    () => ({
      monthKey,
      monthLabel,
      previousLabel,
      autoItems,
      totals,
      line,
      open,
    }),
    [monthKey, monthLabel, previousLabel, autoItems, totals, line, open]
  );

  const current = editing != null ? effective.get(editing) : undefined;
  const at = editing != null ? order.indexOf(editing) : -1;
  const nextId = at >= 0 && at < order.length - 1 ? order[at + 1] : null;

  return (
    <PlanContext.Provider value={value}>
      {children}
      <FormSheet
        title={current ? current.name : "Edit budget"}
        open={current != null}
        onClose={close}
      >
        {current && (
          <BudgetEditSheet
            key={current.id}
            line={current}
            monthKey={monthKey}
            monthLabel={monthLabel}
            previousLabel={previousLabel}
            defaultScope={defaultScope}
            hasNext={nextId != null}
            onSaved={(edit) =>
              setEdits((prev) => ({ ...prev, [current.id]: edit }))
            }
            onDone={(goNext) => setEditing(goNext && nextId != null ? nextId : null)}
          />
        )}
      </FormSheet>
    </PlanContext.Provider>
  );
}
