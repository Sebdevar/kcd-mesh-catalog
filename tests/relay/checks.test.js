import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_PHOTO_BYTES, MAX_PHOTOS, MAX_VARIANT_PHOTOS, shotsWithUpload, uploadBranchStem, uploadProblem } from "../../relay/src/checks.js";

const MESH = "objects/manmade/barrels/barrel_a.cgf";
const jpeg = (size = 100) => Uint8Array.from({ length: size }, (_, i) => [0xff, 0xd8, 0xff][i] ?? 0);
const VARIANT = `${MESH}#barrel_dark`;
const base = { meshPath: MESH, photos: [jpeg()], meshes: new Map([[MESH, ["barrel_dark", "barrel_red"]]]), shots: {}, pendingStems: new Set() };
const problem = (changes) => uploadProblem({ ...base, ...changes });

test("limits", () => {
  assert.equal(MAX_PHOTOS, 4);
  assert.equal(MAX_VARIANT_PHOTOS, 2);
  assert.equal(MAX_PHOTO_BYTES, 500 * 1024);
});

test("a good upload has no problem", () => {
  assert.equal(problem({}), null);
  assert.equal(problem({ photos: [jpeg(), jpeg(), jpeg(), jpeg(MAX_PHOTO_BYTES)] }), null);
});

test("photo count, size and format", () => {
  assert.match(problem({ photos: [] }), /1 to 4 photos/);
  assert.match(problem({ photos: Array(5).fill(jpeg()) }), /1 to 4 photos/);
  assert.match(problem({ photos: [jpeg(MAX_PHOTO_BYTES + 1)] }), /photo 1 is larger than 500 KB/);
  assert.match(problem({ photos: [jpeg(), new Uint8Array([0x89, 0x50, 0x4e, 0x47])] }), /photo 2 is not a JPEG/);
});

test("the mesh must exist, have no entry and no upload waiting", () => {
  assert.match(problem({ meshPath: "objects/nope.cgf" }), /not in the catalogue/);
  assert.match(problem({ shots: { [MESH]: { photos: ["img/x.jpg"] } } }), /already has photos/);
  assert.match(problem({ shots: { [MESH]: { photos: [], blocked: true } } }), /is closed to uploads/);
  assert.match(problem({ shots: { [MESH]: { photos: [], unusable: true } } }), /is closed to uploads/);
  assert.match(problem({ pendingStems: new Set(["manmade__barrels__barrel_a"]) }), /upload waiting/);
});

test("another material: 1 or 2 photos, one of the mesh's materials, no entry and no upload waiting", () => {
  const variant = (changes) => problem({ material: "barrel_dark", ...changes });
  assert.equal(variant({}), null);
  assert.equal(variant({ photos: [jpeg(), jpeg()] }), null);
  assert.equal(variant({ shots: { [MESH]: { photos: ["img/x.jpg"] } } }), null, "the mesh's own photos do not matter");
  assert.equal(variant({ pendingStems: new Set(["manmade__barrels__barrel_a"]) }), null, "nor does an upload of the mesh's own look");
  assert.match(variant({ photos: [jpeg(), jpeg(), jpeg()] }), /1 to 2 photos of another material/);
  assert.match(variant({ material: "barrel_gold" }), /barrel_gold is not one of the other materials of/);
  assert.match(variant({ meshes: new Map([[MESH, []]]) }), /not one of the other materials/);
  assert.match(variant({ meshPath: "objects/nope.cgf" }), /not in the catalogue/);
  assert.match(variant({ shots: { [VARIANT]: { photos: ["img/x.jpg"] } } }), /with the barrel_dark material already has photos/);
  assert.match(variant({ shots: { [VARIANT]: { photos: [] } } }), /with the barrel_dark material is closed to uploads/);
  assert.match(variant({ shots: { [MESH]: { photos: [], blocked: true } } }), /barrel_a.cgf is closed to uploads/);
  assert.match(variant({ shots: { [MESH]: { photos: [], unusable: true } } }), /barrel_a.cgf is closed to uploads/);
  assert.match(variant({ pendingStems: new Set(["manmade__barrels__barrel_a@barrel_dark"]) }), /barrel_dark material already has an upload waiting/);
});

test("upload branches: upload/<stem>, or upload/<stem>@<material>, and only plain git branch names", () => {
  assert.equal(uploadBranchStem(MESH), "manmade__barrels__barrel_a");
  assert.equal(uploadBranchStem(VARIANT), "manmade__barrels__barrel_a@barrel_dark");
  assert.equal(uploadBranchStem("objects/manmade/v1.2/thing.with.dots.cgf#beam-d"), "manmade__v1.2__thing.with.dots@beam-d");
  for (const bad of [`${MESH}#a..b`, `${MESH}#a b`, `${MESH}#a~1`, `${MESH}#a:b`, `${MESH}#x.lock`, `${MESH}#x.`, `${MESH}#a@{b`, "objects/.hidden.cgf"]) {
    assert.equal(uploadBranchStem(bad), null, bad);
  }
  assert.match(problem({ meshes: new Map([[MESH, ["a b"]]]), material: "a b" }), /does not make a branch name/);
});

test("shotsWithUpload adds a sorted entry, written like the Python tools write it", () => {
  const shots = { "objects/z.cgf": { photos: ["img/z.jpg"], v: 1 }, "objects/a.cgf": { photos: [], blocked: true, note: "café" } };
  const text = shotsWithUpload(shots, MESH, 2, 1_800_000_000_123);
  const parsed = JSON.parse(text);
  assert.deepEqual(Object.keys(parsed), ["objects/a.cgf", MESH, "objects/z.cgf"]);
  assert.deepEqual(parsed[MESH], {
    photos: ["img/manmade__barrels__barrel_a.jpg", "img/manmade__barrels__barrel_a__2.jpg"],
    v: 1_800_000_000,
  });
  assert.ok(text.includes('"note": "caf\\u00e9"'), "non-ASCII escaped as Python's json.dumps does");
  assert.ok(text.startsWith('{\n  "objects/a.cgf": {\n    "photos": [],\n'), "indented by 2");
  assert.ok(!text.endsWith("\n"));
});

test("shotsWithUpload adds a variant's entry under mesh#material, with its own photo names", () => {
  const parsed = JSON.parse(shotsWithUpload({ [MESH]: { photos: ["img/manmade__barrels__barrel_a.jpg"], v: 1 } }, VARIANT, 2, 1_800_000_000_000));
  assert.deepEqual(Object.keys(parsed), [MESH, VARIANT]);
  assert.deepEqual(parsed[VARIANT], {
    photos: ["img/manmade__barrels__barrel_a@barrel_dark.jpg", "img/manmade__barrels__barrel_a@barrel_dark__2.jpg"],
    v: 1_800_000_000,
  });
});
