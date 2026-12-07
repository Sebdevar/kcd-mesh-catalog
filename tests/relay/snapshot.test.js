import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import worker from "../../relay/src/index.js";
import { GitHub } from "../../relay/src/github.js";
import { addMeshTag } from "../../relay/src/tags-db.js";
import { runSnapshot, snapshotOf, snapshotText } from "../../relay/src/snapshot.js";
import { fakeD1 } from "./fakes.js";

const REPO = "owner/catalog";
const A = "objects/manmade/barrels/barrel_a.cgf";
const B = "objects/manmade/barrels/barrel_b.cgf";
const KEY = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs1", format: "pem" });
const NOW = Date.parse("2026-12-06T12:00:00Z");
const TAGS_ROUTE = `GET /repos/${REPO}/contents/data/tags.json?ref=main-sha`;
const PULLS_ROUTE = `GET /repos/${REPO}/pulls?state=open&head=owner:tags/snapshot`;
const BRANCH_TAGS_ROUTE = `GET /repos/${REPO}/contents/data/tags.json?ref=tags/snapshot`;

/** A stand-in for api.github.com that records every call and answers from `routes` ("METHOD /path" -> answer). */
function fakeGitHub(overrides = {}) {
  const calls = [];
  const routes = {
    "POST /app/installations/7/access_tokens": { token: "installation-token", expires_at: "2026-12-06T13:00:00Z" },
    [`GET /repos/${REPO}/git/ref/heads/main`]: { object: { sha: "main-sha" } },
    [`GET /repos/${REPO}/git/commits/main-sha`]: { sha: "main-sha", tree: { sha: "main-tree" } },
    [`GET /repos/${REPO}/contents/data/meshes.json?ref=main-sha`]: JSON.stringify([{ path: A }, { path: B }]),
    [TAGS_ROUTE]: "{}",
    [PULLS_ROUTE]: [],
    [BRANCH_TAGS_ROUTE]: "{}\n",
    [`POST /repos/${REPO}/git/blobs`]: { sha: "blob-1" },
    [`POST /repos/${REPO}/git/trees`]: { sha: "new-tree" },
    [`POST /repos/${REPO}/git/commits`]: { sha: "new-commit" },
    [`DELETE /repos/${REPO}/git/refs/heads/tags/snapshot`]: null,
    [`POST /repos/${REPO}/git/refs`]: { ref: "refs/heads/tags/snapshot" },
    [`PATCH /repos/${REPO}/git/refs/heads/tags/snapshot`]: { ref: "refs/heads/tags/snapshot" },
    [`POST /repos/${REPO}/pulls`]: { html_url: "https://github.com/owner/catalog/pull/12" },
    ...overrides,
  };
  const fetch = async (url, init) => {
    const route = `${init.method} ${url.replace("https://api.github.com", "")}`;
    calls.push({ route, body: init.body ? JSON.parse(init.body) : undefined });
    const answer = routes[route];
    if (answer === undefined) throw new Error(`unexpected call ${route}`);
    if (answer?.status) return new Response(answer.text, { status: answer.status });
    if (answer === null) return new Response(null, { status: 204 });
    return new Response(typeof answer === "string" ? answer : JSON.stringify(answer), { status: 200 });
  };
  const github = new GitHub({ appId: "1", privateKey: KEY, installationId: "7", repo: REPO, fetch, now: () => NOW });
  return { calls, github, wrote: () => calls.filter((c) => c.route.startsWith("POST /repos/") || c.route.startsWith("PATCH ") || c.route.startsWith("DELETE ")) };
}

async function dbWith(...pairs) {
  const db = fakeD1();
  for (const [mesh, tag] of pairs) await addMeshTag(db, mesh, tag, NOW);
  return db;
}

test("snapshotOf keeps known meshes with tags, sorts keys and tags case-insensitively", () => {
  const meshes = { [B]: ["decal", "Fence", "Commonly Used"], [A]: ["x"], "objects/gone.cgf": ["y"], "objects/empty.cgf": [] };
  const known = new Set([A, B, "objects/empty.cgf"]);
  const snapshot = snapshotOf(meshes, known);
  assert.deepEqual(snapshot, { [A]: ["x"], [B]: ["Commonly Used", "decal", "Fence"] });
  assert.deepEqual(Object.keys(snapshot), [A, B]);
  assert.equal(snapshotText({ a: ["b"] }), '{\n  "a": [\n    "b"\n  ]\n}\n');
});

