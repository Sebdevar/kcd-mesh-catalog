import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../../relay/src/index.js";
import { Refusal } from "../../relay/src/http.js";
import { adminTags, clearCaches, getTags, postTag } from "../../relay/src/tag-requests.js";
import { TAG_ADDS_PER_IP } from "../../relay/src/tag-limits.js";
import { fakeD1, fakeKv } from "./fakes.js";

const KNOWN = "objects/manmade/barrels/barrel_a.cgf";
const OTHER = "objects/manmade/barrels/barrel_b.cgf";
const NOW = Date.parse("2026-12-06T12:00:00Z");
const now = () => NOW;
const JSON_TYPE = { "Content-Type": "application/json" };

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
  headers: { ...JSON_TYPE, "CF-Connecting-IP": ip },
});
const admin = (body, ip = "1.2.3.4") => new Request("https://relay.example/admin/tags", {
  method: "POST",
  body: JSON.stringify(body),
  headers: { ...JSON_TYPE, "CF-Connecting-IP": ip },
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
  await rejects(adminTags(new Request("https://x/", { method: "POST", body: "nope", headers: JSON_TYPE }), { db, kv, adminPasscode: "secret", now }), 400, /JSON/);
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

test("the 201st addition from one IP is a 429 and writes nothing (counts set to the limit)", async () => {
  const db = fakeD1();
  const github = fakeGitHub();
  for (let i = 0; i < TAG_ADDS_PER_IP; i++) await db.prepare("INSERT INTO tag_counts (key, n) VALUES ('add:1.2.3.4:2026-12-06', 1) ON CONFLICT(key) DO UPDATE SET n = n + 1").run();
  await rejects(postTag(post({ mesh: KNOWN, tag: "t" }), { db, github, now }), 429, /200/);
  assert.deepEqual((await getTags({ db, now })).meshes, {});
});

test("a request without CF-Connecting-IP works and is limited under \"unknown\"", async () => {
  const db = fakeD1();
  const github = fakeGitHub();
  const bare = new Request("https://relay.example/tags", { method: "POST", body: JSON.stringify({ mesh: KNOWN, tag: "fence" }), headers: JSON_TYPE });
  assert.deepEqual(await postTag(bare, { db, github, now }), { tags: ["fence"] });
  const row = await db.prepare("SELECT n FROM tag_counts WHERE key = ?").bind("add:unknown:2026-12-06").first();
  assert.equal(row.n, 1);
});

test("old counts are cleared on the first addition of a day only", async () => {
  const db = fakeD1();
  const github = fakeGitHub();
  let deletes = 0;
  const spy = { ...db, prepare: (sql) => { if (/DELETE FROM tag_counts/.test(sql)) deletes++; return db.prepare(sql); }, batch: (s) => db.batch(s) };
  await postTag(post({ mesh: KNOWN, tag: "a" }), { db: spy, github, now });
  await postTag(post({ mesh: KNOWN, tag: "b" }), { db: spy, github, now });
  assert.equal(deletes, 1);
});

test("a failure while clearing old counts does not fail the addition", async () => {
  const db = fakeD1();
  const github = fakeGitHub();
  const broken = { ...db, prepare: (sql) => { if (/DELETE FROM tag_counts/.test(sql)) throw new Error("boom"); return db.prepare(sql); }, batch: (s) => db.batch(s) };
  const log = console.error;
  console.error = () => {};
  try {
    assert.deepEqual(await postTag(post({ mesh: KNOWN, tag: "a" }), { db: broken, github, now }), { tags: ["a"] });
  } finally {
    console.error = log;
  }
});

test("requests over the body limits are refused with 413 before reading", async () => {
  const db = fakeD1();
  const big = (n) => ({ ...JSON_TYPE, "Content-Length": String(n) });
  await rejects(postTag(new Request("https://x/", { method: "POST", body: "{}", headers: big(4097) }), { db, github: fakeGitHub(), now }), 413, /large/);
  await rejects(adminTags(new Request("https://x/", { method: "POST", body: "{}", headers: big(2 * 1024 * 1024 + 1) }), { db, kv: fakeKv(), adminPasscode: "secret", now }), 413, /large/);
});

test("the unknown-mesh message echoes at most 200 characters", async () => {
  const error = await postTag(post({ mesh: "x".repeat(3000), tag: "a" }), { db: fakeD1(), github: fakeGitHub(), now }).catch((e) => e);
  assert.equal(error.status, 400);
  assert.ok(error.message.length < 230);
});

test("wrong admin passcodes from many addresses never lock the owner out", async () => {
  const { db, kv } = await seeded();
  for (let i = 0; i < 40; i++) await rejects(run({ db, kv }, { passcode: "nope", action: "list" }, `10.0.0.${i}`), 403, /passcode/i);
  assert.equal((await run({ db, kv }, { passcode: "secret", action: "list" }, "10.9.9.9")).tags.fence, 1);
  assert.ok(![...kv.values.keys()].some((key) => key.startsWith("fail:admin:")));
});

test("wrong admin passcodes are counted per IPv6 /64", async () => {
  const { db, kv } = await seeded();
  for (let i = 0; i < 10; i++) await rejects(run({ db, kv }, { passcode: "nope", action: "list" }, `2001:db8:1:2::${i + 1}`), 403, /passcode/i);
  await rejects(run({ db, kv }, { passcode: "secret", action: "list" }, "2001:db8:1:2:9::9"), 429, /Too many/);
});

test("admin replace lowercases mesh paths", async () => {
  const { db, kv } = await seeded();
  await run({ db, kv }, { passcode: "secret", action: "replace", meshes: { "Objects/A.cgf": ["a"] } });
  assert.deepEqual((await run({ db, kv }, { passcode: "secret", action: "list" })).meshes, { "objects/a.cgf": ["a"] });
});

test("POST /tags through the Worker carries the CORS origin header", async () => {
  const e = env({ REPO: "owner/catalog" });
  const request = new Request("https://relay.example/tags", { method: "POST", body: "nope", headers: { ...JSON_TYPE, Origin: "https://sebdevar.github.io" } });
  const response = await worker.fetch(request, e);
  assert.equal(response.status, 400);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://sebdevar.github.io");
});

const streamed = (text) => new Request("https://x/", {
  method: "POST",
  body: new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(text)); c.close(); } }),
  duplex: "half",
  headers: { ...JSON_TYPE, "CF-Connecting-IP": "1.2.3.4" },
});

