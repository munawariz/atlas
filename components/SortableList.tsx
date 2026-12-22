"use client";

import {
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { GripVertical } from "@/components/icons";

export interface DragHandleProps {
  onPointerDown: (e: PointerEvent<HTMLElement>) => void;
  onPointerMove: (e: PointerEvent<HTMLElement>) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
  style: CSSProperties;
}

interface Drag {
  id: number;
  startIndex: number;
  /** Pointer and row centres in PAGE coordinates, so scrolling mid-drag changes nothing. */
  startY: number;
  centers: number[];
  dy: number;
  target: number;
}

/** How close to the top or bottom of the screen a drag starts scrolling the page. */
const EDGE = 90;

export function moveItem(ids: number[], from: number, to: number): number[] {
  const next = [...ids];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/**
 * Drag-to-reorder for a vertical list, by handle only. Touch and mouse, no dependency.
 *
 * Purely local: it reports the new order and saves nothing. `Reorderable` owns the save.
 */
export default function SortableList({
  ids,
  onChange,
  renderItem,
  className,
}: {
  ids: number[];
  onChange: (orderedIds: number[]) => void;
  renderItem: (id: number, args: { handleProps: DragHandleProps }) => ReactNode;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  // The ref is the truth: a pointerup can arrive before the last move has re-rendered.
  const dragRef = useRef<Drag | null>(null);
  const [drag, setDragState] = useState<Drag | null>(null);
  const setDrag = (next: Drag | null) => {
    dragRef.current = next;
    setDragState(next);
  };

  const start = (id: number) => (e: PointerEvent<HTMLElement>) => {
    const container = containerRef.current;
    const startIndex = ids.indexOf(id);
    if (!container || startIndex < 0 || e.button !== 0) return;
    const centers = (Array.from(container.children) as HTMLElement[]).map((el) => {
      const rect = el.getBoundingClientRect();
      return rect.top + window.scrollY + rect.height / 2;
    });
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
    setDrag({
      id,
      startIndex,
      startY: e.clientY + window.scrollY,
      centers,
      dy: 0,
      target: startIndex,
    });
  };

  const move = (e: PointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d) return;
    if (e.clientY < EDGE) window.scrollBy(0, -12);
    else if (e.clientY > window.innerHeight - EDGE) window.scrollBy(0, 12);

    const dy = e.clientY + window.scrollY - d.startY;
    const center = d.centers[d.startIndex] + dy;
    // The landing slot is how many OTHER rows sit above the dragged row's centre.
    const target = d.centers.filter((c, i) => i !== d.startIndex && c < center).length;
    setDrag({ ...d, dy, target });
  };

  const drop = () => {
    const d = dragRef.current;
    if (!d) return;
    setDrag(null);
    if (d.target !== d.startIndex) onChange(moveItem(ids, d.startIndex, d.target));
  };

  const key = (id: number) => (e: KeyboardEvent<HTMLElement>) => {
    const step = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    const from = ids.indexOf(id);
    const to = from + step;
    if (!step || from < 0) return;
    e.preventDefault();
    if (to >= 0 && to < ids.length) onChange(moveItem(ids, from, to));
  };

  const handleProps = (id: number): DragHandleProps => ({
    onPointerDown: start(id),
    onPointerMove: move,
    onPointerUp: drop,
    // A cancelled gesture is not a drop.
    onPointerCancel: () => setDrag(null),
    onKeyDown: key(id),
    // Scoped to the handle, so a finger on the row body still scrolls the page.
    style: { touchAction: "none", cursor: drag ? "grabbing" : "grab" },
  });

  return (
    <div ref={containerRef} className={className}>
      {ids.map((id, i) => {
        const dragging = drag?.id === id;

        // Rows between the old slot and the target slide over to open the gap.
        let shift = 0;
        if (drag && !dragging) {
          const { startIndex, target, centers } = drag;
          if (target > startIndex && i > startIndex && i <= target) {
            shift = -(centers[i] - centers[i - 1]);
          } else if (target < startIndex && i >= target && i < startIndex) {
            shift = centers[i + 1] - centers[i];
          }
        }

        const style: CSSProperties = dragging
          ? {
              transform: `translateY(${drag.dy}px)`,
              position: "relative",
              zIndex: 30,
              boxShadow: "var(--shadow-md)",
              borderRadius: "var(--radius-card)",
            }
          : {
              transform: shift ? `translateY(${shift}px)` : undefined,
              transition: drag ? "transform 160ms ease" : undefined,
              position: "relative",
            };

        return (
          <div key={id} style={style}>
            {renderItem(id, { handleProps: handleProps(id) })}
          </div>
        );
      })}
    </div>
  );
}

export function DragHandle({ label, ...props }: DragHandleProps & { label: string }) {
  return (
    <button
      type="button"
      {...props}
      aria-label={`Move ${label}. Use the up and down arrow keys.`}
      className="-ml-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-500 select-none"
    >
      <GripVertical size={18} />
    </button>
  );
}
