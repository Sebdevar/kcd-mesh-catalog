import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../../relay/src/index.js";
import { Refusal } from "../../relay/src/relay.js";
import { adminTags, clearCaches, getTags, postTag } from "../../relay/src/tag-requests.js";
import { TAG_ADDS_PER_IP } from "../../relay/src/tag-limits.js";
import { fakeD1, fakeKv } from "./fakes.js";

const KNOWN = "objects/manmade/barrels/barrel_a.cgf";
const OTHER = "objects/manmade/barrels/barrel_b.cgf";
const NOW = Date.parse("2026-12-06T12:00:00Z");
const now = () => NOW;

/** A stand-in for the GitHub class: only the two calls the tag requests make. */
function fakeGitHub() {
  const github = {
    reads: 0,
    async mainCommit() { return { sha: "main-sha", tree: "main-tree" }; },
    async fileText(sha, path) {
      github.reads++;
      assert.equal(path, "data/meshes.json");
      return JSON.stringify([{ path: KNOWN }, { path: OTHER }]);
    },
  };
  return github;
}

const post = (body, ip = "1.2.3.4") => new Request("https://relay.example/tags", {
  method: "POST",
  body: typeof body === "string" ? body : JSON.stringify(body),
  headers: { "CF-Connecting-IP": ip },
});
const admin = (body, ip = "1.2.3.4") => new Request("https://relay.example/admin/tags", {
  method: "POST",
  body: JSON.stringify(body),
  headers: { "CF-Connecting-IP": ip },
});
const rejects = (promise, status, pattern) => assert.rejects(promise, (e) => e instanceof Refusal && e.status === status && pattern.test(e.message));

beforeEach(() => clearCaches());

test("postTag cleans the name and keeps the first spelling for later additions", async () => {
  const db = fakeD1();
  const github = fakeGitHub();
  assert.deepEqual(await postTag(post({ mesh: KNOWN, tag: " fence " }), { db, github, now }), { tags: ["fence"] });
  assert.deepEqual(await postTag(post({ mesh: OTHER, tag: "Fence" }), { db, github, now }), { tags: ["fence"] });
  assert.deepEqual((await getTags({ db, now })).meshes, { [KNOWN]: ["fence"], [OTHER]: ["fence"] });
});

test("postTag refuses an unknown mesh, a bad name and a body that is not JSON", async () => {
  const db = fakeD1();
  const github = fakeGitHub();
  await rejects(postTag(post({ mesh: "objects/nope.cgf", tag: "fence" }), { db, github, now }), 400, /objects\/nope\.cgf/);
  await rejects(postTag(post({ mesh: KNOWN, tag: "Fence,Decal" }), { db, github, now }), 400, /tag name/i);
  await rejects(postTag(post({ mesh: KNOWN }), { db, github, now }), 400, /tag name/i);
  await rejects(postTag(post("not json"), { db, github, now }), 400, /JSON/);
  await rejects(postTag(post("[1]"), { db, github, now }), 400, /JSON/);
  assert.deepEqual((await getTags({ db, now })).tags, {});
});

test("meshes.json is read once and cached for ten minutes", async () => {
  const db = fakeD1();
  const github = fakeGitHub();
  await postTag(post({ mesh: KNOWN, tag: "a" }), { db, github, now });
  await postTag(post({ mesh: KNOWN, tag: "b" }), { db, github, now });
  assert.equal(github.reads, 1);
  await postTag(post({ mesh: KNOWN, tag: "c" }), { db, github, now: () => NOW + 11 * 60_000 });
  assert.equal(github.reads, 2);
});

test("adding a tag the mesh already has does not count toward the limit", async () => {
  const db = fakeD1();
  const github = fakeGitHub();
  for (let i = 0; i < TAG_ADDS_PER_IP + 1; i++) {
    assert.deepEqual(await postTag(post({ mesh: KNOWN, tag: "fence" }), { db, github, now }), { tags: ["fence"] });
  }
});

test("postTag refuses with 429 once the new-tag limit is reached, and writes nothing then", async () => {
  const db = fakeD1();
  const github = fakeGitHub();
  for (let i = 0; i < 20; i++) await postTag(post({ mesh: KNOWN, tag: `tag ${i}` }), { db, github, now });
  await rejects(postTag(post({ mesh: KNOWN, tag: "one more" }), { db, github, now }), 429, /20/);
  assert.equal(Object.keys((await getTags({ db, now })).tags).length, 20);
});

test("getTags is cached for 30 seconds and a write clears the cache", async () => {
  const db = fakeD1();
  const github = fakeGitHub();
  await postTag(post({ mesh: KNOWN, tag: "fence" }), { db, github, now });
  assert.deepEqual((await getTags({ db, now })).tags, { fence: 1 });
  await db.prepare("INSERT INTO tags (key, name, created_at) VALUES ('x', 'x', 0)").run();
  assert.deepEqual((await getTags({ db, now: () => NOW + 10_000 })).tags, { fence: 1 });
  assert.deepEqual((await getTags({ db, now: () => NOW + 31_000 })).tags, { fence: 1, x: 0 });
  await postTag(post({ mesh: OTHER, tag: "fence" }), { db, github, now: () => NOW + 31_000 });
  assert.deepEqual((await getTags({ db, now: () => NOW + 31_000 })).tags, { fence: 2, x: 0 });
});

async function seeded() {
  const db = fakeD1();
  const github = fakeGitHub();
  await postTag(post({ mesh: KNOWN, tag: "fence" }), { db, github, now });
  await postTag(post({ mesh: OTHER, tag: "wall" }), { db, github, now });
  return { db, kv: fakeKv() };
}
const run = (context, body, ip) => adminTags(admin(body, ip), { ...context, adminPasscode: "secret", now });

