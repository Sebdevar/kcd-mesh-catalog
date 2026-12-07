import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL_GROUPS } from "../../js/catalogue.js";
import { filtersFromHash, hashFromFilters, toggleTag } from "../../js/filters.js";

const NO_FILTERS = { query: "", group: ALL_GROUPS, photographedOnly: false, tags: [] };

test("an empty hash means no filters", () => {
  assert.deepEqual(filtersFromHash(""), NO_FILTERS);
});

test("no filters give an empty hash", () => {
  assert.equal(hashFromFilters(NO_FILTERS), "");
});

test("filters survive a trip through the hash", () => {
  const filters = { query: "townhouse j", group: "Work props", photographedOnly: true, tags: [] };
  const hash = hashFromFilters(filters);
  assert.equal(hash, "#q=townhouse+j&g=Work+props&shot=1");
  assert.deepEqual(filtersFromHash(hash), filters);
});

test("only shot=1 turns on photographed only", () => {
  assert.equal(filtersFromHash("#shot=yes").photographedOnly, false);
});

test("tags travel as comma-separated names", () => {
  const filters = { ...NO_FILTERS, tags: ["Prefab piece", "Decal"] };
  const hash = hashFromFilters(filters);
  assert.equal(hash, "#t=Prefab+piece,Decal");
  assert.deepEqual(filtersFromHash("#t=Prefab%20piece,Decal").tags, ["Prefab piece", "Decal"]);
  assert.deepEqual(filtersFromHash(hash), filters);
});

test("no t gives no tags, and empty entries are dropped", () => {
  assert.deepEqual(filtersFromHash("#q=a").tags, []);
  assert.deepEqual(filtersFromHash("#t=,").tags, []);
  assert.equal(hashFromFilters(NO_FILTERS), "");
});

test("toggleTag adds a tag, and removes it ignoring case", () => {
  assert.deepEqual(toggleTag([], "Fence"), ["Fence"]);
  assert.deepEqual(toggleTag(["Decal"], "Fence"), ["Decal", "Fence"]);
  assert.deepEqual(toggleTag(["fence", "Decal"], "Fence"), ["Decal"]);
});
