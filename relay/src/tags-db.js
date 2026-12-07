// The shared tag store on D1: reading tags, adding a tag to a mesh, and the admin edits.
// Tags are matched by key (the name lowercased in JS, so any alphabet works); the first spelling used is displayed.
import { cleanTagName } from "../../js/tags.js";

/** The cleaned name, or an Error when it is not a valid tag name. */
function validName(raw) {
  const name = cleanTagName(raw);
  if (name === null) throw new Error("Not a valid tag name");
  return name;
}

/** The matching key of a valid tag name. */
function keyOf(name) {
  return name.toLowerCase();
}

/** The stored spelling of a tag, or null when there is no such tag (or the name is not valid). */
export async function existingTag(db, name) {
  const clean = cleanTagName(name);
  if (clean === null) return null;
  const row = await db.prepare("SELECT name FROM tags WHERE key = ?").bind(keyOf(clean)).first();
  return row ? row.name : null;
}

/** True when the mesh already has the tag (false for a name that is not valid). */
export async function hasMeshTag(db, mesh, name) {
  const clean = cleanTagName(name);
  if (clean === null) return false;
  return (await db.prepare("SELECT 1 AS found FROM mesh_tags WHERE mesh = ? AND tag_key = ?").bind(mesh, keyOf(clean)).first()) !== null;
}

/** The key of a tag that must exist; throws otherwise. */
async function requireKey(db, raw) {
  const key = keyOf(validName(raw));
  const row = await db.prepare("SELECT key FROM tags WHERE key = ?").bind(key).first();
  if (row === null) throw new Error(`No such tag: ${raw}`);
  return key;
}

/** All tags with their mesh counts (0 when unused), and each mesh's sorted tag list. */
export async function readTags(db) {
  const [counts, pairs] = await db.batch([
    db.prepare("SELECT tags.name AS name, COUNT(mesh_tags.mesh) AS n FROM tags LEFT JOIN mesh_tags ON mesh_tags.tag_key = tags.key GROUP BY tags.key"),
    db.prepare("SELECT mesh_tags.mesh AS mesh, tags.name AS name FROM mesh_tags JOIN tags ON tags.key = mesh_tags.tag_key ORDER BY tags.key"),
  ]);
  const tags = {};
  for (const { name, n } of counts.results) tags[name] = n;
  const meshes = {};
  for (const { mesh, name } of pairs.results) (meshes[mesh] ??= []).push(name);
  return { tags, meshes };
}

/** Adds a tag to a mesh, creating the tag if new. Returns the mesh's tags and whether the tag/pair was new. */
export async function addMeshTag(db, mesh, rawName, now) {
  const name = validName(rawName);
  const key = keyOf(name);
  const [createdTag, addedPair] = await db.batch([
    db.prepare("INSERT OR IGNORE INTO tags (key, name, created_at) VALUES (?, ?, ?)").bind(key, name, now),
    db.prepare("INSERT OR IGNORE INTO mesh_tags (mesh, tag_key, added_at) VALUES (?, ?, ?)").bind(mesh, key, now),
  ]);
  const rows = await db.prepare(
    "SELECT tags.name AS name FROM mesh_tags JOIN tags ON tags.key = mesh_tags.tag_key WHERE mesh_tags.mesh = ? ORDER BY tags.key",
  ).bind(mesh).all();
  return {
    tags: rows.results.map((row) => row.name),
    created: createdTag.meta.changes > 0,
    added: addedPair.meta.changes > 0,
  };
}

/** Removes one tag from one mesh (the tag itself stays). True when the mesh had it. */
export async function removeMeshTag(db, mesh, rawName) {
  const result = await db.prepare("DELETE FROM mesh_tags WHERE mesh = ? AND tag_key = ?").bind(mesh, keyOf(validName(rawName))).run();
  return result.meta.changes > 0;
}

/** Number of meshes carrying a tag. */
async function meshCount(db, key) {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM mesh_tags WHERE tag_key = ?").bind(key).first();
  return row.n;
}

/** Deletes a tag and removes it from every mesh. Returns how many meshes had it. */
export async function deleteTag(db, rawName) {
  const key = await requireKey(db, rawName);
  const affected = await meshCount(db, key);
  await db.batch([
    db.prepare("DELETE FROM mesh_tags WHERE tag_key = ?").bind(key),
    db.prepare("DELETE FROM tags WHERE key = ?").bind(key),
  ]);
  return affected;
}

/** Moves every mesh of tag `from` onto tag `into`, then deletes `from`. Returns how many meshes had `from`. */
export async function mergeTags(db, from, into) {
  const source = await requireKey(db, from);
  const target = await requireKey(db, into);
  if (source === target) throw new Error("Cannot merge a tag into itself");
  const affected = await meshCount(db, source);
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO mesh_tags (mesh, tag_key, added_at) SELECT mesh, ?, added_at FROM mesh_tags WHERE tag_key = ?").bind(target, source),
    db.prepare("DELETE FROM mesh_tags WHERE tag_key = ?").bind(source),
    db.prepare("DELETE FROM tags WHERE key = ?").bind(source),
  ]);
  return affected;
}

/** Renames a tag (or only changes its capitals). Throws when the new name is another existing tag. */
export async function renameTag(db, rawName, rawNewName) {
  const key = await requireKey(db, rawName);
  const newName = validName(rawNewName);
  const newKey = keyOf(newName);
  if (newKey !== key && (await existingTag(db, newName)) !== null) throw new Error(`Tag already exists: ${newName}`);
  await db.batch([
    db.prepare("PRAGMA defer_foreign_keys = ON"),
    db.prepare("UPDATE tags SET key = ?, name = ? WHERE key = ?").bind(newKey, newName, key),
    db.prepare("UPDATE mesh_tags SET tag_key = ? WHERE tag_key = ?").bind(newKey, key),
  ]);
}

/** Replaces the whole store with `byMesh` ({mesh: [tag names]}), in a fixed number of statements however large it is. */
export async function replaceAll(db, byMesh, now) {
  const names = new Map(); // key -> first spelling seen
  const pairs = new Map(); // "mesh\n key" -> pair, so repeats collapse
  for (const [mesh, list] of Object.entries(byMesh)) {
    for (const raw of list) {
      const name = validName(raw);
      const key = keyOf(name);
      if (!names.has(key)) names.set(key, name);
      pairs.set(`${mesh}\n${key}`, { mesh, key });
    }
  }
  const tagRows = JSON.stringify([...names].map(([key, name]) => ({ key, name })));
  const pairRows = JSON.stringify([...pairs.values()]);
  await db.batch([
    db.prepare("DELETE FROM mesh_tags"),
    db.prepare("DELETE FROM tags"),
    db.prepare("INSERT INTO tags (key, name, created_at) SELECT json_extract(value, '$.key'), json_extract(value, '$.name'), ? FROM json_each(?)").bind(now, tagRows),
    db.prepare("INSERT INTO mesh_tags (mesh, tag_key, added_at) SELECT json_extract(value, '$.mesh'), json_extract(value, '$.key'), ? FROM json_each(?)").bind(now, pairRows),
  ]);
}
