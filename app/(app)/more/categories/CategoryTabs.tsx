"use client";

import { useState } from "react";
import FormSheet from "@/components/FormSheet";
import PillSwitcher from "@/components/PillSwitcher";
import Reorderable from "@/components/Reorderable";
import { ChevronDown } from "@/components/icons";
import type { Category, CategoryKind } from "@/lib/types";
import { reorderCategories, toggleCategoryArchived } from "../actions";
import { AddCategoryForm } from "./AddForms";
import CategorySheet from "./CategorySheet";

const KINDS: { key: CategoryKind; label: string }[] = [
  { key: "expense", label: "Expense" },
  { key: "income", label: "Income" },
  { key: "saving", label: "Saving" },
  { key: "investment", label: "Investment" },
];

/**
 * One kind at a time: the user's own categories, then two closed groups for the ones the app
 * manages and the archived ones. Rows are names only; everything else is in the tap sheet.
 */
export default function CategoryTabs({
  categories,
  automaticIds,
}: {
  categories: Category[];
  automaticIds: number[];
}) {
  const [kind, setKind] = useState<CategoryKind>("expense");
  const [openId, setOpenId] = useState<number | null>(null);

  const automatic = new Set(automaticIds);
  const ofKind = categories.filter((c) => c.kind === kind);
  const own = ofKind.filter((c) => !c.archived && !automatic.has(c.id));
  const managed = ofKind.filter((c) => !c.archived && automatic.has(c.id));
  const archived = ofKind.filter((c) => c.archived);
  const byId = new Map(ofKind.map((c) => [c.id, c]));
  const open = openId != null ? byId.get(openId) : undefined;
  const label = KINDS.find((k) => k.key === kind)!.label.toLowerCase();

  const row = (category: Category) => (
    <div
      key={category.id}
      id={`category-${category.id}`}
      className="target-flash flex items-center rounded-[var(--radius-card)] bg-surface shadow-[var(--shadow-xs)]"
    >
      <button
        type="button"
        onClick={() => setOpenId(category.id)}
        aria-haspopup="dialog"
        className="min-h-12 min-w-0 flex-1 truncate px-4 text-left text-[15px] font-semibold text-ink-900"
      >
        {category.name}
      </button>
      {category.archived && (
        <form action={toggleCategoryArchived.bind(null, category.id, false)}>
          <button
            type="submit"
            aria-label={`Restore ${category.name}`}
            className="inline-flex h-11 items-center px-4 text-[13px] font-semibold text-heading"
          >
            Restore
          </button>
        </form>
      )}
    </div>
  );

  return (
    <div className="space-y-3">
      <PillSwitcher
        options={KINDS}
        value={kind}
        onChange={setKind}
        ariaLabel="Category kind"
        grow
        sizeClassName="h-11 px-2 text-[13px]"
        gapClassName="gap-1"
      />

      <Reorderable key={kind} items={own} onSave={reorderCategories}>
        {(ids) =>
          ids.length > 0 ? (
            <div className="space-y-2">{ids.map((id) => row(byId.get(id)!))}</div>
          ) : (
            <p className="rounded-[var(--radius-card)] bg-surface px-5 py-6 text-center text-[13px] text-ink-500 shadow-[var(--shadow-xs)]">
              No {label} categories of your own yet.
            </p>
          )
        }
      </Reorderable>

      <AddCategoryForm key={`add-${kind}`} kind={kind} />

      <Closed key={`auto-${kind}`} title="Automatic" count={managed.length}>
        <p className="text-[13px] text-ink-500">
          The app records into these by itself.
        </p>
        {managed.map(row)}
      </Closed>

      <Closed key={`archived-${kind}`} title="Archived" count={archived.length}>
        {archived.map(row)}
      </Closed>

      <FormSheet title={open?.name ?? ""} open={open != null} onClose={() => setOpenId(null)}>
        {(close) => open && <CategorySheet key={open.id} category={open} onDone={close} />}
      </FormSheet>
    </div>
  );
}

function Closed({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: React.ReactNode;
}) {
  if (count === 0) return null;
  return (
    <details className="group">
      <summary className="flex min-h-12 items-center gap-3 rounded-[var(--radius-card)] bg-surface px-4 shadow-[var(--shadow-xs)]">
        <span className="flex-1 text-[15px] font-semibold text-ink-900">
          {title} ({count})
        </span>
        <span className="chevron shrink-0 text-ink-300">
          <ChevronDown size={18} />
        </span>
      </summary>
      <div className="space-y-2 pt-2">{children}</div>
    </details>
  );
}
