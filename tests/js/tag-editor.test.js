import { test } from "node:test";
import assert from "node:assert/strict";
import { alreadyTagged, countAdded, editorSuggestions, nextOption, tagChoice } from "../../js/tag-editor.js";

const COUNTS = { Fence: 12, Decal: 4, "Prefab piece": 2 };

test("arrow keys move through the options and wrap", () => {
  assert.equal(nextOption(-1, 3, "ArrowDown"), 0);
  assert.equal(nextOption(2, 3, "ArrowDown"), 0);
  assert.equal(nextOption(-1, 3, "ArrowUp"), 2);
  assert.equal(nextOption(0, 3, "ArrowUp"), 2);
  assert.equal(nextOption(1, 3, "ArrowUp"), 0);
  assert.equal(nextOption(1, 3, "Home"), 1);
  assert.equal(nextOption(0, 0, "ArrowDown"), -1);
});

test("suggestions leave out the mesh's own tags", () => {
  assert.deepEqual(editorSuggestions("", COUNTS, []), ["Fence", "Decal", "Prefab piece"]);
  assert.deepEqual(editorSuggestions("", COUNTS, ["fence"]), ["Decal", "Prefab piece"]);
  assert.deepEqual(editorSuggestions("fen", COUNTS, []), ["Fence"]);
});

test("suggestions leave out plurals and singulars of the mesh's own tags", () => {
  assert.deepEqual(editorSuggestions("fen", { Fence: 3 }, ["Fences"]), []);
  assert.deepEqual(editorSuggestions("fen", { Fences: 3 }, ["Fence"]), []);
  assert.deepEqual(editorSuggestions("", { Fence: 3, Decal: 1 }, ["Fences"]), ["Decal"]);
});

test("suggestions stay at the limit when own tags are left out", () => {
  const counts = { A1: 5, A2: 4, A3: 3 };
  assert.deepEqual(editorSuggestions("", counts, ["A1"], 2), ["A2", "A3"]);
});

test("tagChoice: empty and invalid input", () => {
  assert.deepEqual(tagChoice("   ", COUNTS, []), { kind: "empty" });
  assert.deepEqual(tagChoice("Fence,Decal", COUNTS, []), { kind: "invalid" });
  assert.deepEqual(tagChoice("a".repeat(31), COUNTS, []), { kind: "invalid" });
});

test("tagChoice: an existing tag in another case is used silently, in its stored spelling", () => {
  assert.deepEqual(tagChoice("  fence  ", COUNTS, []), { kind: "add", name: "Fence" });
});

test("tagChoice: a plural of an existing tag asks first, like a near miss", () => {
  assert.deepEqual(tagChoice("Fences", COUNTS, []), { kind: "ask", name: "Fence", typed: "Fences" });
  assert.deepEqual(tagChoice("Arm", { Arms: 4 }, []), { kind: "ask", name: "Arms", typed: "Arm" });
});

test("tagChoice: a tag the mesh already has changes nothing", () => {
  assert.deepEqual(tagChoice("fence", COUNTS, ["Fence"]), { kind: "have", name: "Fence" });
  assert.deepEqual(tagChoice("FENCE", COUNTS, ["Fence"]), { kind: "have", name: "Fence" });
});

test("tagChoice: a plural or singular of a tag the mesh has counts as already tagged", () => {
  assert.deepEqual(tagChoice("Fences", COUNTS, ["Fence"]), { kind: "have", name: "Fence" });
  assert.deepEqual(tagChoice("Fence", COUNTS, ["Fences"]), { kind: "have", name: "Fences" });
});

test("tagChoice: a near miss asks first", () => {
  assert.deepEqual(tagChoice("Fense", COUNTS, []), { kind: "ask", name: "Fence", typed: "Fense" });
});

test("tagChoice: a new name is added as typed, cleaned", () => {
  assert.deepEqual(tagChoice(" Water   trough ", COUNTS, []), { kind: "add", name: "Water trough" });
});

test("countAdded counts the newly added tags, whatever their names", () => {
  const counts = countAdded({ Fence: 2 }, ["Fence"], ["Fence", "constructor"]);
  assert.deepEqual({ ...counts }, { Fence: 2, constructor: 1 });
  assert.deepEqual({ ...countAdded(counts, ["Fence", "constructor"], ["Fence", "constructor", "toString"]) }, { Fence: 2, constructor: 1, toString: 1 });
  assert.deepEqual({ ...countAdded(JSON.parse('{"__proto__": 1}'), [], ["__proto__"]) }, JSON.parse('{"__proto__": 2}'));
});

test("countAdded leaves the given counts alone", () => {
  const counts = { Fence: 2 };
  countAdded(counts, [], ["Fence"]);
  assert.deepEqual(counts, { Fence: 2 });
});

test("suggestions work with a tag named constructor", () => {
  assert.deepEqual(editorSuggestions("con", { constructor: 3, Cone: 1 }, []), ["constructor", "Cone"]);
  assert.deepEqual(tagChoice("Constructor", { constructor: 3 }, []), { kind: "add", name: "constructor" });
});

test("a tag the mesh already has is named in the message line", () => {
  assert.equal(alreadyTagged("Fence"), "Already tagged Fence.");
});

test("Variants cannot be added by hand: refused when typed, even as a typo, and never suggested", () => {
  const counts = { ...COUNTS, Variants: 40 };
  assert.deepEqual(tagChoice("variants", counts, []), { kind: "protected", name: "Variants" });
  assert.deepEqual(tagChoice("Variant", counts, []), { kind: "protected", name: "Variants" });
  assert.deepEqual(tagChoice("Varients", counts, []), { kind: "protected", name: "Variants" });
  assert.deepEqual(tagChoice("variants", counts, ["Variants"]), { kind: "have", name: "Variants" });
  assert.ok(!editorSuggestions("var", counts, []).includes("Variants"));
  assert.ok(!editorSuggestions("", counts, []).includes("Variants"));
});
