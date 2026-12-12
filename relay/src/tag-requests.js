// The relay's tag requests: GET /tags, POST /tags and the owner's POST /admin/tags. index.js wires them to the Worker.
import { cleanTagName, INVALID_TAG_NAME, protectedTag, protectedTagMessage } from "../../js/tags.js";
import { meshPathsAt } from "./github.js";
import { dayOf, ipOf, Refusal, sameText } from "./http.js";
import { recordFailedPasscode, tooManyFailures } from "./limits.js";
import { clientKey, forgetOldCounts, isFirstOfDay, takeTagAddition } from "./tag-limits.js";
import { addMeshTag, deleteTag, existingTag, hasMeshTag, mergeTags, readTags, removeMeshTag, renameTag, replaceAll } from "./tags-db.js";

const TAGS_TTL = 30_000;
const MESHES_TTL = 10 * 60_000;
const MAX_TAG_BODY = 4 * 1024;
const MAX_ADMIN_BODY = 2 * 1024 * 1024; // a "replace" carries every mesh's tags

// module level, so they survive between requests in one Worker instance
let tagsCache = null; // { at, value }
let meshesCache = null; // { at, paths }

/** Forgets the cached tags (after every write). */
export function clearTagCache() {
  tagsCache = null;
}

/** Forgets the cached tags and mesh paths (for tests). */
export function clearCaches() {
  tagsCache = null;
  meshesCache = null;
}

/** All tags with their mesh counts, and each mesh's tags: { tags, meshes }. Cached for 30 seconds. */
export async function getTags({ db, now = () => Date.now() }) {
  if (tagsCache && now() - tagsCache.at < TAGS_TTL) return tagsCache.value;
  const value = await readTags(db);
  tagsCache = { at: now(), value };
  return value;
}

/** The mesh paths on `main`, cached for 10 minutes. */
async function meshPaths(github, now) {
  if (meshesCache && now() - meshesCache.at < MESHES_TTL) return meshesCache.paths;
  const paths = await meshPathsAt(github, (await github.mainCommit()).sha);
  meshesCache = { at: now(), paths };
  return paths;
}

/** The request body's text, read in chunks and refused with 413 as soon as it passes `maxBytes` (whatever Content-Length says). */
async function readText(request, maxBytes) {
  if (Number(request.headers.get("Content-Length")) > maxBytes) throw new Refusal(413, "The request is too large.");
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Refusal(413, "The request is too large.");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

/** Refuses with 415 a request not sent as application/json. Other sites cannot send that without a CORS preflight, which they fail. */
function requireJson(request) {
  const type = (request.headers.get("Content-Type") ?? "").split(";")[0].trim().toLowerCase();
  if (type !== "application/json") throw new Refusal(415, "Send JSON.");
}

/** The request's JSON body as an object, at most `maxBytes` long, or a Refusal (413 too large, 400 not a JSON object). */
export async function readJsonBody(request, maxBytes) {
  const text = await readText(request, maxBytes);
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Refusal(400, "Send the request as JSON.");
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) throw new Refusal(400, "Send the request as a JSON object.");
  return body;
}

/** Refuses with 403 a protected tag name (see protectedTag): the catalogue sets those from data/meshes.json. */
function refuseProtected(name) {
  const reserved = typeof name === "string" ? protectedTag(name.trim()) : undefined;
  if (reserved) throw new Refusal(403, protectedTagMessage(reserved));
}

