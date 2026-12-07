import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTags, sendTag } from "../../js/tag-store.js";

const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const never = (url, { signal }) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))));
const FILE = { "a.cgf": ["Fence"] };

test("a relay answer is live, fetched without the browser's cache", async () => {
  let seen;
  const fetch = async (url, options) => { seen = options; return json({ tags: { Fence: 1 }, meshes: { "b.cgf": ["Fence"] } }); };
  assert.deepEqual(await loadTags({ relayUrl: "https://r", fetch }), { meshes: { "b.cgf": ["Fence"] }, live: true });
  assert.equal(seen.cache, "no-cache");
});

test("a relay that never answers falls back to the file after the timeout", async () => {
  const fetch = (url, options) => (url === "https://r/tags" ? never(url, options) : Promise.resolve(json(FILE)));
  assert.deepEqual(await loadTags({ relayUrl: "https://r", fetch, timeoutMs: 20 }), { meshes: FILE, live: false });
});

test("no relay configured reads the file, without cache", async () => {
  let seen;
  const fetch = async (url, options) => { seen = [url, options]; return json(FILE); };
  assert.deepEqual(await loadTags({ relayUrl: "", fetch }), { meshes: FILE, live: false });
  assert.deepEqual(seen, ["data/tags.json", { cache: "no-cache" }]);
});

test("a failed relay and a failed file give no tags and never throw", async () => {
  const fetch = async () => { throw new Error("offline"); };
  assert.deepEqual(await loadTags({ relayUrl: "https://r", fetch }), { meshes: {}, live: false });
  assert.deepEqual(await loadTags({ relayUrl: "", fetch: async () => json({}, 404) }), { meshes: {}, live: false });
  assert.deepEqual(await loadTags({ relayUrl: "", fetch: async () => json(["x"]) }), { meshes: {}, live: false });
});

test("sendTag posts the tag and returns the mesh's tags", async () => {
  let seen;
  const fetch = async (url, options) => { seen = [url, options]; return json({ tags: ["Fence", "Decal"] }); };
  assert.deepEqual(await sendTag({ relayUrl: "https://r", mesh: "a.cgf", tag: "Decal", fetch }), ["Fence", "Decal"]);
  assert.equal(seen[0], "https://r/tags");
  assert.equal(seen[1].method, "POST");
  assert.deepEqual(JSON.parse(seen[1].body), { mesh: "a.cgf", tag: "Decal" });
});

test("sendTag throws the relay's error message", async () => {
  const fetch = async () => json({ error: "Only 200 tags a day." }, 429);
  await assert.rejects(sendTag({ relayUrl: "https://r", mesh: "a.cgf", tag: "x", fetch }), { message: "Only 200 tags a day." });
});

test("sendTag says so when the relay is unreachable", async () => {
  const fetch = async () => { throw new Error("offline"); };
  await assert.rejects(sendTag({ relayUrl: "https://r", mesh: "a.cgf", tag: "x", fetch }), { message: "The tag could not be saved. Try again later." });
});

test("sendTag gives up after the timeout with the usual message", async () => {
  // answers only when aborted, so without a timeout this never settles
  const hang = (url, options) => new Promise((_, reject) => options.signal?.addEventListener("abort", () => reject(new Error("aborted"))));
  await assert.rejects(sendTag({ relayUrl: "https://r", mesh: "a.cgf", tag: "x", fetch: hang, timeoutMs: 20 }),
    { message: "The tag could not be saved. Try again later." });
});
