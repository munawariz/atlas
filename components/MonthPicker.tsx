"use client";

import { useState } from "react";

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/**
 * Month + year picker that submits `YYYY-MM`. Two native selects instead of
 * `<input type="month">`, which browsers without support (desktop Firefox) render as plain text.
 */
export default function MonthPicker({
  name,
  value,
  defaultValue,
  onChange,
}: {
  name: string;
  /** `YYYY-MM`. Pass for controlled use. */
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
}) {
  const [inner, setInner] = useState(defaultValue ?? "");
  const current = value ?? inner;
  const now = new Date();
  const [yRaw, mRaw] = current.split("-");
  const year = Number(yRaw) || now.getFullYear();
  const month = Number(mRaw) || now.getMonth() + 1;

  const base = now.getFullYear();
  const lo = Math.min(base - 5, year);
  const hi = Math.max(base + 10, year);
  const years = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);

  const set = (y: number, m: number) => {
    const next = `${y}-${String(m).padStart(2, "0")}`;
    setInner(next);
    onChange?.(next);
  };

  return (
    <div className="grid grid-cols-[3fr_2fr] gap-2">
      <input type="hidden" name={name} value={`${year}-${String(month).padStart(2, "0")}`} />
      <select
        aria-label="Month"
        value={month}
        onChange={(e) => set(year, Number(e.target.value))}
        className="field"
      >
        {MONTHS.map((label, i) => (
          <option key={label} value={i + 1}>
            {label}
          </option>
        ))}
      </select>
      <select
        aria-label="Year"
        value={year}
        onChange={(e) => set(Number(e.target.value), month)}
        className="field"
      >
        {years.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </div>
  );
}
