import assert from "node:assert/strict";
import { isAdjustment, adjustmentSide, walletEffect, ADJUSTMENT_NOTE } from "../lib/adjustment.ts";

const base = { type: "transfer", description: ADJUSTMENT_NOTE, source_wallet_id: null, dest_wallet_id: 1 };
assert.equal(isAdjustment(base), true, "one-sided in");
assert.equal(isAdjustment({ ...base, source_wallet_id: 1, dest_wallet_id: null }), true, "one-sided out");
assert.equal(isAdjustment({ ...base, source_wallet_id: 2 }), false, "both wallets is a real transfer");
assert.equal(isAdjustment({ ...base, description: "Gift" }), false, "wrong note");
assert.equal(isAdjustment({ ...base, description: null }), false, "orphaned transfer from a deleted wallet");
assert.equal(isAdjustment({ ...base, type: "income" }), false, "not a transfer");

assert.deepEqual(adjustmentSide(base), { walletId: 1, direction: 1 });
assert.deepEqual(adjustmentSide({ ...base, source_wallet_id: 3, dest_wallet_id: null }), { walletId: 3, direction: -1 });

const tx = (o) => ({ amount: 100, source_wallet_id: null, dest_wallet_id: null, ...o });
assert.equal(walletEffect(tx({ type: "income", dest_wallet_id: 1 }), 1), 100);
assert.equal(walletEffect(tx({ type: "expense", source_wallet_id: 1 }), 1), -100);
assert.equal(walletEffect(tx({ type: "transfer", source_wallet_id: 1, dest_wallet_id: 2 }), 1), -100);
assert.equal(walletEffect(tx({ type: "transfer", source_wallet_id: 1, dest_wallet_id: 2 }), 2), 100);
assert.equal(walletEffect(tx({ type: "transfer", dest_wallet_id: 1 }), 1), 100, "adjustment in");
assert.equal(walletEffect(tx({ type: "transfer", source_wallet_id: 1 }), 1), -100, "adjustment out");
assert.equal(walletEffect(tx({ type: "income", dest_wallet_id: 2 }), 1), 0, "other wallet");

// Matching: Atlas 1,250,000 -> real 1,180,000 books a 70,000 outflow that lands on the real figure.
const atlas = 1_250_000, real = 1_180_000, diff = real - atlas;
const row = tx({ type: "transfer", amount: Math.abs(diff), source_wallet_id: diff < 0 ? 1 : null, dest_wallet_id: diff > 0 ? 1 : null });
assert.equal(atlas + walletEffect(row, 1), real);
console.log("adjustment: ok");