test("the body limit holds without a Content-Length header, or with a bad one", async () => {
  const db = fakeD1();
  const padded = JSON.stringify({ mesh: KNOWN, tag: "fence", pad: "x".repeat(5000) });
  await rejects(postTag(streamed(padded), { db, github: fakeGitHub(), now }), 413, /large/);
  await rejects(postTag(new Request("https://x/", { method: "POST", body: padded, headers: { ...JSON_TYPE, "Content-Length": "abc" } }), { db, github: fakeGitHub(), now }), 413, /large/);
  await rejects(adminTags(streamed(JSON.stringify({ passcode: "x", pad: "x".repeat(2 * 1024 * 1024) })), { db, kv: fakeKv(), adminPasscode: "secret", now }), 413, /large/);
});

test("a small body without a Content-Length header still works, and an empty body is a 400", async () => {
  const db = fakeD1();
  assert.deepEqual(await postTag(streamed(JSON.stringify({ mesh: KNOWN, tag: "fence" })), { db, github: fakeGitHub(), now }), { tags: ["fence"] });
  await rejects(postTag(streamed(""), { db, github: fakeGitHub(), now }), 400, /JSON/);
  await rejects(postTag(new Request("https://x/", { method: "POST", headers: JSON_TYPE }), { db, github: fakeGitHub(), now }), 400, /JSON/);
});

const typed = (url, type, body = JSON.stringify({ mesh: KNOWN, tag: "fence" })) => new Request(url, {
  method: "POST",
  body,
  headers: type ? { "Content-Type": type, "CF-Connecting-IP": "1.2.3.4" } : { "CF-Connecting-IP": "1.2.3.4" },
});

test("postTag and adminTags refuse a body that is not sent as JSON with 415", async () => {
  const db = fakeD1();
  const kv = fakeKv();
  for (const type of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x", null]) {
    await rejects(postTag(typed("https://x/tags", type), { db, github: fakeGitHub(), now }), 415, /^Send JSON\.$/);
    await rejects(adminTags(typed("https://x/admin/tags", type, JSON.stringify({ passcode: "nope", action: "list" })), { db, kv, adminPasscode: "secret", now }), 415, /^Send JSON\.$/);
  }
  assert.equal(kv.values.size, 0, "a refused type is not a wrong passcode");
  assert.deepEqual(await postTag(typed("https://x/tags", "application/json; charset=utf-8"), { db, github: fakeGitHub(), now }), { tags: ["fence"] });
});

const viaWorker = (path, origin, body) => worker.fetch(new Request(`https://relay.example${path}`, {
  method: "POST",
  body,
  headers: origin ? { ...JSON_TYPE, Origin: origin } : JSON_TYPE,
}), env());

test("POST /tags and /admin/tags refuse a foreign Origin with 403", async () => {
  for (const path of ["/tags", "/admin/tags"]) {
    for (const origin of ["https://elsewhere.example", "null"]) {
      const response = await viaWorker(path, origin, JSON.stringify({ passcode: "secret", action: "list", mesh: KNOWN, tag: "fence" }));
      assert.equal(response.status, 403, `${path} from ${origin}`);
      assert.match((await response.json()).error, /site/);
      assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
    }
  }
});

test("POST /tags and /admin/tags accept an allowed Origin and no Origin at all", async () => {
  for (const origin of ["https://sebdevar.github.io", null]) {
    assert.equal((await viaWorker("/tags", origin, "not json")).status, 400, "past the origin check, refused for the body");
    const admin = await viaWorker("/admin/tags", origin, JSON.stringify({ passcode: "secret", action: "list" }));
    assert.equal(admin.status, 200);
    assert.deepEqual(await admin.json(), { tags: {}, meshes: {} });
  }
});

test("postTag refuses the protected Variants tag in any spelling, and stores nothing", async () => {
  const db = fakeD1();
  const github = fakeGitHub();
  for (const tag of ["Variants", "variants", " VARIANT "]) {
    await rejects(postTag(post({ mesh: KNOWN, tag }), { db, github, now }), 403, /Variants is set by the catalogue/);
  }
  assert.deepEqual((await getTags({ db, now })).tags, {});
});

test("the owner cannot rename or merge a tag into Variants either", async () => {
  const db = fakeD1();
  const kv = fakeKv();
  await postTag(post({ mesh: KNOWN, tag: "wall" }), { db, github: fakeGitHub(), now });
  await rejects(run({ db, kv }, { passcode: "secret", action: "rename", tag: "wall", name: "Variant" }), 403, /set by the catalogue/);
  await rejects(run({ db, kv }, { passcode: "secret", action: "merge", from: "wall", into: "variants" }), 403, /set by the catalogue/);
  assert.deepEqual((await getTags({ db, now })).meshes, { [KNOWN]: ["wall"] });
});
