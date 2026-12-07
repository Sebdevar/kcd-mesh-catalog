import { test } from "node:test";
import assert from "node:assert/strict";
import { cardTags, tagFilterEntries } from "../../js/view.js";

test("cards show up to three tags, then how many more", () => {
  assert.deepEqual(cardTags([]), { shown: [], more: "" });
  assert.deepEqual(cardTags(["A", "B", "C"]), { shown: ["A", "B", "C"], more: "" });
  assert.deepEqual(cardTags(["A", "B", "C", "D", "E"]), { shown: ["A", "B", "C"], more: "+2" });
});

const names = (entries) => entries.map((entry) => entry.name);

test("tag filters: most-used first, then by name", () => {
  assert.deepEqual(names(tagFilterEntries({ Decal: 2, Fence: 5, Bench: 2 }, [])), ["Fence", "Bench", "Decal"]);
  assert.deepEqual(tagFilterEntries({}, []), []);
});

test("tag filters: a selected tag nobody uses stays, so it can be turned off", () => {
  assert.deepEqual(tagFilterEntries({ Fence: 1 }, ["fence", "Nope"]), [
    { name: "Fence", count: 1, pressed: true },
    { name: "Nope", count: 0, pressed: true },
  ]);
});

test("tag filters: counts for tag names that are Object.prototype members", () => {
  assert.deepEqual(tagFilterEntries({ constructor: 2, Fence: 3 }, []), [
    { name: "Fence", count: 3, pressed: false },
    { name: "constructor", count: 2, pressed: false },
  ]);
  assert.deepEqual(tagFilterEntries({ Fence: 1 }, ["toString", "constructor"]), [
    { name: "Fence", count: 1, pressed: false },
    { name: "toString", count: 0, pressed: true },
    { name: "constructor", count: 0, pressed: true },
  ]);
  assert.deepEqual(tagFilterEntries(JSON.parse('{"__proto__": 4}'), []), [{ name: "__proto__", count: 4, pressed: false }]);
});
