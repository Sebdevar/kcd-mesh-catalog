import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL_GROUPS } from "../../js/catalogue.js";
import { filtersFromHash, hashFromFilters } from "../../js/filters.js";

const NO_FILTERS = { query: "", group: ALL_GROUPS, photographedOnly: false };

test("an empty hash means no filters", () => {
  assert.deepEqual(filtersFromHash(""), NO_FILTERS);
});

test("no filters give an empty hash", () => {
  assert.equal(hashFromFilters(NO_FILTERS), "");
});

test("filters survive a trip through the hash", () => {
  const filters = { query: "townhouse j", group: "Work props", photographedOnly: true };
  const hash = hashFromFilters(filters);
  assert.equal(hash, "#q=townhouse+j&g=Work+props&shot=1");
  assert.deepEqual(filtersFromHash(hash), filters);
});

test("only shot=1 turns on photographed only", () => {
  assert.equal(filtersFromHash("#shot=yes").photographedOnly, false);
});