/** Adds a tag to a mesh; returns the mesh's tags, or throws a Refusal. */
export async function postTag(request, { db, github, now = () => Date.now() }) {
  const ip = ipOf(request);
  const day = dayOf(now());
  requireJson(request);
  const body = await readJsonBody(request, MAX_TAG_BODY);
  const name = cleanTagName(body.tag);
  if (name === null) throw new Refusal(400, INVALID_TAG_NAME);
  refuseProtected(name);
  const mesh = String(body.mesh ?? "").toLowerCase();
  if (!(await meshPaths(github, now)).has(mesh)) throw new Refusal(400, `Unknown mesh: ${mesh.slice(0, 200)}`);

  const stored = await existingTag(db, name);
  if (!(await hasMeshTag(db, mesh, name))) {
    const limit = await takeTagAddition(db, ip, day, stored === null);
    if (limit) throw new Refusal(429, limit);
    try {
      if (await isFirstOfDay(db, day)) await forgetOldCounts(db, day);
    } catch (error) {
      console.error(error); // housekeeping only: the tag is still stored
    }
  }
  const { tags, added, created } = await addMeshTag(db, mesh, name, now());
  if (added || created) clearTagCache();
  return { tags };
}

/** A required string field of an admin request. */
function field(body, name) {
  if (typeof body[name] !== "string" || body[name] === "") throw new Refusal(400, `The request needs "${name}" as text.`);
  return body[name];
}

/** The admin actions, each taking the request body and returning the answer. They clear the tag cache themselves when they write. */
const ACTIONS = {
  list: (db) => readTags(db),
  async remove(db, body) {
    return { removed: await removeMeshTag(db, field(body, "mesh").toLowerCase(), field(body, "tag")) };
  },
  async delete(db, body) {
    return { meshes: await deleteTag(db, field(body, "tag")) };
  },
  async merge(db, body) {
    refuseProtected(field(body, "into"));
    return { meshes: await mergeTags(db, field(body, "from"), field(body, "into")) };
  },
  async rename(db, body) {
    const name = field(body, "name");
    refuseProtected(name);
    await renameTag(db, field(body, "tag"), name);
    return { name: cleanTagName(name) };
  },
  async replace(db, body, now) {
    const { meshes } = body;
    const valid = meshes !== null && typeof meshes === "object" && !Array.isArray(meshes)
      && Object.values(meshes).every((list) => Array.isArray(list) && list.every((tag) => typeof tag === "string"));
    if (!valid) throw new Refusal(400, 'The request needs "meshes" as an object of tag lists.');
    const lowered = {};
    for (const [mesh, list] of Object.entries(meshes)) lowered[mesh.toLowerCase()] = [...(lowered[mesh.toLowerCase()] ?? []), ...list];
    await replaceAll(db, lowered, now());
    return { meshes: Object.keys(lowered).length };
  },
};

/** The store's errors for a tag that does not exist, a clash or a bad name, as refusals; anything else is rethrown. */
function refusalFor(error) {
  if (/^No such tag/.test(error.message)) return new Refusal(404, error.message);
  if (/^(Not a valid tag name|Tag already exists|Cannot merge)/.test(error.message)) return new Refusal(400, error.message);
  return error;
}

/** The owner's tag edits, behind the admin passcode; returns the action's answer or throws a Refusal. */
export async function adminTags(request, { db, kv, adminPasscode, now = () => Date.now() }) {
  const ip = clientKey(ipOf(request));
  const day = dayOf(now());
  if (!adminPasscode) throw new Refusal(403, "Admin edits are not set up on this relay.");
  if (await tooManyFailures(kv, ip, day)) throw new Refusal(429, "Too many wrong passcodes today. Try again tomorrow.");
  requireJson(request);
  const body = await readJsonBody(request, MAX_ADMIN_BODY);
  if (typeof body.passcode !== "string" || !(await sameText(body.passcode, adminPasscode))) {
    await recordFailedPasscode(kv, ip, day);
    throw new Refusal(403, "Wrong passcode.");
  }
  if (typeof body.action !== "string") throw new Refusal(400, `The request needs an "action": ${Object.keys(ACTIONS).join(", ")}.`);
  if (!Object.hasOwn(ACTIONS, body.action)) throw new Refusal(400, `Unknown action: ${body.action}. Use ${Object.keys(ACTIONS).join(", ")}.`);
  try {
    const answer = await ACTIONS[body.action](db, body, now);
    if (body.action !== "list") clearTagCache();
    return answer;
  } catch (error) {
    throw error instanceof Refusal ? error : refusalFor(error);
  }
}