test("runSnapshot does nothing when the tags match main", async () => {
  const db = await dbWith([A, "Fence"]);
  const { github, wrote } = fakeGitHub({ [TAGS_ROUTE]: JSON.stringify({ [A]: ["Fence"] }) });
  assert.equal(await runSnapshot({ db, github, now: NOW }), "unchanged");
  assert.deepEqual(wrote(), []);
});

test("a missing tags.json counts as empty, so no tags means unchanged", async () => {
  const { github } = fakeGitHub({ [TAGS_ROUTE]: { status: 404, text: "Not Found" } });
  assert.equal(await runSnapshot({ db: fakeD1(), github, now: NOW }), "unchanged");
  const second = fakeGitHub({ [TAGS_ROUTE]: { status: 404, text: "Not Found" } });
  assert.equal(await runSnapshot({ db: await dbWith([A, "Fence"]), github: second.github, now: NOW }), "opened");
});

test("another GitHub error while reading tags.json propagates", async () => {
  const { github } = fakeGitHub({ [TAGS_ROUTE]: { status: 500, text: "boom" } });
  await assert.rejects(runSnapshot({ db: fakeD1(), github, now: NOW }), { status: 500 });
});

test("a difference commits on tags/snapshot and opens a pull request", async () => {
  const db = await dbWith([A, "Fence"], [A, "decal"], ["objects/unknown.cgf", "Ghost"]);
  const { calls, github } = fakeGitHub();
  assert.equal(await runSnapshot({ db, github, now: NOW }), "opened");
  const call = (route) => calls.find((c) => c.route === route);
  assert.equal(call(`POST /repos/${REPO}/git/blobs`).body.content, snapshotText({ [A]: ["decal", "Fence"] }));
  assert.equal(call(`POST /repos/${REPO}/git/trees`).body.tree[0].path, "data/tags.json");
  assert.deepEqual(call(`POST /repos/${REPO}/git/commits`).body.parents, ["main-sha"]);
  assert.match(call(`POST /repos/${REPO}/git/commits`).body.message, /2026-12-06/);
  assert.deepEqual(call(`POST /repos/${REPO}/git/refs`).body, { ref: "refs/heads/tags/snapshot", sha: "new-commit" });
  const pull = call(`POST /repos/${REPO}/pulls`).body;
  assert.equal(pull.title, "Tags snapshot");
  assert.equal(pull.head, "tags/snapshot");
  assert.equal(pull.base, "main");
  assert.match(pull.body, /2026-12-06/);
  assert.match(pull.body, /merges by itself/);
  assert.ok(!calls.some((c) => c.route.startsWith("PATCH ")));
});

test("with a pull request already open the branch is moved and no second pull request is opened", async () => {
  const db = await dbWith([A, "Fence"]);
  const { calls, github } = fakeGitHub({ [PULLS_ROUTE]: [{ number: 11, html_url: "https://github.com/owner/catalog/pull/11" }] });
  assert.equal(await runSnapshot({ db, github, now: NOW }), "updated");
  assert.deepEqual(calls.find((c) => c.route.startsWith("PATCH ")).body, { sha: "new-commit", force: true });
  assert.deepEqual(calls.find((c) => c.route === `POST /repos/${REPO}/git/commits`).body.parents, ["main-sha"]);
  assert.ok(!calls.some((c) => c.route === `POST /repos/${REPO}/pulls` || c.route === `POST /repos/${REPO}/git/refs`));
});

test("with a pull request open whose branch already holds the same tags.json, nothing is written", async () => {
  const db = await dbWith([A, "Fence"]);
  const { calls, github, wrote } = fakeGitHub({
    [PULLS_ROUTE]: [{ number: 11, html_url: "https://github.com/owner/catalog/pull/11" }],
    [BRANCH_TAGS_ROUTE]: snapshotText({ [A]: ["Fence"] }),
  });
  assert.equal(await runSnapshot({ db, github, now: NOW }), "unchanged");
  assert.deepEqual(wrote(), []);
  assert.ok(calls.some((c) => c.route === BRANCH_TAGS_ROUTE));
});

