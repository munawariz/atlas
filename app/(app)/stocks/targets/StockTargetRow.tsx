"use client";

import { useState } from "react";
import Collapse from "@/components/Collapse";
import MoneyInput from "@/components/MoneyInput";
import PillSwitcher from "@/components/PillSwitcher";
import SubmitButton from "@/components/SubmitButton";
import { formatRupiah } from "@/lib/format";
import type { SaveScope } from "@/lib/types";
import {
  deleteStockTarget,
  resolveCatchUp,
  revertStockTarget,
  saveStockTarget,
  setStockTargetWaiting,
} from "../actions";

const SCOPES: { value: SaveScope; label: string }[] = [
  { value: "forward", label: "This month →" },
  { value: "all", label: "All months" },
  { value: "month", label: "This month only" },
];

export default function StockTargetRow({
  ticker,
  lots,
  price,
  monthKey,
  source,
  hasBase,
  bought,
  /** Where the estimate came from, so the row can say so honestly. */
  priceSource,
  estimate,
  state,
  buyBelow,
  comparePrice,
  missedLots,
  missedAmount,
}: {
  ticker: string;
  lots: number;
  price: number | null;
  monthKey: string;
  source: "month" | "base";
  hasBase: boolean;
  bought: number;
  priceSource: "own" | "live" | "none";
  estimate: number | null;
  state: "active" | "waiting" | "done";
  buyBelow: number | null;
  comparePrice: number | null;
  missedLots: number;
  missedAmount: number | null;
}) {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<SaveScope>("forward");

  const pct = lots > 0 ? (bought / lots) * 100 : 0;

  return (
    <div className="rounded-[var(--radius-card)] bg-surface p-4 shadow-[var(--shadow-xs)]">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="w-full text-left"
      >
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[15px] font-bold text-ink-900">
            {ticker}
            {source === "month" && (
              <span className="badge ml-2 bg-cream-200 text-ink-700">
                this month
              </span>
            )}
          </span>
          <span className="text-[13px] text-ink-500 tabular-nums">
            {bought} / {lots} lot{lots === 1 ? "" : "s"}
          </span>
        </div>

        <div className="mt-2 h-2 overflow-hidden rounded-full bg-cream-200">
          <div
            className="h-full rounded-full bg-series-1"
            style={{ width: `${Math.min(100, pct)}%` }}
          />
        </div>

        <div className="mt-1.5 text-[13px] text-ink-500 tabular-nums">
          {estimate == null ? (
            <span className="text-warning-600">
              No price — not counted in cashflow
            </span>
          ) : (
            <>
              ≈ {formatRupiah(estimate)}/mo
              <span className="text-ink-300">
                {" "}
                ·{" "}
                {priceSource === "own"
                  ? "your price"
                  : priceSource === "live"
                    ? "live price"
                    : "average buy"}
              </span>
            </>
          )}
        </div>
      </button>

      {/* --- State: Active / Waiting / Done this month, one tap to hold off or resume --- */}
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="min-w-0 text-[13px]">
          {state === "done" && (
            <span className="badge bg-positive-100 text-positive-600">Done this month</span>
          )}
          {state === "active" && (
            <span className="badge bg-cream-200 text-ink-700">Active</span>
          )}
          {state === "waiting" && (
            <span className="badge bg-warning-100 text-warning-600">Waiting</span>
          )}
          {state === "waiting" && buyBelow != null && comparePrice != null && (
            <span className="ml-2 text-ink-700 tabular-nums">
              {comparePrice > buyBelow
                ? `Waiting, price above ${formatRupiah(buyBelow)}`
                : `Price is at or below ${formatRupiah(buyBelow)}`}
            </span>
          )}
        </span>
        {state !== "done" && (
          <form action={setStockTargetWaiting} className="shrink-0">
            <input type="hidden" name="ticker" value={ticker} />
            <input type="hidden" name="month" value={monthKey} />
            <input type="hidden" name="waiting" value={state === "waiting" ? "0" : "1"} />
            <SubmitButton className="btn btn-sm btn-ghost">
              {state === "waiting" ? "Mark active" : "Wait"}
            </SubmitButton>
          </form>
        )}
      </div>

      {buyBelow != null && state !== "waiting" && (
        <div className="mt-1 text-[12px] text-ink-500 tabular-nums">
          Buy below {formatRupiah(buyBelow)}/share
        </div>
      )}

      {missedLots > 0 && (
        <div className="mt-3 rounded-[var(--radius-input)] bg-sage-100 p-3">
          <p className="text-[13px] text-ink-700 tabular-nums">
            Missed{" "}
            {missedAmount != null
              ? formatRupiah(missedAmount)
              : `${missedLots} lot${missedLots === 1 ? "" : "s"}`}{" "}
            from earlier months. Add it?
          </p>
          <div className="mt-2 flex gap-2">
            <form action={resolveCatchUp}>
              <input type="hidden" name="ticker" value={ticker} />
              <input type="hidden" name="add" value="1" />
              <SubmitButton className="btn btn-primary btn-sm">Add it</SubmitButton>
            </form>
            <form action={resolveCatchUp}>
              <input type="hidden" name="ticker" value={ticker} />
              <input type="hidden" name="add" value="0" />
              <SubmitButton className="btn btn-sm btn-ghost">Dismiss</SubmitButton>
            </form>
          </div>
        </div>
      )}

      <Collapse open={open} className="mt-4 space-y-3 border-t border-[var(--border-subtle)] pt-4">
        <form action={saveStockTarget} className="space-y-2">
          <input type="hidden" name="ticker" value={ticker} />
          <input type="hidden" name="month" value={monthKey} />
          <input type="hidden" name="scope" value={scope} />

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="label mb-1 block">Lots / month</span>
              <input
                type="number"
                name="lots"
                min={1}
                defaultValue={lots}
                className="field"
              />
            </label>
            <label className="block">
              <span className="label mb-1 block">Price / share</span>
              <MoneyInput
                name="price"
                defaultValue={price}
                placeholder="optional"
                ariaLabel="Speculative price per share"
              />
            </label>
          </div>
          <label className="block">
            <span className="label mb-1 block">Buy below (price / share)</span>
            <MoneyInput
              name="buy_below"
              defaultValue={buyBelow}
              placeholder="optional"
              ariaLabel="Buy below price per share"
            />
          </label>

          <PillSwitcher<SaveScope>
            options={SCOPES.map((option) => ({
              key: option.value,
              label: option.label,
            }))}
            value={scope}
            onChange={setScope}
            ariaLabel="Apply to"
            wrap
          />

          <SubmitButton className="btn btn-primary btn-sm w-full">
            Save target
          </SubmitButton>
        </form>

        {source === "month" && hasBase && (
          <form action={revertStockTarget}>
            <input type="hidden" name="ticker" value={ticker} />
            <input type="hidden" name="month" value={monthKey} />
            <SubmitButton className="btn btn-sm btn-ghost w-full">
              Revert to base target
            </SubmitButton>
          </form>
        )}

        <form action={deleteStockTarget}>
          <input type="hidden" name="ticker" value={ticker} />
          <SubmitButton className="btn btn-sm btn-ghost w-full text-negative-600">
            Remove {ticker} target
          </SubmitButton>
        </form>
      </Collapse>
    </div>
  );
}
