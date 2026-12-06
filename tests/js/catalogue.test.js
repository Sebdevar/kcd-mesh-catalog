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
const search = (filters) => paths(catalogue.search({ query: "", group: ALL_GROUPS, photographedOnly: false, ...filters }));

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
