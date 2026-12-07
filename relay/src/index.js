// The upload relay, a Cloudflare Worker. See relay/README.md for setting it up.
//   GET  /pending  the mesh stems with an upload waiting to merge
//   POST /upload   a form: passcode, mesh, name (optional), photo1..photo4 (JPEG)
//   GET  /tags     every tag with its mesh count, and each mesh's tags
//   POST /tags     JSON {mesh, tag}: adds a tag to a mesh (no passcode, daily limits)
//   POST /admin/tags  JSON {passcode, action, ...}: the owner's list, remove, delete, merge, rename, replace
import { GitHub, GitHubError } from "./github.js";
import { pending, Refusal, upload } from "./relay.js";
import { adminTags, getTags, postTag } from "./tag-requests.js";

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  const allowed = env.ALLOWED_ORIGINS.split(",").map((o) => o.trim());
  return allowed.includes(origin) ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : { Vary: "Origin" };
}

const json = (status, value, headers) => new Response(JSON.stringify(value), { status, headers: { ...headers, "Content-Type": "application/json" } });

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { ...cors, "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400" } });
    }
    const github = new GitHub({
      appId: env.APP_ID,
      privateKey: env.APP_PRIVATE_KEY,
      installationId: env.INSTALLATION_ID,
      repo: env.REPO,
      fetch: (...args) => fetch(...args),
    });
    const { pathname } = new URL(request.url);
    try {
      if (request.method === "GET" && pathname === "/pending") return json(200, await pending(github), cors);
      if (request.method === "POST" && pathname === "/upload") {
        return json(201, await upload(request, { github, kv: env.LIMITS, passcode: env.UPLOAD_PASSCODE }), cors);
      }
      if (request.method === "GET" && pathname === "/tags") {
        return json(200, await getTags({ db: env.TAGS_DB }), { ...cors, "Cache-Control": "public, max-age=30" });
      }
      if (request.method === "POST" && pathname === "/tags") return json(200, await postTag(request, { db: env.TAGS_DB, github }), cors);
      if (request.method === "POST" && pathname === "/admin/tags") {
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
