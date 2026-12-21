"use client";

import { useActionState, useEffect, useRef } from "react";
import SubmitButton from "@/components/SubmitButton";
import { addWallet, type ManageState } from "../actions";

const EMPTY: ManageState = {};

/** A wallet is just a name. Everything else (its balance, its place in the list) comes later. */
export default function AddWalletForm() {
  const [state, formAction] = useActionState(addWallet, EMPTY);
  const formRef = useRef<HTMLFormElement | null>(null);
  const lastNonce = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!state.ok || !state.nonce || state.nonce === lastNonce.current) return;
    lastNonce.current = state.nonce;
    formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className="space-y-2">
      <div className="flex gap-2">
        <input
          name="name"
          placeholder="New wallet name"
          aria-label="New wallet name"
          required
          autoComplete="off"
          className="field flex-1"
        />
        <SubmitButton className="btn btn-primary shrink-0 px-5" pendingChildren="Adding…">
          Add
        </SubmitButton>
      </div>
      {state.error && (
        <p
          role="alert"
          className="rounded-[var(--radius-input)] bg-negative-100 px-3 py-2 text-[13px] font-medium text-negative-600"
        >
          {state.error}
        </p>
      )}
    </form>
  );
}
