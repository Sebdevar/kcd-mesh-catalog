// The relay's two requests: GET /pending and POST /upload. index.js wires them to the Worker.
import { imageName, meshStem } from "../../js/naming.js";
import { MAX_BYTES, MAX_PHOTOS, shotsWithUpload, uploadProblem } from "./checks.js";
import { base64, GitHubError, UPLOAD_BRANCH_PREFIX } from "./github.js";
import { recordFailedPasscode, takeUpload, tooManyFailures } from "./limits.js";

// a little over 4 photos at the limit, plus the form's other fields
const MAX_REQUEST_BYTES = MAX_PHOTOS * MAX_BYTES + 64 * 1024;

export class Refusal extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Compares two strings in time that does not depend on where they differ. */
export async function sameText(a, b) {
  const digest = async (text) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  const [x, y] = await Promise.all([digest(a), digest(b)]);
  let difference = 0;
  for (let i = 0; i < x.length; i++) difference |= x[i] ^ y[i];
  return difference === 0;
}

/** The contributor's name for the pull request: letters, digits, spaces and a few marks only, so it cannot mention anyone or add links. */
export function cleanName(name) {
  return String(name ?? "").replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 60);
}

/** The photo files in order: photo1, photo2, ... (no gaps). */
async function photosFrom(form) {
  const photos = [];
  for (let n = 1; form.has(`photo${n}`); n++) {
    const file = form.get(`photo${n}`);
    if (typeof file === "string") throw new Refusal(400, `photo${n} is not a file.`);
    photos.push(new Uint8Array(await file.arrayBuffer()));
  }
  return photos;
}

export async function pending(github) {
  return { stems: [...(await github.pendingStems())].sort() };
}

/** Checks an upload and opens its pull request; returns { pr } or throws a Refusal. */
/** `bypassPasscode` (optional) is accepted in place of the passcode, and its uploads skip the daily limits. */
export async function upload(request, { github, kv, passcode, bypassPasscode, now = () => Date.now() }) {
  const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
  const day = new Date(now()).toISOString().slice(0, 10);
  if (Number(request.headers.get("Content-Length")) > MAX_REQUEST_BYTES) throw new Refusal(413, "The photos are too large.");
  if (await tooManyFailures(kv, ip, day)) throw new Refusal(429, "Too many wrong passcodes today. Try again tomorrow.");

  let form;
  try {
    form = await request.formData();
  } catch {
    throw new Refusal(400, "Send the upload as a form.");
  }
  const given = String(form.get("passcode") ?? "");
  const bypass = Boolean(bypassPasscode) && (await sameText(given, bypassPasscode));
  if (!bypass && !(passcode && (await sameText(given, passcode)))) {
    await recordFailedPasscode(kv, ip, day);
    throw new Refusal(403, "Wrong passcode.");
  }
  if (!bypass) {
    const limit = await takeUpload(kv, ip, day);
    if (limit) throw new Refusal(429, limit);
  }

  const meshPath = String(form.get("mesh") ?? "").toLowerCase();
  const photos = await photosFrom(form);
  const main = await github.mainCommit();
  const [meshesText, shotsText, pendingStems] = await Promise.all([
    github.fileText(main.sha, "data/meshes.json"),
    github.fileText(main.sha, "data/shots.json"),
    github.pendingStems(),
  ]);
  const shots = JSON.parse(shotsText);
  const meshPaths = new Set(JSON.parse(meshesText).map((mesh) => mesh.path));
  const problem = uploadProblem({ meshPath, photos, meshPaths, shots, pendingStems });
  if (problem) throw new Refusal(problem.includes("waiting") || problem.includes("already") ? 409 : 400, problem);

  const title = `Photos for ${meshPath}`;
  const sha = await github.commitFiles({
    parent: main,
    message: title,
    files: [
      ...photos.map((photo, index) => ({ path: imageName(meshPath, index + 1), base64: base64(photo) })),
      { path: "data/shots.json", text: shotsWithUpload(shots, meshPath, photos.length, now()) },
    ],
  });
  const branch = `${UPLOAD_BRANCH_PREFIX}${meshStem(meshPath)}`;
  if (!(await github.createBranch(branch, sha))) {
    // the branch exists: either another upload for this mesh opened its pull request a moment ago,
    // or it is left over from a closed upload and nothing uses it
    if ((await github.pendingStems()).has(meshStem(meshPath))) throw new Refusal(409, `${meshPath} already has an upload waiting to merge.`);
    await github.deleteBranchIfPresent(branch);
    if (!(await github.createBranch(branch, sha))) throw new Refusal(409, `${meshPath} already has an upload waiting to merge.`);
  }
  const name = cleanName(form.get("name"));
  const pr = await github.openPull({
    branch,
    title,
    body: [
      `${photos.length} photo${photos.length > 1 ? "s" : ""} for \`${meshPath}\`, sent from the upload page${name ? ` by ${name}` : ""}.`,
      "",
      "Merges by itself once the upload guard approves it and CI passes.",
    ].join("\n"),
  });
  return { pr };
}

export { GitHubError };
