import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import worker from "../../relay/src/index.js";
import { GitHub } from "../../relay/src/github.js";
import { cleanName, pending, upload } from "../../relay/src/relay.js";
import { fakeKv } from "./fakes.js";

const REPO = "owner/catalog";
const MESH = "objects/manmade/barrels/barrel_a.cgf";
const OTHER = "objects/manmade/barrels/barrel_b.cgf";
const KEY = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs1", format: "pem" });
const NOW = Date.parse("2026-12-06T12:00:00Z");
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

/** A stand-in for api.github.com that records every call and answers from `routes` ("METHOD /path" -> answer). */
function fakeGitHub(overrides = {}) {
  const calls = [];
  const routes = {
    "POST /app/installations/7/access_tokens": { token: "installation-token", expires_at: "2026-12-06T13:00:00Z" },
    [`GET /repos/${REPO}/git/ref/heads/main`]: { object: { sha: "main-sha" } },
    [`GET /repos/${REPO}/git/commits/main-sha`]: { sha: "main-sha", tree: { sha: "main-tree" } },
    [`GET /repos/${REPO}/contents/data/meshes.json?ref=main-sha`]: JSON.stringify([{ path: MESH, material: "objects/manmade/barrels/barrel_a", materials: ["barrel_dark"] }, { path: OTHER }]),
    [`GET /repos/${REPO}/contents/data/shots.json?ref=main-sha`]: JSON.stringify({ [OTHER]: { photos: ["img/manmade__barrels__barrel_b.jpg"] } }),
    [`GET /repos/${REPO}/pulls?state=open&per_page=100`]: [
      { head: { ref: "upload/manmade__x", repo: { full_name: REPO } } },
      { head: { ref: "upload/manmade__from_a_fork", repo: { full_name: "someone/fork" } } },
      { head: { ref: "photo-cleanup", repo: { full_name: REPO } } },
    ],
    [`DELETE /repos/${REPO}/git/refs/heads/upload/manmade__barrels__barrel_a`]: { status: 422, text: "Reference does not exist" },
    [`POST /repos/${REPO}/git/blobs`]: (body) => ({ sha: `blob-${calls.filter((c) => c.route.endsWith("/blobs")).length}`, body }),
    [`POST /repos/${REPO}/git/trees`]: { sha: "new-tree" },
    [`POST /repos/${REPO}/git/commits`]: { sha: "new-commit" },
    [`POST /repos/${REPO}/git/refs`]: { ref: "refs/heads/upload/x" },
    [`POST /repos/${REPO}/pulls`]: { html_url: "https://github.com/owner/catalog/pull/9" },
    ...overrides,
  };
  const fetch = async (url, init) => {
    const route = `${init.method} ${url.replace("https://api.github.com", "")}`;
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ route, body, headers: init.headers });
    let answer = routes[route];
    if (answer === undefined) throw new Error(`unexpected call ${route}`);
    if (typeof answer === "function") answer = answer(body);
    if (answer?.status) return new Response(answer.text, { status: answer.status });
    return new Response(typeof answer === "string" ? answer : JSON.stringify(answer), { status: 200 });
  };
  return { calls, github: new GitHub({ appId: "1", privateKey: KEY, installationId: "7", repo: REPO, fetch, now: () => NOW }) };
}

function uploadRequest({ passcode = "letmein", mesh = MESH, material, photos = [JPEG, JPEG], name = "Jan of Rattay", ip = "1.2.3.4" } = {}) {
  const form = new FormData();
  form.append("passcode", passcode);
  form.append("mesh", mesh);
  if (material !== undefined) form.append("material", material);
  form.append("name", name);
  photos.forEach((photo, i) => form.append(`photo${i + 1}`, new Blob([photo], { type: "image/jpeg" }), `photo${i + 1}.jpg`));
  return new Request("https://relay.example/upload", { method: "POST", body: form, headers: { "CF-Connecting-IP": ip } });
}

const send = (github, kv, options) => upload(uploadRequest(options), { github, kv, passcode: "letmein", bypassPasscode: "owner-key", now: () => NOW });

test("an upload becomes one commit on a new upload branch and a pull request", async () => {
  const { calls, github } = fakeGitHub();
  const answer = await send(github, fakeKv());
  assert.deepEqual(answer, { pr: "https://github.com/owner/catalog/pull/9" });

  const call = (route) => calls.find((c) => c.route === `${route}`);
  const blobs = calls.filter((c) => c.route.endsWith("/git/blobs"));
  assert.equal(blobs.length, 3);
  assert.deepEqual(blobs[0].body, { content: Buffer.from(JPEG).toString("base64"), encoding: "base64" });
  const shots = JSON.parse(blobs[2].body.content);
  assert.deepEqual(shots[MESH], { photos: ["img/manmade__barrels__barrel_a.jpg", "img/manmade__barrels__barrel_a__2.jpg"], v: NOW / 1000 });
  assert.deepEqual(call(`POST /repos/${REPO}/git/trees`).body, {
    base_tree: "main-tree",
    tree: [
      { path: "img/manmade__barrels__barrel_a.jpg", mode: "100644", type: "blob", sha: "blob-1" },
      { path: "img/manmade__barrels__barrel_a__2.jpg", mode: "100644", type: "blob", sha: "blob-2" },
      { path: "data/shots.json", mode: "100644", type: "blob", sha: "blob-3" },
    ],
  });
  assert.deepEqual(call(`POST /repos/${REPO}/git/commits`).body, { message: `Photos for ${MESH}`, tree: "new-tree", parents: ["main-sha"] });
  assert.deepEqual(call(`POST /repos/${REPO}/git/refs`).body, { ref: "refs/heads/upload/manmade__barrels__barrel_a", sha: "new-commit" });
  const pull = call(`POST /repos/${REPO}/pulls`).body;
  assert.equal(pull.head, "upload/manmade__barrels__barrel_a");
  assert.equal(pull.base, "main");
  assert.match(pull.body, /by Jan of Rattay/);
  assert.equal(calls.find((c) => c.route.includes("/repos/")).headers.Authorization, "Bearer installation-token");
});

