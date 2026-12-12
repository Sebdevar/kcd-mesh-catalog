import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_PHOTOS, MAX_VARIANT_PHOTOS, maxPhotosFor, searchUploadable, uploadableLooks, uploadableMeshes, uploadKey } from "../../js/uploadable.js";

const mesh = (path, materials) => ({ path, name: path.split("/").pop(), ...(materials ? { materials } : {}) });
const MESHES = ["objects/a/bucket_a.cgf", "objects/a/bucket_b.cgf", "objects/a/bucket_c.cgf", "objects/b/table.cgf", "objects/b/chair.cgf"].map((p) => mesh(p));
const SHOTS = {
  "objects/a/bucket_a.cgf": { photos: ["img/a__bucket_a.jpg"] },
  "objects/b/chair.cgf": { photos: [], blocked: true },
};

test("up to 4 photos per upload, 2 for another material", () => {
  assert.equal(MAX_PHOTOS, 4);
  assert.equal(MAX_VARIANT_PHOTOS, 2);
  assert.equal(maxPhotosFor(""), 4);
  assert.equal(maxPhotosFor("bucket_dark"), 2);
});

test("an upload's shots.json key is the mesh path, or mesh#material", () => {
  assert.equal(uploadKey("objects/a/bucket_a.cgf", ""), "objects/a/bucket_a.cgf");
  assert.equal(uploadKey("objects/a/bucket_a.cgf", "bucket_dark"), "objects/a/bucket_a.cgf#bucket_dark");
});

test("meshes with photos, a blocked entry or an upload waiting are left out", () => {
  const paths = uploadableMeshes(MESHES, SHOTS, new Set(["a__bucket_c"])).map((m) => m.path);
  assert.deepEqual(paths, ["objects/a/bucket_b.cgf", "objects/b/table.cgf"]);
});

test("looks: the mesh's own, then each other material with no entry and no upload waiting", () => {
  const bucket = mesh("objects/a/bucket_a.cgf", ["bucket_dark", "bucket_red", "bucket_old"]);
  const shots = { "objects/a/bucket_a.cgf#bucket_red": { photos: ["img/a__bucket_a@bucket_red.jpg"] } };
  assert.deepEqual(uploadableLooks(bucket, shots, new Set()), ["", "bucket_dark", "bucket_old"]);
  assert.deepEqual(uploadableLooks(bucket, shots, new Set(["a__bucket_a@bucket_old"])), ["", "bucket_dark"]);
  assert.deepEqual(uploadableLooks(bucket, shots, new Set(["a__bucket_a"])), ["bucket_dark", "bucket_old"], "a mesh upload waiting leaves its materials free");
  assert.deepEqual(uploadableLooks(mesh("objects/b/table.cgf"), {}, new Set()), [""]);
});

test("a mesh with photos is listed while one of its other materials has none", () => {
  const meshes = [mesh("objects/a/bucket_a.cgf", ["bucket_dark"]), mesh("objects/a/bucket_b.cgf", ["bucket_dark"])];
  const shots = {
    "objects/a/bucket_a.cgf": { photos: ["img/a__bucket_a.jpg"] },
    "objects/a/bucket_b.cgf": { photos: ["img/a__bucket_b.jpg"] },
    "objects/a/bucket_b.cgf#bucket_dark": { photos: ["img/a__bucket_b@bucket_dark.jpg"] },
  };
  assert.deepEqual(uploadableMeshes(meshes, shots, new Set()).map((m) => m.path), ["objects/a/bucket_a.cgf"]);
  assert.deepEqual(uploadableMeshes(meshes, shots, new Set(["a__bucket_a@bucket_dark"])), []);
});

test("a blocked or unusable mesh takes no photos of its other materials", () => {
  const bucket = mesh("objects/a/bucket_a.cgf", ["bucket_dark"]);
  for (const closed of [{ photos: [], blocked: true }, { photos: [], unusable: true }]) {
    assert.deepEqual(uploadableLooks(bucket, { [bucket.path]: closed }, new Set()), []);
  }
});

test("search matches every word in the path, case-insensitively, up to the limit", () => {
  assert.deepEqual(searchUploadable(MESHES, "BUCKET a/").map((m) => m.path), ["objects/a/bucket_a.cgf", "objects/a/bucket_b.cgf", "objects/a/bucket_c.cgf"]);
  assert.equal(searchUploadable(MESHES, "", 2).length, 2);
});
