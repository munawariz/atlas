import assert from "node:assert/strict";
import { scheduleMonths, scheduledTotal, nextDrop } from "../lib/paylater.ts";

const item = (monthly_amount, first, last) => ({
  monthly_amount,
  first_month_date: `${first}-01`,
  last_month_date: `${last}-01`,
});

assert.deepEqual(scheduleMonths(item(1, "2026-11", "2027-01")), ["2026-11-01", "2026-12-01", "2027-01-01"]);
assert.equal(scheduleMonths(item(1, "2027-01", "2026-11")).length, 3, "backwards range");

const items = [item(100, "2026-11", "2026-12"), item(50, "2026-12", "2027-03")];
assert.equal(scheduledTotal(items, "2026-12-01"), 150);
assert.deepEqual(nextDrop(items, "2026-12-01"), { month: "2027-01-01", total: 50 });
assert.deepEqual(nextDrop(items, "2027-01-01"), { month: "2027-04-01", total: 0 });
assert.equal(nextDrop(items, "2027-06-01"), null, "nothing due, nothing to drop");
assert.deepEqual(
  nextDrop([item(100, "2026-12", "2027-02"), item(10, "2027-01", "2027-02")], "2026-12-01"),
  { month: "2027-03-01", total: 0 },
  "a rise is not a drop"
);

console.log("paylater: ok");
