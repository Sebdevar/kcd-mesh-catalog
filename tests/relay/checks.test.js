import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_PHOTO_BYTES, MAX_PHOTOS, shotsWithUpload, uploadProblem } from "../../relay/src/checks.js";

const MESH = "objects/manmade/barrels/barrel_a.cgf";
const jpeg = (size = 100) => Uint8Array.from({ length: size }, (_, i) => [0xff, 0xd8, 0xff][i] ?? 0);
const base = { meshPath: MESH, photos: [jpeg()], meshPaths: new Set([MESH]), shots: {}, pendingStems: new Set() };
const problem = (changes) => uploadProblem({ ...base, ...changes });

test("limits", () => {
  assert.equal(MAX_PHOTOS, 4);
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