test("a wrong admin passcode is refused with 403 and recorded; ten failures give 429 before checking", async () => {
  const { db, kv } = await seeded();
  for (let i = 0; i < 10; i++) await rejects(run({ db, kv }, { passcode: "nope", action: "list" }), 403, /passcode/i);
  assert.equal(kv.values.get("fail:1.2.3.4:2026-12-06"), "10");
  await rejects(run({ db, kv }, { passcode: "secret", action: "list" }), 429, /Too many/);
  assert.equal((await run({ db, kv }, { passcode: "secret", action: "list" }, "5.6.7.8")).tags.fence, 1);
});

test("a missing ADMIN_PASSCODE secret refuses every request, even an empty passcode", async () => {
  const { db, kv } = await seeded();
  for (const adminPasscode of [undefined, ""]) {
    await rejects(adminTags(admin({ passcode: "", action: "list" }), { db, kv, adminPasscode, now }), 403, /not set/i);
  }
});

test("admin bodies are validated", async () => {
  const { db, kv } = await seeded();
  await rejects(adminTags(new Request("https://x/", { method: "POST", body: "nope" }), { db, kv, adminPasscode: "secret", now }), 400, /JSON/);
  await rejects(run({ db, kv }, { passcode: "secret" }), 400, /action/);
  await rejects(run({ db, kv }, { passcode: "secret", action: "explode" }), 400, /explode/);
  await rejects(run({ db, kv }, { passcode: "secret", action: "merge", from: "fence" }), 400, /into/);
  await rejects(run({ db, kv }, { passcode: "secret", action: "remove", tag: "fence" }), 400, /mesh/);
  await rejects(run({ db, kv }, { passcode: "secret", action: "replace", meshes: [] }), 400, /meshes/);
  await rejects(run({ db, kv }, { passcode: "secret", action: "replace", meshes: { [KNOWN]: "fence" } }), 400, /meshes/);
});

test("merge answers with the mesh count and getTags reflects it at once", async () => {
  const { db, kv } = await seeded();
  assert.deepEqual((await getTags({ db, now })).tags, { fence: 1, wall: 1 });
  assert.deepEqual(await run({ db, kv }, { passcode: "secret", action: "merge", from: "fence", into: "wall" }), { meshes: 1 });
  assert.deepEqual(await getTags({ db, now }), { tags: { wall: 2 }, meshes: { [KNOWN]: ["wall"], [OTHER]: ["wall"] } });
});

test("remove, delete, rename and replace work and clear the cache", async () => {
  const { db, kv } = await seeded();
  await getTags({ db, now });
  assert.deepEqual(await run({ db, kv }, { passcode: "secret", action: "remove", mesh: KNOWN, tag: "FENCE" }), { removed: true });
  assert.deepEqual((await getTags({ db, now })).tags, { fence: 0, wall: 1 });
  assert.deepEqual(await run({ db, kv }, { passcode: "secret", action: "delete", tag: "fence" }), { meshes: 0 });
  assert.deepEqual(await run({ db, kv }, { passcode: "secret", action: "rename", tag: "wall", name: "Stone wall" }), { name: "Stone wall" });
  assert.deepEqual((await getTags({ db, now })).tags, { "Stone wall": 1 });
  assert.deepEqual(await run({ db, kv }, { passcode: "secret", action: "replace", meshes: { [OTHER]: ["a", "A", "b"] } }), { meshes: 1 });
  assert.deepEqual((await run({ db, kv }, { passcode: "secret", action: "list" })).meshes, { [OTHER]: ["a", "b"] });
});

test("tag errors from the store become readable refusals, not 502s", async () => {
  const { db, kv } = await seeded();
  await rejects(run({ db, kv }, { passcode: "secret", action: "delete", tag: "nothing" }), 404, /nothing/);
  await rejects(run({ db, kv }, { passcode: "secret", action: "merge", from: "nothing", into: "wall" }), 404, /nothing/);
  await rejects(run({ db, kv }, { passcode: "secret", action: "merge", from: "wall", into: "WALL" }), 400, /itself/);
  await rejects(run({ db, kv }, { passcode: "secret", action: "rename", tag: "wall", name: "fence" }), 400, /already exists/);
  await rejects(run({ db, kv }, { passcode: "secret", action: "rename", tag: "wall", name: "a,b" }), 400, /valid/);
  await rejects(run({ db, kv }, { passcode: "secret", action: "replace", meshes: { [KNOWN]: ["a,b"] } }), 400, /valid/);
});

const env = (extra = {}) => ({
  ALLOWED_ORIGINS: "https://sebdevar.github.io", REPO: "owner/catalog", LIMITS: fakeKv(), TAGS_DB: fakeD1(), ADMIN_PASSCODE: "secret", ...extra,
});

test("OPTIONS /tags allows the Content-Type header", async () => {
  const response = await worker.fetch(new Request("https://relay.example/tags", { method: "OPTIONS", headers: { Origin: "https://sebdevar.github.io" } }), env());
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Headers"), "Content-Type");
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://sebdevar.github.io");
});

test("GET /tags answers with the tags and a 30-second Cache-Control", async () => {
  const response = await worker.fetch(new Request("https://relay.example/tags", { headers: { Origin: "https://sebdevar.github.io" } }), env());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "public, max-age=30");
  assert.deepEqual(await response.json(), { tags: {}, meshes: {} });
});

test("POST /admin/tags through the Worker answers a refusal as JSON", async () => {
  const response = await worker.fetch(admin({ passcode: "wrong", action: "list" }), env());
  assert.equal(response.status, 403);
  assert.match((await response.json()).error, /passcode/i);
});
