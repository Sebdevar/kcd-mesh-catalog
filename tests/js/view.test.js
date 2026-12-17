import { test } from "node:test";
import assert from "node:assert/strict";
import { cardTags, materialChoices, pathToCopy, tagFilterEntries, uploadLink, visibleTagNames } from "../../js/view.js";

test("other materials: full paths in the material's folder, the mesh's own variants marked", () => {
  const mesh = {
    path: "objects/a/smithery.cgf",
    material: "objects/a/smithery_nebakov",
    materials: ["smithery_nebakov_v2", "barn"],
  };
  assert.deepEqual(materialChoices(mesh), [
    { name: "smithery_nebakov_v2", path: "objects/a/smithery_nebakov_v2", own: true },
    { name: "barn", path: "objects/a/barn", own: false },
  ]);
});

test("other materials: one from another folder keeps its own path", () => {
  const mesh = {
    path: "objects/a/cloth.cgf",
    material: "objects/a/cloth",
    materials: ["cloth_yellow", "curtain"],
    materialFolders: { curtain: "objects/b" },
  };
  assert.deepEqual(materialChoices(mesh), [
    { name: "cloth_yellow", path: "objects/a/cloth_yellow", own: true },
    { name: "curtain", path: "objects/b/curtain", own: false, elsewhere: true },
  ]);
});

test("other materials: none listed", () => {
  assert.deepEqual(materialChoices({ path: "objects/a/barrel.cgf" }), []);
  assert.deepEqual(materialChoices({ path: "objects/a/barrel.cgf", material: "objects/a/barrel", materials: [] }), []);
});

test("copied paths drop objects/, except for the interactable doors", () => {
  assert.equal(pathToCopy("objects/manmade/common_fixtures/doors/door_a.cgf"), "manmade/common_fixtures/doors/door_a.cgf");
  assert.equal(pathToCopy("objects/characters/assets/doors/gate_a.cdf"), "objects/characters/assets/doors/gate_a.cdf");
});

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

const many = (n) => tagFilterEntries(Object.fromEntries(Array.from({ length: n }, (_, i) => [`T${String(i).padStart(2, "0")}`, 100 - i])), []);

test("tag filters: the 15 most used are shown, the rest wait behind More tags", () => {
  assert.deepEqual(visibleTagNames(many(20), []), names(many(15)));
  assert.deepEqual(visibleTagNames(many(10), []), names(many(10)));
  assert.deepEqual(visibleTagNames(many(20), [], 3), ["T00", "T01", "T02"]);
  assert.deepEqual(visibleTagNames([], []), []);
});

test("tag filters: a selected tag past the 15 stays shown, ignoring case", () => {
  assert.deepEqual(visibleTagNames(many(20), ["t18", "T02"]), [...names(many(15)), "T18"]);
  const entries = tagFilterEntries({ A: 3, B: 2, C: 1 }, ["Gone"]);
  assert.deepEqual(visibleTagNames(entries, ["Gone"], 1), ["A", "Gone"]);
});

test("upload links: a mesh's own look, or one of its other materials", () => {
  assert.equal(uploadLink("objects/a/barrel a.cgf"), "upload.html?mesh=objects%2Fa%2Fbarrel%20a.cgf");
  assert.equal(uploadLink("objects/a/barrel.cgf", "barrel_dark"), "upload.html?mesh=objects%2Fa%2Fbarrel.cgf&material=barrel_dark");
});
