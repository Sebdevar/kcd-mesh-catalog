import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanTagName, tagKeys, editDistance, suggestTags, closeTag, includesTag, countOf, findTagLike, protectedTag } from "../../js/tags.js";

test("names are trimmed and collapsed", () => assert.equal(cleanTagName("  Prefab   piece "), "Prefab piece"));

test("bad names are refused", () => {
  for (const bad of ["", "   ", "Fence,Decal", "<b>x</b>", "🔥", "a".repeat(31), "a@b"]) assert.equal(cleanTagName(bad), null, bad);
  assert.equal(cleanTagName("Pépin's 2-step"), "Pépin's 2-step");
  assert.equal(cleanTagName("a".repeat(30)), "a".repeat(30));
});

test("keys list the name and its plural-stripped forms", () => {
  assert.deepEqual(tagKeys("Houses"), ["houses", "house", "hous"]);
  assert.deepEqual(tagKeys("glass"), ["glass", "glas"]);
  assert.deepEqual(tagKeys("Fence"), ["fence"]);
  assert.ok(tagKeys("Benches").includes("bench"));
  assert.deepEqual(tagKeys("Bus"), ["bus"]); // too short to strip
});

test("non-string names are refused", () => {
  assert.equal(cleanTagName(null), null);
  assert.equal(cleanTagName(undefined), null);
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

test("closeTag: same tag in another case, or a near miss", () => {
  assert.deepEqual(closeTag("fences", COUNTS), { name: "Fence", same: false });
  assert.deepEqual(closeTag("FENCE", COUNTS), { name: "Fence", same: true });
  assert.deepEqual(closeTag("Fense", COUNTS), { name: "Fence", same: false });
  assert.equal(closeTag("Interactable", COUNTS), null);
});

test("closeTag: only a case-only difference is the same tag, as the relay matches", () => {
  assert.deepEqual(closeTag("arms", { Arms: 1 }), { name: "Arms", same: true });
  assert.deepEqual(closeTag("Arm", { Arms: 1 }), { name: "Arms", same: false });
});

test("closeTag: plural forms are close but not the same tag", () => {
  assert.deepEqual(closeTag("Houses", { House: 1 }), { name: "House", same: false });
  assert.deepEqual(closeTag("Glasses", { Glass: 1 }), { name: "Glass", same: false });
  assert.deepEqual(closeTag("glass", { Glasses: 2 }), { name: "Glasses", same: false });
});

test("closeTag: a plural match ranks ahead of a typo with a higher count", () => {
  assert.deepEqual(closeTag("Arm", { Arms: 1, Art: 50 }), { name: "Arms", same: false });
});

test("closeTag: the same tag ranks ahead of a plural match with a higher count", () => {
  assert.deepEqual(closeTag("arms", { Arm: 50, Arms: 1 }), { name: "Arms", same: true });
});

test("closeTag: ties go to the higher count", () => assert.deepEqual(closeTag("bat", { Bad: 2, Bar: 9 }), { name: "Bar", same: false }));

test("short input gets no typo matches", () => assert.deepEqual(suggestTags("do", COUNTS), []));

test("rank beats count", () => assert.deepEqual(suggestTags("bench", { Bench: 1, Bunch: 100 }), ["Bench", "Bunch"]));

test("non-string input is treated as empty", () => {
  assert.deepEqual(suggestTags(null, COUNTS, 1), ["Commonly Used"]);
  assert.deepEqual(suggestTags(undefined, COUNTS, 1), ["Commonly Used"]);
  assert.equal(closeTag(null, COUNTS), null);
  assert.equal(closeTag(undefined, COUNTS), null);
});

test("includesTag ignores case", () => {
  assert.equal(includesTag(["Fence", "Decal"], "fence"), true);
  assert.equal(includesTag(["Fence"], "Fences"), false);
  assert.equal(includesTag([], "Fence"), false);
});

test("findTagLike finds a tag in any case or as a plural or singular, preferring a case-only match", () => {
  assert.equal(findTagLike(["Fence"], "fence"), "Fence");
  assert.equal(findTagLike(["Decal", "Fence"], "Fences"), "Fence");
  assert.equal(findTagLike(["Fences"], "Fence"), "Fences");
  assert.equal(findTagLike(["Fence", "Fences"], "fences"), "Fences");
  assert.equal(findTagLike(["Fence"], "Fense"), undefined);
  assert.equal(findTagLike([], "Fence"), undefined);
});

test("countOf reads own counts only", () => {
  assert.equal(countOf({}, "constructor"), 0);
  assert.equal(countOf({ constructor: 3 }, "constructor"), 3);
  assert.equal(countOf(JSON.parse('{"__proto__": 2}'), "__proto__"), 2);
  assert.equal(countOf(Object.create(null), "toString"), 0);
});

test("suggestions rank tag names that are Object.prototype members by their counts", () => {
  assert.deepEqual(suggestTags("con", { constructor: 1, Cone: 5 }), ["Cone", "constructor"]);
  assert.deepEqual(suggestTags("con", { constructor: 9, Cone: 5 }), ["constructor", "Cone"]);
  const fromJson = JSON.parse('{"__proto__": 2, "constructor": 3, "Fence": 1}');
  assert.deepEqual(suggestTags("", fromJson), ["constructor", "__proto__", "Fence"]);
  assert.deepEqual(closeTag("constructer", { constructor: 1 }), { name: "constructor", same: false });
});

test("cleanTagName normalizes to NFC, so a decomposed accent is the same name", () => {
  assert.equal(cleanTagName("Cafe\u0301"), "Caf\u00e9");
  assert.equal(cleanTagName("Caf\u00e9"), "Caf\u00e9");
  assert.equal(cleanTagName("e\u0301".repeat(30)), "\u00e9".repeat(30), "30 letters, not 60 code units");
});

test("protectedTag: Variants in any case or as a singular, nothing else", () => {
  assert.equal(protectedTag("variants"), "Variants");
  assert.equal(protectedTag("VARIANT"), "Variants");
  assert.equal(protectedTag("Variant colours"), undefined);
  assert.equal(protectedTag("Fence"), undefined);
});
