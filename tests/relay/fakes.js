// Stand-ins for the Worker's KV store, D1 database and GitHub, shared by the relay tests.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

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

/** A D1 stand-in on an in-memory SQLite database loaded with relay/schema.sql; mirrors D1's prepare/bind/batch surface. */
export function fakeD1() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  sqlite.exec(readFileSync(new URL("../../relay/schema.sql", import.meta.url), "utf8"));

  const plain = (row) => ({ ...row });
  function statement(sql, values) {
    const run = () => {
      const { changes } = sqlite.prepare(sql).run(...values);
      return { success: true, meta: { changes: Number(changes) } };
    };
    return {
      bind: (...bound) => statement(sql, bound),
      all: async () => ({ results: sqlite.prepare(sql).all(...values).map(plain), success: true }),
      first: async () => {
        const row = sqlite.prepare(sql).get(...values);
        return row ? plain(row) : null;
      },
      run: async () => run(),
      // used by batch: runs the statement now (the public methods are async)
      execute: () => (/^\s*select/i.test(sql) ? { results: sqlite.prepare(sql).all(...values).map(plain), success: true } : run()),
    };
  }

  return {
    prepare: (sql) => statement(sql, []),
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const results = statements.map((s) => s.execute());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
