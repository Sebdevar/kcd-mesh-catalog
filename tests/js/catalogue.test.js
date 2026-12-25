import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL_GROUPS, Catalogue } from "../../js/catalogue.js";

const mesh = (path, group) => ({ path, name: path.split("/").pop(), folder: "", group });
const MESHES = [
  mesh("objects/b/bucket_a.cgf", "Tools"),
  mesh("objects/a/bucket_b.cgf", "Tools"),
  mesh("objects/a/table.cgf", "Furniture"),
  mesh("objects/a/placeholder.cgf", "Furniture"),
];
const SHOTS = {
  "objects/b/bucket_a.cgf": { photos: ["img/b__bucket_a.jpg", "img/b__bucket_a__2.jpg"] },
  "objects/a/table.cgf": { photos: [], note: "x" },
  "objects/a/placeholder.cgf": { unusable: true, photos: [] },
};
const catalogue = new Catalogue(MESHES, SHOTS);
const paths = (meshes) => meshes.map((m) => m.path);
const search = (filters) => paths(catalogue.search({ query: "", group: ALL_GROUPS, photographedOnly: false, tags: [], ...filters }));

test("unusable meshes are left out", () => {
  assert.equal(catalogue.meshes.length, 3);
  assert.ok(!search({}).includes("objects/a/placeholder.cgf"));
});

test("photographed meshes come first, then by path", () => {
  assert.deepEqual(search({}), ["objects/b/bucket_a.cgf", "objects/a/bucket_b.cgf", "objects/a/table.cgf"]);
});

test("every word of the query must appear in the path", () => {
  assert.deepEqual(search({ query: "BUCKET a/" }), ["objects/a/bucket_b.cgf"]);
});

test("photosOf lists the photos in order", () => {
  assert.deepEqual(catalogue.photosOf(MESHES[0]), ["img/b__bucket_a.jpg", "img/b__bucket_a__2.jpg"]);
  assert.deepEqual(catalogue.photosOf(MESHES[1]), []);
});

test("an entry with no photos is not photographed", () => {
  assert.deepEqual(search({ photographedOnly: true }), ["objects/b/bucket_a.cgf"]);
});

test("group and photographed-only filters", () => {
  assert.deepEqual(search({ group: "Furniture" }), ["objects/a/table.cgf"]);
  assert.deepEqual(search({ photographedOnly: true }), ["objects/b/bucket_a.cgf"]);
});

test("group counts include the total", () => {
  assert.deepEqual(catalogue.groupCounts(), { [ALL_GROUPS]: 3, Tools: 2, Furniture: 1 });
});

test("tags: a mesh must have every tag, case-insensitively", () => {
  catalogue.setTags({ "objects/a/table.cgf": ["Fence", "Decal"], "objects/b/bucket_a.cgf": ["Fence"] });
  assert.deepEqual(search({ tags: ["fence"] }), ["objects/b/bucket_a.cgf", "objects/a/table.cgf"]);
  assert.deepEqual(search({ tags: ["FENCE", "decal"] }), ["objects/a/table.cgf"]);
  assert.deepEqual(search({ tags: ["Nope"] }), []);
});

test("query words also match tag names", () => {
  catalogue.setTags({ "objects/a/table.cgf": ["Decal"] });
  assert.deepEqual(search({ query: "decal" }), ["objects/a/table.cgf"]);
  assert.deepEqual(search({ query: "decal table" }), ["objects/a/table.cgf"]);
});

test("tagsOf, setMeshTags and tagCounts (shown meshes only)", () => {
  catalogue.setTags({ "objects/a/table.cgf": ["Fence"], "objects/a/placeholder.cgf": ["Fence", "Junk"] });
  assert.deepEqual(catalogue.tagsOf(MESHES[2]), ["Fence"]);
  assert.deepEqual(catalogue.tagsOf(MESHES[1]), []);
  assert.deepEqual({ ...catalogue.tagCounts() }, { Fence: 1 });
  catalogue.setMeshTags("objects/b/bucket_a.cgf", ["Fence", "Pail"]);
  assert.deepEqual({ ...catalogue.tagCounts() }, { Fence: 2, Pail: 1 });
});

test("tagCounts: tag names that are Object.prototype members count like any other", () => {
  const tagged = new Catalogue(MESHES, SHOTS);
  tagged.setTags({ "objects/b/bucket_a.cgf": ["constructor", "toString"], "objects/a/table.cgf": ["constructor", "hasOwnProperty"] });
  const counts = tagged.tagCounts();
  assert.deepEqual({ ...counts }, { constructor: 2, toString: 1, hasOwnProperty: 1 });
  assert.equal(tagged.tagCounts().valueOf, undefined); // nothing inherited
});

