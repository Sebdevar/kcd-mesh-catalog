// The shared tag store on D1: reading tags, adding a tag to a mesh, and the admin edits.
// Names compare case-insensitively (the schema's NOCASE); the first spelling used is the stored one.
import { cleanTagName } from "../../js/tags.js";

/** The cleaned name, or an Error when it is not a valid tag name. */
function validName(raw) {
  const name = cleanTagName(raw);
  if (name === null) throw new Error("Not a valid tag name");
  return name;
}

/** The stored spelling of a tag, or null when there is no such tag. */
export async function existingTag(db, name) {
  const row = await db.prepare("SELECT name FROM tags WHERE name = ?").bind(name).first();
  return row ? row.name : null;
}

/** The stored spelling of a tag that must exist; throws otherwise. */
async function requireTag(db, raw) {
  const stored = await existingTag(db, validName(raw));
  if (stored === null) throw new Error(`No such tag: ${raw}`);
  return stored;
}

/** All tags with their mesh counts (0 when unused), and each mesh's sorted tag list. */
export async function readTags(db) {
  const counts = await db.prepare(
    "SELECT tags.name AS name, COUNT(mesh_tags.mesh) AS n FROM tags LEFT JOIN mesh_tags ON mesh_tags.tag = tags.name GROUP BY tags.name",
  ).all();
  const pairs = await db.prepare("SELECT mesh, tag FROM mesh_tags ORDER BY tag COLLATE NOCASE, tag").all();
  const tags = {};
  for (const { name, n } of counts.results) tags[name] = n;
  const meshes = {};
  for (const { mesh, tag } of pairs.results) (meshes[mesh] ??= []).push(tag);
  return { tags, meshes };
}

/** Adds a tag to a mesh, creating the tag if new. Returns the mesh's tags and whether the tag/pair was new. */
export async function addMeshTag(db, mesh, rawName, now) {
  const name = validName(rawName);
  const [createdTag, addedPair] = await db.batch([
    db.prepare("INSERT OR IGNORE INTO tags (name, created_at) VALUES (?, ?)").bind(name, now),
    db.prepare("INSERT OR IGNORE INTO mesh_tags (mesh, tag, added_at) SELECT ?, name, ? FROM tags WHERE name = ?").bind(mesh, now, name),
  ]);
  const rows = await db.prepare("SELECT tag FROM mesh_tags WHERE mesh = ? ORDER BY tag COLLATE NOCASE, tag").bind(mesh).all();
  return {
    tags: rows.results.map((row) => row.tag),
    created: createdTag.meta.changes > 0,
    added: addedPair.meta.changes > 0,
  };
}

/** Removes one tag from one mesh (the tag itself stays). True when the mesh had it. */
export async function removeMeshTag(db, mesh, rawName) {
  const result = await db.prepare("DELETE FROM mesh_tags WHERE mesh = ? AND tag = ?").bind(mesh, validName(rawName)).run();
  return result.meta.changes > 0;
}

/** Number of meshes carrying a tag. */
async function meshCount(db, stored) {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM mesh_tags WHERE tag = ?").bind(stored).first();
  return row.n;
}

/** Deletes a tag and removes it from every mesh. Returns how many meshes had it. */
export async function deleteTag(db, rawName) {
  const stored = await requireTag(db, rawName);
  const affected = await meshCount(db, stored);
  await db.batch([
    db.prepare("DELETE FROM mesh_tags WHERE tag = ?").bind(stored),
    db.prepare("DELETE FROM tags WHERE name = ?").bind(stored),
  ]);
  return affected;
}

/** Moves every mesh of tag `from` onto tag `into`, then deletes `from`. Returns how many meshes had `from`. */
export async function mergeTags(db, from, into) {
  const source = await requireTag(db, from);
  const target = await requireTag(db, into);
  if (source.toLowerCase() === target.toLowerCase()) throw new Error("Cannot merge a tag into itself");
  const affected = await meshCount(db, source);
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO mesh_tags (mesh, tag, added_at) SELECT mesh, ?, added_at FROM mesh_tags WHERE tag = ?").bind(target, source),
    db.prepare("DELETE FROM mesh_tags WHERE tag = ?").bind(source),
    db.prepare("DELETE FROM tags WHERE name = ?").bind(source),
  ]);
  return affected;
}

/** Renames a tag (or only changes its capitals). Throws when the new name is another existing tag. */
export async function renameTag(db, rawName, rawNewName) {
  const stored = await requireTag(db, rawName);
  const newName = validName(rawNewName);
  const clash = await existingTag(db, newName);
  if (clash !== null && clash !== stored) throw new Error(`Tag already exists: ${clash}`);
  await db.batch([
    db.prepare("PRAGMA defer_foreign_keys = ON"),
    db.prepare("UPDATE tags SET name = ? WHERE name = ?").bind(newName, stored),
    db.prepare("UPDATE mesh_tags SET tag = ? WHERE tag = ?").bind(newName, stored),
  ]);
}

/** Replaces the whole store with `byMesh` ({mesh: [tag names]}). */
export async function replaceAll(db, byMesh, now) {
  const statements = [db.prepare("DELETE FROM mesh_tags"), db.prepare("DELETE FROM tags")];
  for (const [mesh, names] of Object.entries(byMesh)) {
    for (const raw of names) {
      const name = validName(raw);
      statements.push(
        db.prepare("INSERT OR IGNORE INTO tags (name, created_at) VALUES (?, ?)").bind(name, now),
        db.prepare("INSERT OR IGNORE INTO mesh_tags (mesh, tag, added_at) SELECT ?, name, ? FROM tags WHERE name = ?").bind(mesh, now, name),
      );
    }
  }
  await db.batch(statements);
}
