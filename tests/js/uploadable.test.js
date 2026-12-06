import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_PHOTOS, searchUploadable, uploadableMeshes } from "../../js/uploadable.js";

const mesh = (path) => ({ path, name: path.split("/").pop() });
const MESHES = ["objects/a/bucket_a.cgf", "objects/a/bucket_b.cgf", "objects/a/bucket_c.cgf", "objects/b/table.cgf", "objects/b/chair.cgf"].map(mesh);
const SHOTS = {
  "objects/a/bucket_a.cgf": { photos: ["img/a__bucket_a.jpg"] },
  "objects/b/chair.cgf": { photos: [], blocked: true },
};

test("up to 4 photos per upload", () => assert.equal(MAX_PHOTOS, 4));

test("meshes with photos, a blocked entry or an upload waiting are left out", () => {
  const paths = uploadableMeshes(MESHES, SHOTS, new Set(["a__bucket_c"])).map((m) => m.path);
  assert.deepEqual(paths, ["objects/a/bucket_b.cgf", "objects/b/table.cgf"]);
});

test("search matches every word in the path, case-insensitively, up to the limit", () => {
  assert.deepEqual(searchUploadable(MESHES, "BUCKET a/").map((m) => m.path), ["objects/a/bucket_a.cgf", "objects/a/bucket_b.cgf", "objects/a/bucket_c.cgf"]);
  assert.equal(searchUploadable(MESHES, "", 2).length, 2);
});
