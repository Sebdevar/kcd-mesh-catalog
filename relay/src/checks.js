// What an upload must satisfy, and the shots.json it produces. No network code here.
import { imageName, uploadStem } from "../../js/naming.js";
import { MAX_PHOTO_BYTES, MAX_PHOTOS, MAX_VARIANT_PHOTOS, maxPhotosFor, uploadKey } from "../../js/uploadable.js";

export { MAX_PHOTO_BYTES, MAX_PHOTOS, MAX_VARIANT_PHOTOS };

// What a git branch name may hold here: the game's paths and material names only use these characters.
const SAFE_STEM = /^[a-z0-9_][a-z0-9_.@-]*$/;

/** The branch an upload goes to: upload/<stem>, or upload/<stem>@<material> for another material; null if it would not
 *  be a plain git branch name. tools/upload_guard.py and tools/rebuild_uploads.py read it back. */
export function uploadBranchStem(shotKey) {
  const stem = uploadStem(shotKey);
  return SAFE_STEM.test(stem) && !stem.includes("..") && !stem.endsWith(".") && !stem.endsWith(".lock") ? stem : null;
}

const isJpeg = (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

/**
 * Why the upload is refused, or null. `photos` are Uint8Arrays in upload order; `material` is "" for the mesh's own
 * look, or one of its other materials; `meshes` maps each mesh path on main to its other materials.
 */
export function uploadProblem({ meshPath, material = "", photos, meshes, shots, pendingStems }) {
  const max = maxPhotosFor(material);
  if (photos.length < 1 || photos.length > max) return `Send 1 to ${max} photos${material ? " of another material" : ""}.`;
  for (const [index, photo] of photos.entries()) {
    if (photo.length > MAX_PHOTO_BYTES) return `photo ${index + 1} is larger than ${MAX_PHOTO_BYTES / 1024} KB.`;
    if (!isJpeg(photo)) return `photo ${index + 1} is not a JPEG.`;
  }
  if (!meshes.has(meshPath)) return `${meshPath} is not in the catalogue.`;
  if (material) {
    if (!meshes.get(meshPath).includes(material)) return `${material} is not one of the other materials of ${meshPath}.`;
    const own = shots[meshPath];
    if (own?.blocked || own?.unusable) return `${meshPath} is closed to uploads.`;
  }
  const key = uploadKey(meshPath, material);
  const look = material ? `${meshPath} with the ${material} material` : meshPath;
  const shot = shots[key];
  if (shot?.photos?.length) return `${look} already has photos.`;
  if (shot) return `${look} is closed to uploads.`;
  const stem = uploadBranchStem(key);
  if (!stem) return `${look} cannot be uploaded: its name does not make a branch name.`;
  if (pendingStems.has(stem)) return `${look} already has an upload waiting to merge.`;
  return null;
}

// json.dumps(..., indent=2) in Python escapes every character past ASCII
const asciiOnly = (text) => text.replace(/[\u0080-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

/** shots.json with `count` photos added under `shotKey` (a mesh path, or a variant's "<mesh path>#<material>"),
 *  keys sorted and written as tools/catalogue_files.py writes it. */
export function shotsWithUpload(shots, shotKey, count, nowMs) {
  const photos = Array.from({ length: count }, (_, i) => imageName(shotKey, i + 1));
  const all = { ...shots, [shotKey]: { photos, v: Math.floor(nowMs / 1000) } };
  const sorted = Object.fromEntries(Object.keys(all).sort().map((key) => [key, all[key]]));
  return asciiOnly(JSON.stringify(sorted, null, 2));
}
