import { test } from "node:test";
import assert from "node:assert/strict";
import { cardTags, tagFilterNames } from "../../js/view.js";

test("cards show up to three tags, then how many more", () => {
  assert.deepEqual(cardTags([]), { shown: [], more: "" });
  assert.deepEqual(cardTags(["A", "B", "C"]), { shown: ["A", "B", "C"], more: "" });
  assert.deepEqual(cardTags(["A", "B", "C", "D", "E"]), { shown: ["A", "B", "C"], more: "+2" });
});

test("tag filters: most-used first, then by name", () => {
  assert.deepEqual(tagFilterNames({ Decal: 2, Fence: 5, Bench: 2 }, []), ["Fence", "Bench", "Decal"]);
  assert.deepEqual(tagFilterNames({}, []), []);
});

test("tag filters: a selected tag nobody uses stays, so it can be turned off", () => {
  assert.deepEqual(tagFilterNames({ Fence: 1 }, ["fence", "Nope"]), ["Fence", "Nope"]);
});