test("photos of another material go under mesh#material, named stem@material, on upload/<stem>@<material>", async () => {
  const { calls, github } = fakeGitHub();
  const answer = await send(github, fakeKv(), { material: "Barrel_Dark" });
  assert.deepEqual(answer, { pr: "https://github.com/owner/catalog/pull/9" });

  const call = (route) => calls.find((c) => c.route === route);
  const blobs = calls.filter((c) => c.route.endsWith("/git/blobs"));
  const shots = JSON.parse(blobs[2].body.content);
  const variant = `${MESH}#barrel_dark`;
  const photos = ["img/manmade__barrels__barrel_a@barrel_dark.jpg", "img/manmade__barrels__barrel_a@barrel_dark__2.jpg"];
  assert.deepEqual(shots[variant], { photos, v: NOW / 1000 });
  assert.equal(shots[MESH], undefined, "the mesh's own entry is left alone");
  assert.deepEqual(call(`POST /repos/${REPO}/git/trees`).body.tree.map((entry) => entry.path), [...photos, "data/shots.json"]);
  assert.equal(call(`POST /repos/${REPO}/git/commits`).body.message, `Photos for ${MESH} with the barrel_dark material`);
  assert.deepEqual(call(`POST /repos/${REPO}/git/refs`).body, { ref: "refs/heads/upload/manmade__barrels__barrel_a@barrel_dark", sha: "new-commit" });
  const pull = call(`POST /repos/${REPO}/pulls`).body;
  assert.equal(pull.head, "upload/manmade__barrels__barrel_a@barrel_dark");
  assert.match(pull.body, /^2 photos for `objects\/manmade\/barrels\/barrel_a.cgf` with the `barrel_dark` material, sent from the upload page by Jan of Rattay\./);
});

test("photos of another material: refused for an unknown material, 3 photos, or an upload waiting; nothing is created", async () => {
  const cases = [
    [{ material: "barrel_gold" }, {}, { status: 400, message: /barrel_gold is not one of the other materials/ }],
    [{ mesh: OTHER, material: "barrel_dark" }, {}, { status: 400, message: /not one of the other materials/ }],
    [{ material: "barrel_dark", photos: [JPEG, JPEG, JPEG] }, {}, { status: 400, message: /1 to 2 photos/ }],
    [{ material: "barrel_dark" }, { [`GET /repos/${REPO}/pulls?state=open&per_page=100`]: pullsWith("upload/manmade__barrels__barrel_a@barrel_dark") },
      { status: 409, message: /upload waiting/ }],
    [{ material: "barrel_dark" }, { [`GET /repos/${REPO}/contents/data/shots.json?ref=main-sha`]: JSON.stringify({ [`${MESH}#barrel_dark`]: { photos: ["img/x.jpg"] } }) },
      { status: 409, message: /already has photos/ }],
  ];
  for (const [options, overrides, refusal] of cases) {
    const { calls, github } = fakeGitHub(overrides);
    await assert.rejects(send(github, fakeKv(), options), refusal);
    assert.ok(!calls.some((c) => c.route.startsWith("POST /repos/")), JSON.stringify(options));
  }
});

test("an upload of the mesh's own look waiting does not stop one of another material, nor the other way round", async () => {
  const meshWaiting = fakeGitHub({ [`GET /repos/${REPO}/pulls?state=open&per_page=100`]: pullsWith("upload/manmade__barrels__barrel_a") });
  assert.deepEqual(await send(meshWaiting.github, fakeKv(), { material: "barrel_dark" }), { pr: "https://github.com/owner/catalog/pull/9" });
  const variantWaiting = fakeGitHub({ [`GET /repos/${REPO}/pulls?state=open&per_page=100`]: pullsWith("upload/manmade__barrels__barrel_a@barrel_dark") });
  assert.deepEqual(await send(variantWaiting.github, fakeKv()), { pr: "https://github.com/owner/catalog/pull/9" });
});

test("a wrong passcode is refused before GitHub is asked, and 10 lock the address out", async () => {
  const { calls, github } = fakeGitHub();
  const kv = fakeKv();
  for (let i = 0; i < 10; i++) await assert.rejects(send(github, kv, { passcode: "guess" }), { status: 403 });
  await assert.rejects(send(github, kv), { status: 429 });
  assert.equal(calls.length, 0);
});

