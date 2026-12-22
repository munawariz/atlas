import type { Category } from "./types";

/** The expense category wallet loans are booked under; created on the first one. */
export const LENDING_CATEGORY = "Lending";

/**
 * Categories the app books into by itself: installment and provider categories, anything
 * mapped in Settings (loan collection, trading results, fees…) and the lending expense.
 */
export function automaticCategoryIds(
  categories: Pick<Category, "id" | "kind" | "name" | "is_installment">[],
  linkedIds: (number | string | null | undefined)[]
): Set<number> {
  const linked = new Set(linkedIds.map(Number));
  return new Set(
    categories
      .filter(
        (c) =>
          linked.has(c.id) ||
          (c.kind === "expense" &&
            (c.is_installment || c.name.trim().toLowerCase() === LENDING_CATEGORY.toLowerCase()))
      )
      .map((c) => c.id)
  );
}
