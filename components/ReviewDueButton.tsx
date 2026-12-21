"use client";

/** BottomNav owns the Add sheet and listens for this; a page has no other handle on it. */
export const OPEN_ADD_EVENT = "atlas:open-add";

export default function ReviewDueButton({ count }: { count: number }) {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_ADD_EVENT))}
      className="btn btn-primary btn-sm w-full"
    >
      Review {count} due
    </button>
  );
}
