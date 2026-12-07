// The upload relay, a Cloudflare Worker. See relay/README.md for setting it up.
//   GET  /pending  the mesh stems with an upload waiting to merge
//   POST /upload   a form: passcode, mesh, name (optional), photo1..photo4 (JPEG)
import { GitHub, GitHubError } from "./github.js";
import { pending, Refusal, upload } from "./relay.js";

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
      return new Response(null, { status: 204, headers: { ...cors, "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Max-Age": "86400" } });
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
        return json(201, await upload(request, { github, kv: env.LIMITS, passcode: env.UPLOAD_PASSCODE, bypassPasscode: env.BYPASS_PASSCODE }), cors);
      }
      return json(404, { error: "Not found." }, cors);
    } catch (error) {
      if (error instanceof Refusal) return json(error.status, { error: error.message }, cors);
      console.error(error);
      const message = error instanceof GitHubError ? "GitHub refused the upload. Try again later." : "The relay failed. Try again later.";
      return json(502, { error: message }, cors);
    }
  },
};
