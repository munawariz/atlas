"use client";

import { useState, useTransition } from "react";
import Reorderable from "@/components/Reorderable";
import { ChevronDown } from "@/components/icons";
import type { PaylaterProvider } from "@/lib/types";
import {
  createProvider,
  renameProvider,
  reorderProviders,
  toggleProviderArchived,
} from "../../actions";
import ManageRow from "../../ManageRow";

export default function ProviderManager({ providers }: { providers: PaylaterProvider[] }) {
  const active = providers.filter((p) => !p.archived);
  const archived = providers.filter((p) => p.archived);
  const byId = new Map(providers.map((p) => [p.id, p]));

  const row = (provider: PaylaterProvider) => (
    <ManageRow
      key={provider.id}
      name={provider.name}
      archived={provider.archived}
      onRename={renameProvider.bind(null, provider.id)}
      onToggleArchive={toggleProviderArchived.bind(null, provider.id, !provider.archived)}
    />
  );

  return (
    <div className="space-y-3">
      <AddProviderForm />

      <Reorderable items={active} onSave={reorderProviders}>
        {(ids) =>
          ids.length > 0 ? (
            <div className="space-y-2">{ids.map((id) => row(byId.get(id)!))}</div>
          ) : (
            <p className="rounded-[var(--radius-card)] bg-surface px-5 py-8 text-center text-[14px] text-ink-500 shadow-[var(--shadow-xs)]">
              No providers yet. Add one to start tracking installments.
            </p>
          )
        }
      </Reorderable>

      {archived.length > 0 && (
        <details className="group">
          <summary className="flex min-h-12 items-center gap-3 rounded-[var(--radius-card)] bg-surface px-4 shadow-[var(--shadow-xs)]">
            <span className="flex-1 text-[15px] font-semibold text-ink-900">
              Archived ({archived.length})
            </span>
            <span className="chevron shrink-0 text-ink-300">
              <ChevronDown size={18} />
            </span>
          </summary>
          <div className="space-y-2 pt-2">{archived.map(row)}</div>
        </details>
      )}
    </div>
  );
}

function AddProviderForm() {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, startTransition] = useTransition();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const result = await createProvider(name);
          setError(result.error ?? null);
          if (!result.error) setName("");
        });
      }}
      className="space-y-2"
    >
      <div className="flex gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Provider name"
          aria-label="Provider name"
          required
          autoComplete="off"
          className="field min-w-0 flex-1"
        />
        <button type="submit" disabled={saving} className="btn btn-primary shrink-0 px-5">
          {saving ? "Adding…" : "Add"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-[13px] font-medium text-negative-600">
          {error}
        </p>
      )}
    </form>
  );
}
