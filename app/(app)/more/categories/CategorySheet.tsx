"use client";

import { useState } from "react";
import SubmitButton from "@/components/SubmitButton";
import { Trash } from "@/components/icons";
import type { Category } from "@/lib/types";
import {
  deleteCategory,
  renameCategory,
  setCategoryFavorite,
  toggleCategoryArchived,
} from "../actions";
import { CategoryFavoriteToggle } from "./CategoryControls";

/** Everything that can be done to one category. Delete is only offered once archived. */
export default function CategorySheet({
  category,
  onDone,
}: {
  category: Category;
  onDone: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      <form
        action={async (formData: FormData) => {
          await renameCategory(category.id, formData);
          onDone();
        }}
        className="flex gap-2"
      >
        <input
          name="name"
          defaultValue={category.name}
          required
          autoComplete="off"
          aria-label="Name"
          className="field h-11 min-w-0 flex-1"
        />
        <SubmitButton className="btn btn-primary shrink-0" pendingChildren="Saving…">
          Rename
        </SubmitButton>
      </form>

      {!category.archived && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-[13px] text-ink-500">
            Favorites get their own tab when you add a transaction.
          </p>
          <CategoryFavoriteToggle
            isFavorite={category.is_favorite}
            onToggle={setCategoryFavorite.bind(null, category.id, !category.is_favorite)}
          />
        </div>
      )}

      <form
        action={async () => {
          await toggleCategoryArchived(category.id, !category.archived);
          onDone();
        }}
      >
        <SubmitButton className="btn btn-outline w-full" pendingChildren="Saving…">
          {category.archived ? "Restore" : "Archive"}
        </SubmitButton>
      </form>

      {category.archived &&
        (confirming ? (
          <div className="rounded-[var(--radius-input)] bg-negative-100 p-3">
            <p className="text-[13px] text-negative-600">
              Delete <strong>{category.name}</strong> permanently? Past transactions keep their
              history but lose this label.
            </p>
            <div className="mt-2 flex gap-2">
              <form
                action={async () => {
                  const result = await deleteCategory(category.id);
                  if (result.error) setError(result.error);
                  else onDone();
                }}
              >
                <button type="submit" className="btn btn-sm bg-negative-500 text-white">
                  Delete
                </button>
              </form>
              <button type="button" onClick={() => setConfirming(false)} className="btn btn-sm btn-ghost">
                Cancel
              </button>
            </div>
            {error && (
              <p role="alert" className="mt-2 text-[13px] font-medium text-negative-600">
                {error}
              </p>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="flex h-11 w-full items-center justify-center gap-2 text-[14px] font-semibold text-negative-600"
          >
            <Trash size={18} />
            Delete
          </button>
        ))}
    </div>
  );
}