test("meshes tagged Unusable are hidden unless that tag is selected", () => {
  const tagged = new Catalogue(MESHES, SHOTS);
  tagged.setTags({ "objects/a/table.cgf": ["unusable", "Fence"], "objects/a/bucket_b.cgf": ["Fence"] });
  const find = (filters) => paths(tagged.search({ query: "", group: ALL_GROUPS, photographedOnly: false, tags: [], ...filters }));
  assert.deepEqual(find({}), ["objects/b/bucket_a.cgf", "objects/a/bucket_b.cgf"]);
  assert.deepEqual(find({ tags: ["Fence"] }), ["objects/a/bucket_b.cgf"]);
  assert.deepEqual(find({ query: "table" }), []);
  assert.deepEqual(find({ tags: ["Unusable"] }), ["objects/a/table.cgf"]);
  assert.deepEqual(find({ tags: ["UNUSABLE", "fence"] }), ["objects/a/table.cgf"]);
});

test("counts leave out meshes tagged Unusable, except the Unusable tag's own count", () => {
  const tagged = new Catalogue(MESHES, SHOTS);
  tagged.setTags({ "objects/a/table.cgf": ["Unusable", "Fence"], "objects/a/bucket_b.cgf": ["Fence"] });
  assert.deepEqual(tagged.groupCounts(), { [ALL_GROUPS]: 2, Tools: 2 });
  assert.deepEqual({ ...tagged.tagCounts() }, { Unusable: 1, Fence: 1 });
});

test("a mesh's photos with another material, under mesh#material", () => {
  const shots = { ...SHOTS, "objects/b/bucket_a.cgf#bucket_dark": { photos: ["img/b__bucket_a@bucket_dark.jpg"], v: 7 } };
  const withLooks = new Catalogue(MESHES, shots);
  const bucket = withLooks.meshes.find((m) => m.path === "objects/b/bucket_a.cgf");
  assert.deepEqual(withLooks.picturesOf(bucket, "bucket_dark"), { photos: ["img/b__bucket_a@bucket_dark.jpg"], version: 7, entry: true, generated: false });
  assert.deepEqual(withLooks.picturesOf(bucket, "bucket_red"), { photos: [], version: undefined, entry: false, generated: false });
  assert.equal(withLooks.meshes.length, 3, "a material's entry is not a mesh of its own");
});

test("a mesh with other materials is tagged Variants, after its own tags, whatever the relay sends", () => {
  const meshes = [...MESHES, { ...mesh("objects/a/smithery.cgf", "Structures"), material: "objects/a/smithery", materials: ["smithery_v2"] }];
  const withVariants = new Catalogue(meshes, SHOTS);
  const smithery = withVariants.meshes.find((m) => m.path === "objects/a/smithery.cgf");
  assert.deepEqual(withVariants.tagsOf(smithery), ["Variants"]);
  withVariants.setTags({ "objects/a/smithery.cgf": ["Forge"], "objects/a/table.cgf": ["Bench"] });
  assert.deepEqual(withVariants.tagsOf(smithery), ["Forge", "Variants"]);
  assert.deepEqual(withVariants.tagsOf(withVariants.meshes.find((m) => m.path === "objects/a/table.cgf")), ["Bench"]);
  withVariants.setMeshTags("objects/a/smithery.cgf", ["Forge", "Roof"]);
  assert.deepEqual(withVariants.tagsOf(smithery), ["Forge", "Roof", "Variants"]);
  assert.equal(withVariants.tagCounts().Variants, 1);
  assert.deepEqual(paths(withVariants.search({ query: "", group: ALL_GROUPS, photographedOnly: false, tags: ["variants"] })), ["objects/a/smithery.cgf"]);
});

test("a generated picture shows until the look has an entry in shots.json, and is not a photo", () => {
  const path = "objects/b/bucket_a.cgf";
  const generated = { v: 5, looks: { [path]: ["", "bucket_dark"] } };
  const bucket = MESHES[0];
  const own = { photos: ["generated/b__bucket_a.webp"], version: 5, entry: false, generated: true };

  const without = new Catalogue(MESHES, {}, generated);
  assert.deepEqual(without.picturesOf(bucket), own);
  assert.deepEqual(without.picturesOf(bucket, "bucket_dark").photos, ["generated/b__bucket_a@bucket_dark.webp"]);
  assert.deepEqual(without.picturesOf(bucket, "bucket_red").photos, []);
  assert.equal(without.isPhotographed(bucket), false);
  assert.deepEqual(without.picturesOf(MESHES[1]).photos, []);

  const photographed = new Catalogue(MESHES, { [path]: { photos: ["img/b__bucket_a.jpg"], v: 9 } }, generated);
  assert.deepEqual(photographed.picturesOf(bucket), { photos: ["img/b__bucket_a.jpg"], version: 9, entry: true, generated: false });
  assert.equal(photographed.picturesOf(bucket, "bucket_dark").generated, true, "the other look keeps its own generated picture");

  const blocked = new Catalogue(MESHES, { [path]: { photos: [], blocked: true } }, generated);
  assert.deepEqual(blocked.picturesOf(bucket).photos, []);
});
