// Stand-ins for the Worker's KV store and for GitHub, shared by the relay tests.
import assert from "node:assert/strict";

export function fakeKv() {
  const values = new Map();
  return {
    values,
    async get(key) { return values.get(key) ?? null; },
    async put(key, value, options) {
      assert.equal(options.expirationTtl, 2 * 24 * 3600);
      values.set(key, value);
    },
  };
}
