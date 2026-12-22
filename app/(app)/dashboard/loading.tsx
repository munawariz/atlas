/**
 * Home skeleton in the shape of the real page: hero (~300px), one 3-row card, two 120px cards
 * (atlas-ux-review.md #6). Keeps the jump small when the content streams in.
 */
export default function Loading() {
  return (
    <div className="space-y-3" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading</span>
      <div className="h-11 animate-pulse rounded-[var(--radius-card)] bg-surface shadow-[var(--shadow-xs)]" />
      <div className="h-[300px] animate-pulse rounded-[var(--radius-card)] bg-hero" />
      <div className="animate-pulse space-y-2 rounded-[var(--radius-card)] bg-surface p-4 shadow-[var(--shadow-xs)]">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-12 rounded-[10px] bg-cream-100" />
        ))}
      </div>
      {[0, 1].map((i) => (
        <div
          key={i}
          className="h-[120px] animate-pulse rounded-[var(--radius-card)] bg-surface shadow-[var(--shadow-xs)]"
          style={{ animationDelay: `${i * 0.06}s` }}
        />
      ))}
    </div>
  );
}
