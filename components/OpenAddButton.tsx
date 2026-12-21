"use client";

import type { ReactNode } from "react";
import { OPEN_ADD_EVENT } from "./ReviewDueButton";

/** Opens the Add sheet (BottomNav listens for OPEN_ADD_EVENT on window). */
export default function OpenAddButton({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={className}
      onClick={() => window.dispatchEvent(new Event(OPEN_ADD_EVENT))}
    >
      {children}
    </button>
  );
}
