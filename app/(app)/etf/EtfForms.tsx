"use client";

import { useActionState, useEffect, useState } from "react";
import { AddUsdMoveForm } from "@/components/AddEtfForms";
import FormSheet from "@/components/FormSheet";
import SubmitButton from "@/components/SubmitButton";
import {
  addEtfBroker,
  type EtfState,
} from "./actions";
import { todayISO } from "@/lib/format";
import type { EtfAddOptions } from "@/lib/etf";
import type { Wallet } from "@/lib/types";

const INITIAL: EtfState = {};

function Feedback({ state, done }: { state: EtfState; done: string }) {
  return (
    <>
      {state.error && (
        <p
          role="alert"
          className="rounded-[var(--radius-input)] bg-negative-100 px-4 py-3 text-[14px] font-medium text-negative-600"
        >
          {state.error}
        </p>
      )}
      {state.ok && (
        <p
          role="status"
          className="rounded-[var(--radius-input)] bg-positive-100 px-4 py-3 text-[14px] font-medium text-positive-600"
        >
          {done}
        </p>
      )}
    </>
  );
}

/**
 * The add-broker sheet, closing itself once the broker is saved. It lives on the client side
 * because FormSheet's `close` callback is a function, and the server page cannot pass one.
 */
export function EtfAddBrokerSheet() {
  return (
    <FormSheet triggerLabel="Add a broker" title="Add a broker">
      {(close) => <EtfAddBroker onDone={close} />}
    </FormSheet>
  );
}

function EtfAddBroker({ onDone }: { onDone?: () => void }) {
  const [state, formAction] = useActionState(addEtfBroker, INITIAL);

  useEffect(() => {
    if (state.ok) onDone?.();
  }, [state.nonce, state.ok, onDone]);

  return (
    <form action={formAction} className="space-y-2">
      <input
        name="name"
        placeholder="Broker name"
        aria-label="Broker name"
        required
        className="field"
      />
      <p className="text-[13px] text-ink-500">
        Each broker keeps its own USD cash, so top-ups, trades and dividends are recorded
        against one.
      </p>
      <Feedback state={state} done="Broker added." />
      <SubmitButton pendingChildren="Saving…">Add broker</SubmitButton>
    </form>
  );
}

interface UsdMoveProps {
  options: EtfAddOptions;
  wallets: Wallet[];
  defaultWalletId: number | null;
}

/** Top up or withdraw USD: the only place money crosses between rupiah and a broker. */
export function EtfUsdSheet(props: UsdMoveProps) {
  const [saved, setSaved] = useState<string | null>(null);
  return (
    <div>
      <FormSheet triggerLabel="Top up / withdraw USD" title="Top up / withdraw USD">
        {(close) => (
          <UsdMove
            {...props}
            onSaved={(label) => {
              setSaved(label);
              close();
            }}
          />
        )}
      </FormSheet>
      {saved && (
        <p role="status" className="mt-2 text-center text-[13px] font-medium text-positive-600">
          {saved}
        </p>
      )}
    </div>
  );
}

function UsdMove({ onSaved, ...props }: UsdMoveProps & { onSaved: (label: string) => void }) {
  const [occurredOn, setOccurredOn] = useState(todayISO);
  return (
    <div className="space-y-2">
      <label className="block">
        <span className="label text-ink-500">Date</span>
        <input
          type="date"
          value={occurredOn}
          onChange={(e) => e.target.value && setOccurredOn(e.target.value)}
          className="field mt-1"
        />
      </label>
      <AddUsdMoveForm {...props} occurredOn={occurredOn} onSaved={onSaved} />
    </div>
  );
}