test("the bypass passcode is accepted and skips the daily limits", async () => {
  const kv = fakeKv();
  for (let i = 0; i < 25; i++) await send(fakeGitHub().github, kv);
  await assert.rejects(send(fakeGitHub().github, kv), { status: 429, message: /bypass passcode/ });
  const answer = await send(fakeGitHub().github, kv, { passcode: "owner-key" });
  assert.deepEqual(answer, { pr: "https://github.com/owner/catalog/pull/9" });
  assert.equal(kv.values.get("ip:1.2.3.4:2026-12-06"), "25", "a bypass upload is not counted");
});

test("without a bypass passcode set, an empty passcode is still refused", async () => {
  const { github } = fakeGitHub();
  await assert.rejects(upload(uploadRequest({ passcode: "" }), { github, kv: fakeKv(), passcode: "letmein", now: () => NOW }), { status: 403 });
});

test("a mesh with photos or an upload waiting is refused and nothing is created", async () => {
  const { calls, github } = fakeGitHub();
  await assert.rejects(send(github, fakeKv(), { mesh: OTHER }), { status: 409, message: /already has photos/ });
  const pendingCase = fakeGitHub({
    [`GET /repos/${REPO}/pulls?state=open&per_page=100`]: [{ head: { ref: "upload/manmade__barrels__barrel_a", repo: { full_name: REPO } } }],
  });
  await assert.rejects(send(pendingCase.github, fakeKv()), { status: 409, message: /upload waiting/ });
  for (const { calls: made } of [{ calls }, pendingCase]) assert.ok(!made.some((c) => c.route.startsWith("POST /repos/")));
});

/** Answers for creating the upload branch, one per attempt. */
function refAnswers(...answers) {
  return { [`POST /repos/${REPO}/git/refs`]: () => answers.shift() };
}
const EXISTS = { status: 422, text: "Reference already exists" };
const pullsWith = (...refs) => refs.map((ref) => ({ head: { ref, repo: { full_name: REPO } } }));

test("a branch left over from a closed upload is replaced", async () => {
  const { calls, github } = fakeGitHub({
    ...refAnswers(EXISTS, { ref: "refs/heads/upload/manmade__barrels__barrel_a" }),
    [`DELETE /repos/${REPO}/git/refs/heads/upload/manmade__barrels__barrel_a`]: { status: 204 },
  });
  assert.deepEqual(await send(github, fakeKv()), { pr: "https://github.com/owner/catalog/pull/9" });
  const routes = calls.map((c) => c.route);
  assert.ok(routes.indexOf(`DELETE /repos/${REPO}/git/refs/heads/upload/manmade__barrels__barrel_a`) < routes.lastIndexOf(`POST /repos/${REPO}/git/refs`));
});

test("an upload for the same mesh that opened its pull request a moment earlier wins", async () => {
  let pullsAsked = 0;
  const { calls, github } = fakeGitHub({
    ...refAnswers(EXISTS),
    // empty when this upload is checked, then the other upload's pull request appears
    [`GET /repos/${REPO}/pulls?state=open&per_page=100`]: () => (pullsAsked++ ? pullsWith("upload/manmade__barrels__barrel_a") : []),
  });
  await assert.rejects(send(github, fakeKv()), { status: 409, message: /upload waiting/ });
  assert.ok(!calls.some((c) => c.route.startsWith("DELETE ") || c.route === `POST /repos/${REPO}/pulls`));
});

test("a photo that is not a JPEG is refused", async () => {
  const { github } = fakeGitHub();
  await assert.rejects(send(github, fakeKv(), { photos: [new Uint8Array([0x89, 0x50, 0x4e, 0x47])] }), { status: 400, message: /not a JPEG/ });
});

test("pending lists only upload branches from the repository itself", async () => {
  const { github } = fakeGitHub();
  assert.deepEqual(await pending(github), { stems: ["manmade__x"], variants: true });
});

test("the contributor's name cannot mention anyone or link anywhere", () => {
  assert.equal(cleanName("@octocat [x](http://evil)"), "octocat xhttpevil");
  assert.equal(cleanName("Jindřich z Skalice"), "Jindřich z Skalice");
  assert.equal(cleanName("a".repeat(100)).length, 60);
  assert.equal(cleanName(null), "");
});

test("the Worker answers allowed origins only, and 404 elsewhere", async () => {
  const env = { ALLOWED_ORIGINS: "https://sebdevar.github.io, http://localhost:8765" };
  const options = await worker.fetch(new Request("https://relay.example/upload", { method: "OPTIONS", headers: { Origin: "http://localhost:8765" } }), env);
  assert.equal(options.status, 204);
  assert.equal(options.headers.get("Access-Control-Allow-Origin"), "http://localhost:8765");
  const missing = await worker.fetch(new Request("https://relay.example/nope", { headers: { Origin: "https://elsewhere.example" } }), env);
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get("Access-Control-Allow-Origin"), null);
});
