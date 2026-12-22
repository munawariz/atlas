"use client";

import { useState, useTransition } from "react";
import type { PaylaterProvider } from "@/lib/types";
import { createProvider } from "../actions";

/**
 * The `provider_id` field of an add form, with "+ New provider" inline. It sits inside the
 * surrounding form, so the name box is not a form of its own and Enter must not submit the outer
 * one.
 */
export default function ProviderPicker({
  providers,
  optional = false,
}: {
  providers: PaylaterProvider[];
  /** Offer "None" and start there. */
  optional?: boolean;
}) {
  const [added, setAdded] = useState<{ id: number; name: string }[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, startTransition] = useTransition();

  // A new one is listed at once, before the refreshed list arrives.
  const options = [
    ...providers,
    ...added.filter((a) => !providers.some((p) => p.id === a.id)),
  ];
  const value = picked ?? (optional ? "" : String(options[0]?.id ?? ""));

  const save = () => {
    const wanted = (name ?? "").trim();
    if (!wanted || saving) return;
    startTransition(async () => {
      const result = await createProvider(wanted);
      if (result.id == null) {
        setError(result.error ?? "Could not add the provider.");
        return;
      }
      const id = result.id;
      setAdded((list) => [...list, { id, name: wanted }]);
      setPicked(String(id));
      setName(null);
      setError(null);
    });
  };

  return (
    <div className="space-y-2">
      <label className="block">
        <span className="label mb-1 block">Provider</span>
        <select
          name="provider_id"
          className="field"
          value={value}
          onChange={(e) => setPicked(e.target.value)}
        >
          {optional && <option value="">None</option>}
          {options.map((p) => (
            <option key={p.id} value={String(p.id)}>
              {p.name}
            </option>
          ))}
        </select>
      </label>

      {name === null ? (
        <button
          type="button"
          onClick={() => setName("")}
          className="inline-flex h-11 items-center text-[13px] font-semibold text-forest-800"
        >
          + New provider
        </button>
      ) : (
        <div className="flex gap-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              save();
            }}
            autoFocus
            autoComplete="off"
            placeholder="Provider name"
            aria-label="New provider name"
            className="field h-11 min-w-0 flex-1"
          />
          <button type="button" onClick={save} disabled={saving} className="btn btn-sm btn-primary shrink-0">
            {saving ? "Saving…" : "Save"}
          </button>
          <button
            type="button"
            onClick={() => {
              setName(null);
              setError(null);
            }}
            className="btn btn-sm btn-ghost shrink-0"
          >
            Cancel
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="text-[13px] font-medium text-negative-600">
          {error}
        </p>
      )}
    </div>
  );
}
