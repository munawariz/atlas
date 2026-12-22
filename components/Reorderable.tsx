"use client";

import { useOptimistic, useState, useTransition, type ReactNode } from "react";
import SortableList, { DragHandle, moveItem } from "@/components/SortableList";

/**
 * The one reorder behaviour in the app: the list is not draggable until "Reorder", the new
 * order lives locally while arranging, and "Done" saves once.
 *
 * After Done the new order is painted at once (`useOptimistic`) and held until the server's
 * render arrives with it. If the save fails, React falls back to the server order by itself
 * and the error says so.
 */
export default function Reorderable({
  items,
  onSave,
  title,
  children,
}: {
  items: { id: number; name: string }[];
  onSave: (orderedIds: number[]) => Promise<{ error?: string } | void>;
  /** Shown to the left of the Reorder button. */
  title?: ReactNode;
  /** The normal (not draggable) view, given the ids in the order to show them. */
  children: (orderedIds: number[]) => ReactNode;
}) {
  const ids = items.map((i) => i.id);
  const names = new Map(items.map((i) => [i.id, i.name]));
  const [shown, setShown] = useOptimistic(ids);
  const [draft, setDraft] = useState<number[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, startTransition] = useTransition();

  const done = () => {
    const next = draft!.filter((id) => names.has(id));
    setDraft(null);
    if (next.join() === ids.join()) return;
    startTransition(async () => {
      setShown(next);
      try {
        const result = await onSave(next);
        setError(result?.error ?? null);
      } catch {
        setError("Could not save the new order. It was not changed.");
      }
    });
  };

  return (
    <div className="space-y-2">
      <div className="flex min-h-11 items-center justify-between gap-2">
        <div className="min-w-0">{title}</div>
        {draft ? (
          <div className="flex shrink-0 gap-2">
            <button type="button" onClick={() => setDraft(null)} className="btn btn-sm btn-ghost">
              Cancel
            </button>
            <button type="button" onClick={done} className="btn btn-sm btn-primary">
              Done
            </button>
          </div>
        ) : (
          ids.length > 1 && (
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setError(null);
                setDraft(shown.filter((id) => names.has(id)));
              }}
              className="btn btn-sm btn-ghost shrink-0"
            >
              {saving ? "Saving order…" : "Reorder"}
            </button>
          )
        )}
      </div>

      {error && (
        <p role="alert" className="rounded-[var(--radius-input)] bg-negative-100 px-3 py-2 text-[13px] font-medium text-negative-600">
          {error}
        </p>
      )}

      {draft ? (
        <SortableList
          className="space-y-2"
          ids={draft}
          onChange={setDraft}
          renderItem={(id, { handleProps }) => (
            <div className="flex items-center gap-1 rounded-[var(--radius-card)] bg-white px-3 py-1 shadow-[var(--shadow-xs)]">
              <DragHandle {...handleProps} label={names.get(id) ?? ""} />
              <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink-900">
                {names.get(id)}
              </span>
              <button
                type="button"
                disabled={draft[0] === id}
                onClick={() => setDraft(moveItem(draft, draft.indexOf(id), 0))}
                aria-label={`Move ${names.get(id)} to top`}
                className="inline-flex h-11 shrink-0 items-center rounded-full px-3 text-[13px] font-semibold text-forest-800 disabled:text-ink-300"
              >
                To top
              </button>
            </div>
          )}
        />
      ) : (
        children(shown.filter((id) => names.has(id)))
      )}
    </div>
  );
}
