"use client";

import { useActionState, useEffect } from "react";
import { ScheduleFields } from "@/components/AddBondForm";
import FormSheet from "@/components/FormSheet";
import MoneyInput from "@/components/MoneyInput";
import SubmitButton from "@/components/SubmitButton";
import type { BondGoal, BondSchedule } from "@/lib/bondSchedule";
import { saveBondGoal, saveBondSchedule, type BondState } from "./actions";

const INITIAL: BondState = {};

function Err({ state }: { state: BondState }) {
  if (!state.error) return null;
  return (
    <p
      role="alert"
      className="rounded-[var(--radius-input)] bg-negative-100 px-4 py-3 text-[14px] font-medium text-negative-600"
    >
      {state.error}
    </p>
  );
}

/** Edit one bond's coupon schedule and maturity. Leaving it all blank clears them. */
export function BondScheduleSheet({
  name,
  schedule,
}: {
  name: string;
  schedule: BondSchedule | null;
}) {
  return (
    <FormSheet triggerLabel={schedule ? "Edit schedule" : "Add schedule"} title={`${name} schedule`}>
      {(close) => <ScheduleForm name={name} schedule={schedule} onDone={close} />}
    </FormSheet>
  );
}

function ScheduleForm({
  name,
  schedule,
  onDone,
}: {
  name: string;
  schedule: BondSchedule | null;
  onDone: () => void;
}) {
  const [state, formAction] = useActionState(saveBondSchedule.bind(null, name), INITIAL);
  useEffect(() => {
    if (state.ok) onDone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.nonce]);
  return (
    <form action={formAction} className="space-y-2">
      <ScheduleFields initial={schedule} />
      <p className="text-[13px] text-ink-500">
        Reminders show on Home the week a coupon is due. Nothing books until you confirm it.
      </p>
      <Err state={state} />
      <SubmitButton pendingChildren="Saving…">Save schedule</SubmitButton>
    </form>
  );
}

/** Set, change or clear the retirement goal. */
export function BondGoalSheet({ goal }: { goal: BondGoal | null }) {
  return (
    <FormSheet
      triggerLabel={goal ? "Edit goal" : "Set a retirement goal"}
      title="Retirement goal"
    >
      {(close) => <GoalForm goal={goal} onDone={close} />}
    </FormSheet>
  );
}

function GoalForm({ goal, onDone }: { goal: BondGoal | null; onDone: () => void }) {
  const [state, formAction] = useActionState(saveBondGoal, INITIAL);
  useEffect(() => {
    if (state.ok) onDone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.nonce]);
  return (
    <form action={formAction} className="space-y-2">
      <MoneyInput
        name="target"
        defaultValue={goal?.target ?? null}
        placeholder="Target amount (Rp)"
        ariaLabel="Target amount"
      />
      <input
        name="year"
        inputMode="numeric"
        defaultValue={goal?.year ?? ""}
        placeholder="Target year, e.g. 2050"
        aria-label="Target year"
        className="field"
      />
      <p className="text-[13px] text-ink-500">
        Progress counts the principal you hold in bonds. Leave the amount blank to remove the goal.
      </p>
      <Err state={state} />
      <SubmitButton pendingChildren="Saving…">Save goal</SubmitButton>
    </form>
  );
}
