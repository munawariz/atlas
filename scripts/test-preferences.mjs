// node --experimental-strip-types scripts/test-preferences.mjs
import assert from "node:assert/strict";
import { BOOT_SCRIPT, HIDDEN_KEY, HIDE_ON_OPEN_KEY } from "../lib/preferences.ts";

const storage = (seed) => {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
};

function boot(local = {}, session = {}) {
  const localStorage = storage(local);
  let hidden = false;
  const document = { documentElement: { classList: { add: () => (hidden = true) } } };
  new Function("localStorage", "sessionStorage", "document", BOOT_SCRIPT)(
    localStorage,
    storage(session),
    document
  );
  return { hidden, localStorage };
}

assert.equal(boot().hidden, false, "shown by default");
assert.equal(boot({ [HIDE_ON_OPEN_KEY]: "1" }).hidden, true, "hidden on open");
assert.equal(boot({ [HIDE_ON_OPEN_KEY]: "1" }, { [HIDDEN_KEY]: "0" }).hidden, false, "eye wins");
assert.equal(boot({}, { [HIDDEN_KEY]: "1" }).hidden, true, "eye hides for the session");

const old = boot({ [HIDDEN_KEY]: "1" });
assert.equal(old.hidden, true, "old hidden state is kept");
assert.equal(old.localStorage.getItem(HIDE_ON_OPEN_KEY), "1");
assert.equal(old.localStorage.getItem(HIDDEN_KEY), null);

console.log("preferences: ok");
