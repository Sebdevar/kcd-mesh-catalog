// The relay's two requests: GET /pending and POST /upload. index.js wires them to the Worker.
import { imageName } from "../../js/naming.js";
import { uploadKey } from "../../js/uploadable.js";
import { MAX_PHOTO_BYTES, MAX_PHOTOS, shotsWithUpload, uploadBranchStem, uploadProblem } from "./checks.js";
import { base64, meshMaterialsAt, UPLOAD_BRANCH_PREFIX } from "./github.js";
import { dayOf, ipOf, Refusal, sameText } from "./http.js";
import { recordFailedPasscode, takeUpload, tooManyFailures } from "./limits.js";

// a little over 4 photos at the limit, plus the form's other fields
const MAX_REQUEST_BYTES = MAX_PHOTOS * MAX_PHOTO_BYTES + 64 * 1024;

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

/** The uploads waiting, and `variants: true` so the upload page knows this relay takes photos of other materials
 *  (an older relay would ignore the material and file the photos as the mesh's own). */
export async function pending(github) {
  return { stems: [...(await github.pendingStems())].sort(), variants: true };
}

/** Checks an upload and opens its pull request; returns { pr } or throws a Refusal.
 *  `bypassPasscode` (optional) is accepted in place of the passcode, and its uploads skip the daily limits. */
export async function upload(request, { github, kv, passcode, bypassPasscode, now = () => Date.now() }) {
  const ip = ipOf(request);
  const day = dayOf(now());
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
  const material = String(form.get("material") ?? "").toLowerCase(); // "" for the mesh's own look
  const photos = await photosFrom(form);
  const main = await github.mainCommit();
  const [meshes, shotsText, pendingStems] = await Promise.all([
    meshMaterialsAt(github, main.sha),
    github.fileText(main.sha, "data/shots.json"),
    github.pendingStems(),
  ]);
  const shots = JSON.parse(shotsText);
  const problem = uploadProblem({ meshPath, material, photos, meshes, shots, pendingStems });
  if (problem) throw new Refusal(problem.includes("waiting") || problem.includes("already") ? 409 : 400, problem);

  // the shots.json key, which names the photos and the branch: the mesh path, or "<mesh path>#<material>"
  const key = uploadKey(meshPath, material);
  const stem = uploadBranchStem(key);
  const look = material ? `${meshPath} with the ${material} material` : meshPath;
  const title = material ? `Photos for ${meshPath} with the ${material} material` : `Photos for ${meshPath}`;
  const sha = await github.commitFiles({
    parent: main,
    message: title,
    files: [
      ...photos.map((photo, index) => ({ path: imageName(key, index + 1), base64: base64(photo) })),
      { path: "data/shots.json", text: shotsWithUpload(shots, key, photos.length, now()) },
    ],
  });
  const branch = `${UPLOAD_BRANCH_PREFIX}${stem}`;
  if (!(await github.createBranch(branch, sha))) {
    // the branch exists: either another upload for this mesh opened its pull request a moment ago,
    // or it is left over from a closed upload and nothing uses it
    if ((await github.pendingStems()).has(stem)) throw new Refusal(409, `${look} already has an upload waiting to merge.`);
    await github.deleteBranchIfPresent(branch);
    if (!(await github.createBranch(branch, sha))) throw new Refusal(409, `${look} already has an upload waiting to merge.`);
  }
  const name = cleanName(form.get("name"));
  const pr = await github.openPull({
    branch,
    title,
    body: [
      `${photos.length} photo${photos.length > 1 ? "s" : ""} for \`${meshPath}\`${material ? ` with the \`${material}\` material` : ""}, sent from the upload page${name ? ` by ${name}` : ""}.`,
      "",
      "Merges by itself once the upload guard approves it and CI passes.",
    ].join("\n"),
  });
  return { pr };
}
