// The upload relay, a Cloudflare Worker. See relay/README.md for setting it up.
//   GET  /pending  the stems with an upload waiting to merge: <mesh stem>, or <mesh stem>@<material>
//   POST /upload   a form: passcode, mesh, material (optional: one of its other materials), name (optional),
//                  photo1..photo4 (JPEG; photo1..photo2 with a material)
//   GET  /tags     every tag with its mesh count, and each mesh's tags
//   POST /tags     JSON {mesh, tag}: adds a tag to a mesh (no passcode, daily limits)
//   POST /admin/tags  JSON {passcode, action, ...}: the owner's list, remove, delete, merge, rename, replace
import { GitHub, GitHubError } from "./github.js";
import { dayOf, Refusal } from "./http.js";
import { pending, upload } from "./relay.js";
import { runSnapshot } from "./snapshot.js";
import { forgetOldCounts } from "./tag-limits.js";
import { adminTags, getTags, postTag } from "./tag-requests.js";

const allowedOrigins = (env) => env.ALLOWED_ORIGINS.split(",").map((o) => o.trim());

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  return allowedOrigins(env).includes(origin) ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : { Vary: "Origin" };
}

/** Refuses a tag write from another site's page. A request with no Origin (tools/tags.py, curl) is not from a page, so it passes. */
function requireAllowedOrigin(request, env) {
  const origin = request.headers.get("Origin");
  if (origin !== null && !allowedOrigins(env).includes(origin)) throw new Refusal(403, "Tags can only be sent from the catalogue's site.");
}

const json = (status, value, headers) => new Response(JSON.stringify(value), { status, headers: { ...headers, "Content-Type": "application/json" } });

/** The GitHub client for the Worker's App installation. */
function githubFor(env) {
  return new GitHub({
    appId: env.APP_ID,
    privateKey: env.APP_PRIVATE_KEY,
    installationId: env.INSTALLATION_ID,
    repo: env.REPO,
    fetch: (...args) => fetch(...args),
  });
}

export default {
  /** The nightly cron: copies the tags into the repository and forgets old daily counts. Failures are logged, never thrown. */
  async scheduled(event, env, ctx) {
    const now = new Date();
    const work = async (name, task) => {
      try {
        await task();
      } catch (error) {
        console.error(`${name} failed`, error);
      }
    };
    ctx.waitUntil(Promise.all([
      work("Tags snapshot", () => runSnapshot({ db: env.TAGS_DB, github: githubFor(env), now })),
      work("Forgetting old counts", () => forgetOldCounts(env.TAGS_DB, dayOf(now))),
    ]));
  },

  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { ...cors, "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400" } });
    }
    const github = githubFor(env);
    const { pathname } = new URL(request.url);
    try {
      if (request.method === "GET" && pathname === "/pending") return json(200, await pending(github), cors);
      if (request.method === "POST" && pathname === "/upload") {
        return json(201, await upload(request, { github, kv: env.LIMITS, passcode: env.UPLOAD_PASSCODE, bypassPasscode: env.BYPASS_PASSCODE }), cors);
      }
      if (request.method === "GET" && pathname === "/tags") {
        return json(200, await getTags({ db: env.TAGS_DB }), { ...cors, "Cache-Control": "public, max-age=30" });
      }
      if (request.method === "POST" && pathname === "/tags") {
        requireAllowedOrigin(request, env);
        return json(200, await postTag(request, { db: env.TAGS_DB, github }), cors);
      }
      if (request.method === "POST" && pathname === "/admin/tags") {
        requireAllowedOrigin(request, env);
        return json(200, await adminTags(request, { db: env.TAGS_DB, kv: env.LIMITS, adminPasscode: env.ADMIN_PASSCODE }), cors);
      }
      return json(404, { error: "Not found." }, cors);
    } catch (error) {
      if (error instanceof Refusal) return json(error.status, { error: error.message }, cors);
      console.error(error);
      const onTags = pathname === "/tags" || pathname === "/admin/tags";
      const githubMessage = onTags ? "The catalogue could not be checked. Try again later." : "GitHub refused the upload. Try again later.";
      const message = error instanceof GitHubError ? githubMessage : "The relay failed. Try again later.";
      return json(502, { error: message }, cors);
    }
  },
};
