import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanTagName, tagKey, editDistance, suggestTags, closeTag } from "../../js/tags.js";

test("names are trimmed and collapsed", () => assert.equal(cleanTagName("  Prefab   piece "), "Prefab piece"));

test("bad names are refused", () => {
  for (const bad of ["", "   ", "Fence,Decal", "<b>x</b>", "🔥", "a".repeat(31), "a@b"]) assert.equal(cleanTagName(bad), null, bad);
  assert.equal(cleanTagName("Pépin's 2-step"), "Pépin's 2-step");
  assert.equal(cleanTagName("a".repeat(30)), "a".repeat(30));
});

test("keys ignore case and plurals", () => {
  assert.equal(tagKey("Fences"), "fence");
  assert.equal(tagKey("Benches"), "bench");
  assert.equal(tagKey("Bus"), "bus"); // too short to strip
});

test("editDistance counts single-character edits", () => {
  assert.equal(editDistance("fence", "fense"), 1);
  assert.equal(editDistance("decl", "decal"), 1);
  assert.equal(editDistance("", "abc"), 3);
  assert.equal(editDistance("same", "same"), 0);
});

const COUNTS = { "Fence": 34, "Fence post": 3, "Decal": 12, "Commonly Used": 50, "Prefab piece": 8 };

test("prefix and word-start matches, most-used first", () => {
  assert.deepEqual(suggestTags("fen", COUNTS), ["Fence", "Fence post"]);
  assert.deepEqual(suggestTags("used", COUNTS), ["Commonly Used"]);
  assert.deepEqual(suggestTags("piece", COUNTS), ["Prefab piece"]);
});

test("small typos still match", () => {
  assert.deepEqual(suggestTags("fense", COUNTS).slice(0, 1), ["Fence"]);
  assert.deepEqual(suggestTags("decl", COUNTS), ["Decal"]);
  assert.deepEqual(suggestTags("xyzzy", COUNTS), []);
});

test("empty input suggests the most-used tags", () => assert.deepEqual(suggestTags("", COUNTS, 2), ["Commonly Used", "Fence"]));

test("closeTag: same tag in another form, or a near miss", () => {
  assert.deepEqual(closeTag("fences", COUNTS), { name: "Fence", same: true });
  assert.deepEqual(closeTag("FENCE", COUNTS), { name: "Fence", same: true });
  assert.deepEqual(closeTag("Fense", COUNTS), { name: "Fence", same: false });
  assert.equal(closeTag("Interactable", COUNTS), null);
});