test("with a pull request open but its branch gone, the branch is moved to a new commit", async () => {
  const db = await dbWith([A, "Fence"]);
  const { github } = fakeGitHub({
    [PULLS_ROUTE]: [{ number: 11, html_url: "https://github.com/owner/catalog/pull/11" }],
    [BRANCH_TAGS_ROUTE]: { status: 404, text: "Not Found" },
  });
  assert.equal(await runSnapshot({ db, github, now: NOW }), "updated");
});

test("when the tags match main again, a still-open snapshot pull request is closed and its branch deleted", async () => {
  const db = await dbWith([A, "Fence"]);
  const { calls, github } = fakeGitHub({
    [TAGS_ROUTE]: JSON.stringify({ [A]: ["Fence"] }),
    [PULLS_ROUTE]: [{ number: 11, html_url: "https://github.com/owner/catalog/pull/11" }],
    [`PATCH /repos/${REPO}/pulls/11`]: { number: 11 },
  });
  assert.equal(await runSnapshot({ db, github, now: NOW }), "closed");
  assert.deepEqual(calls.find((c) => c.route === `PATCH /repos/${REPO}/pulls/11`).body, { state: "closed" });
  assert.ok(calls.some((c) => c.route === `DELETE /repos/${REPO}/git/refs/heads/tags/snapshot`));
  assert.ok(!calls.some((c) => c.route === `POST /repos/${REPO}/git/commits` || c.route === `POST /repos/${REPO}/pulls`));
});

test("a leftover branch without an open pull request is deleted and recreated", async () => {
  const db = await dbWith([A, "Fence"]);
  const { calls, github } = fakeGitHub();
  assert.equal(await runSnapshot({ db, github, now: NOW }), "opened");
  const routes = calls.map((c) => c.route);
  assert.ok(routes.indexOf(`DELETE /repos/${REPO}/git/refs/heads/tags/snapshot`) < routes.indexOf(`POST /repos/${REPO}/git/refs`));
});

test("scheduled runs the snapshot and forgets old counts, and logs a failure instead of throwing", async () => {
  const db = await dbWith([A, "Fence"]);
  const waits = [];
  const ctx = { waitUntil: (promise) => waits.push(promise) };
  const env = { TAGS_DB: db, APP_ID: "1", APP_PRIVATE_KEY: KEY, INSTALLATION_ID: "7", REPO };
  const realError = console.error;
  const realFetch = globalThis.fetch;
  const logged = [];
  console.error = (...args) => logged.push(args);
  globalThis.fetch = async () => new Response("down", { status: 503 });
  try {
    await worker.scheduled({}, env, ctx);
    assert.equal(waits.length, 1);
    await Promise.all(waits); // must not reject
  } finally {
    console.error = realError;
    globalThis.fetch = realFetch;
  }
  assert.ok(logged.length >= 1);
});

test("scheduled deletes old daily counts and logs nothing when all goes well", async () => {
  const db = fakeD1();
  await db.prepare("INSERT INTO tag_counts (key, n) VALUES (?, 1), (?, 1)").bind("add:all:2020-01-01", `add:all:${new Date().toISOString().slice(0, 10)}`).run();
  const waits = [];
  const env = { TAGS_DB: db, APP_ID: "1", APP_PRIVATE_KEY: KEY, INSTALLATION_ID: "7", REPO };
  const { calls, github } = fakeGitHub({ [TAGS_ROUTE]: "{}" });
  const realError = console.error;
  const realFetch = globalThis.fetch;
  const logged = [];
  console.error = (...args) => logged.push(args);
  globalThis.fetch = (url, init) => github.fetch(url, init);
  try {
    await worker.scheduled({}, env, { waitUntil: (promise) => waits.push(promise) });
    await Promise.all(waits);
  } finally {
    console.error = realError;
    globalThis.fetch = realFetch;
  }
  assert.deepEqual(logged, []);
  assert.ok(calls.length > 0);
  const left = await db.prepare("SELECT key FROM tag_counts").all();
  assert.deepEqual(left.results.map((row) => row.key), [`add:all:${new Date().toISOString().slice(0, 10)}`]);
});
