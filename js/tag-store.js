// Loading and sending tags. The relay is the live source; data/tags.json (a nightly copy) is the fallback.
// No DOM here, so the page and tests share it.

const SAVE_FAILED = "The tag could not be saved. Try again later.";
const SAVE_TIMEOUT_MS = 10_000;

/** Parsed JSON of a successful fetch, else throws. */
async function getJson(fetch, url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.json();
}

const isTagMap = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

/** {meshes: {path: [names]}, live}: from the relay, else the nightly file (live: false), else no tags. Never throws. */
export async function loadTags({ relayUrl, fetch = globalThis.fetch, timeoutMs = 4000 }) {
  if (relayUrl) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const { meshes } = await getJson(fetch, `${relayUrl}/tags`, { cache: "no-cache", signal: controller.signal });
      if (isTagMap(meshes)) return { meshes, live: true };
    } catch {
      // fall through to the file
    } finally {
      clearTimeout(timer);
    }
  }
  try {
    const meshes = await getJson(fetch, "data/tags.json", { cache: "no-cache" });
    if (isTagMap(meshes)) return { meshes, live: false };
  } catch {
    // no tags at all
  }
  return { meshes: {}, live: false };
}

/** Adds a tag to a mesh at the relay; returns the mesh's tags. Throws Error with a message fit to show, also after `timeoutMs`. */
export async function sendTag({ relayUrl, mesh, tag, fetch = globalThis.fetch, timeoutMs = SAVE_TIMEOUT_MS }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  let body;
  try {
    response = await fetch(`${relayUrl}/tags`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mesh, tag }),
      signal: controller.signal,
    });
    body = await response.json().catch(() => ({}));
  } catch {
    throw new Error(SAVE_FAILED);
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) throw new Error(body.error || SAVE_FAILED);
  if (!Array.isArray(body.tags)) throw new Error(SAVE_FAILED);
  return body.tags;
}
