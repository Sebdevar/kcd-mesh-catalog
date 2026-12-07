import assert from "node:assert/strict";
import test from "node:test";
import { addMeshTag, deleteTag, existingTag, hasMeshTag, mergeTags, readTags, removeMeshTag, renameTag, replaceAll } from "../../relay/src/tags-db.js";
import { fakeD1 } from "./fakes.js";

const M = "objects/a/one.cdf";
const M2 = "objects/b/two.cdf";

test("addMeshTag creates a tag, then reuses its stored spelling", async () => {
  const db = fakeD1();
  assert.deepEqual(await addMeshTag(db, M, "Fence", 1), { tags: ["Fence"], created: true, added: true });
  assert.deepEqual(await addMeshTag(db, M2, "fence", 2), { tags: ["Fence"], created: false, added: true });
  assert.deepEqual(await readTags(db), { tags: { Fence: 2 }, meshes: { [M]: ["Fence"], [M2]: ["Fence"] } });
  assert.equal(await existingTag(db, "FENCE"), "Fence");
  assert.equal(await existingTag(db, "Decal"), null);
});

test("adding the same tag to a mesh twice changes nothing", async () => {
  const db = fakeD1();
  await addMeshTag(db, M, "Fence", 1);
  assert.deepEqual(await addMeshTag(db, M, "Fence", 2), { tags: ["Fence"], created: false, added: false });
  assert.deepEqual((await readTags(db)).tags, { Fence: 1 });
});

test("addMeshTag cleans the name and refuses one that is not valid", async () => {
  const db = fakeD1();
  assert.deepEqual((await addMeshTag(db, M, "  Iron   gate ", 1)).tags, ["Iron gate"]);
  await assert.rejects(addMeshTag(db, M, "bad!", 1), Error);
  await assert.rejects(addMeshTag(db, M, 5, 1), Error);
});

test("a mesh's tags are sorted without regard to case", async () => {
  const db = fakeD1();
  for (const name of ["beta", "Alpha", "gamma"]) await addMeshTag(db, M, name, 1);
  assert.deepEqual((await readTags(db)).meshes[M], ["Alpha", "beta", "gamma"]);
});

test("mergeTags folds one tag into another", async () => {
  const db = fakeD1();
  await addMeshTag(db, M, "Fences", 1);
  await addMeshTag(db, M2, "Fences", 1);
  await addMeshTag(db, M, "Fence", 1);
  assert.equal(await mergeTags(db, "Fences", "fence"), 2);
  const { tags, meshes } = await readTags(db);
  assert.deepEqual(tags, { Fence: 2 });
  assert.deepEqual(meshes, { [M]: ["Fence"], [M2]: ["Fence"] });
});

test("mergeTags refuses a missing target and merging a tag into itself", async () => {
  const db = fakeD1();
  await addMeshTag(db, M, "Fence", 1);
  await assert.rejects(mergeTags(db, "Fence", "Decal"), Error);
  await assert.rejects(mergeTags(db, "Fence", "fence"), Error);
});

test("renameTag changes capitals, and refuses another existing tag", async () => {
  const db = fakeD1();
  await addMeshTag(db, M, "fence", 1);
  await addMeshTag(db, M, "Decal", 1);
  await renameTag(db, "fence", "Fence");
  assert.deepEqual(await readTags(db), { tags: { Decal: 1, Fence: 1 }, meshes: { [M]: ["Decal", "Fence"] } });
  await assert.rejects(renameTag(db, "Fence", "Decal"), Error);
  await renameTag(db, "Fence", "Rail");
  assert.deepEqual((await readTags(db)).meshes[M], ["Decal", "Rail"]);
});

test("deleteTag removes the tag from every mesh", async () => {
  const db = fakeD1();
  await addMeshTag(db, M, "Fence", 1);
  await addMeshTag(db, M2, "Fence", 1);
  await addMeshTag(db, M2, "Decal", 1);
  assert.equal(await deleteTag(db, "fence"), 2);
  assert.deepEqual(await readTags(db), { tags: { Decal: 1 }, meshes: { [M2]: ["Decal"] } });
});

test("removeMeshTag removes one pair and keeps the tag", async () => {
  const db = fakeD1();
  await addMeshTag(db, M, "Fence", 1);
  await addMeshTag(db, M2, "Fence", 1);
  assert.equal(await removeMeshTag(db, M, "fence"), true);
  assert.equal(await removeMeshTag(db, M, "fence"), false);
  assert.deepEqual(await readTags(db), { tags: { Fence: 1 }, meshes: { [M2]: ["Fence"] } });
  await removeMeshTag(db, M2, "Fence");
  assert.deepEqual(await readTags(db), { tags: { Fence: 0 }, meshes: {} });
});

test("replaceAll swaps in a whole set of tags", async () => {
  const db = fakeD1();
  await addMeshTag(db, M, "Fence", 1);
  await addMeshTag(db, M2, "Rail", 1);
  await replaceAll(db, { [M]: ["Decal"] }, 5);
  assert.deepEqual(await readTags(db), { tags: { Decal: 1 }, meshes: { [M]: ["Decal"] } });
});

test("replaceAll merges tags that differ only in capitals", async () => {
  const db = fakeD1();
  await replaceAll(db, { [M]: ["Decal", "decal"], [M2]: ["DECAL"] }, 5);
  assert.deepEqual(await readTags(db), { tags: { Decal: 2 }, meshes: { [M]: ["Decal"], [M2]: ["Decal"] } });
});

test("tags are matched across non-ASCII capitals", async () => {
  const db = fakeD1();
  await addMeshTag(db, M, "Řetěz", 1);
  assert.deepEqual(await addMeshTag(db, M2, "řetěz", 2), { tags: ["Řetěz"], created: false, added: true });
  assert.equal(await existingTag(db, "ŘETĚZ"), "Řetěz");
  assert.deepEqual((await readTags(db)).tags, { Řetěz: 2 });
});

test("mergeTags and renameTag work across non-ASCII capitals", async () => {
  const db = fakeD1();
  await addMeshTag(db, M, "Řetězy", 1);
  await addMeshTag(db, M2, "Řetěz", 1);
  assert.equal(await mergeTags(db, "řetězy", "ŘETĚZ"), 1);
  assert.deepEqual((await readTags(db)).meshes, { [M]: ["Řetěz"], [M2]: ["Řetěz"] });
  await assert.rejects(mergeTags(db, "Řetěz", "řetěz"), Error);
  await renameTag(db, "řetěz", "řetěz");
  assert.deepEqual((await readTags(db)).tags, { řetěz: 2 });
});

test("replaceAll uses the same number of statements for any size", async () => {
  const sizes = [];
  for (const count of [1, 500]) {
    const db = fakeD1();
    const batch = db.batch;
    db.batch = (statements) => {
      sizes.push(statements.length);
      return batch(statements);
    };
    const byMesh = Object.fromEntries(Array.from({ length: count }, (_, i) => [`m${i}`, ["Fence", `Tag ${i}`]]));
    await replaceAll(db, byMesh, 5);
    db.batch = batch;
    assert.equal(Object.keys((await readTags(db)).meshes).length, count);
  }
  assert.equal(sizes.length, 2);
  assert.equal(sizes[0], sizes[1]);
});

test("hasMeshTag matches by key and is false for odd names", async () => {
  const db = fakeD1();
  await addMeshTag(db, M, "Fence", 1);
  assert.equal(await hasMeshTag(db, M, " fence "), true);
  assert.equal(await hasMeshTag(db, M2, "fence"), false);
  assert.equal(await hasMeshTag(db, M, "a,b"), false);
});
