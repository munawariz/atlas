"use client";

import { Star } from "@/components/icons";

export function CategoryFavoriteToggle({
  isFavorite,
  onToggle,
}: {
  isFavorite: boolean;
  onToggle: () => void | Promise<void>;
}) {
  return (
    <form action={onToggle}>
      <button
        type="submit"
        aria-pressed={isFavorite}
        aria-label={isFavorite ? "Remove from favorites" : "Mark as favorite"}
        className={`inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition-colors ${
          isFavorite ? "bg-lime-200 text-forest-800" : "bg-cream-200 text-ink-500"
        }`}
      >
        <Star size={14} fill={isFavorite ? "currentColor" : "none"} />
        Favorite
      </button>
    </form>
  );
}
