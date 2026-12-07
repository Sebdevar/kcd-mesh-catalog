// What an upload must satisfy, and the shots.json it produces. No network code here.
import { imageName, meshStem } from "../../js/naming.js";
import { MAX_PHOTO_BYTES, MAX_PHOTOS } from "../../js/uploadable.js";

export { MAX_PHOTO_BYTES, MAX_PHOTOS };

const isJpeg = (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

/** Why the upload is refused, or null. `photos` are Uint8Arrays in upload order. */
export function uploadProblem({ meshPath, photos, meshPaths, shots, pendingStems }) {
  if (photos.length < 1 || photos.length > MAX_PHOTOS) return `Send 1 to ${MAX_PHOTOS} photos.`;
  for (const [index, photo] of photos.entries()) {
    if (photo.length > MAX_PHOTO_BYTES) return `photo ${index + 1} is larger than ${MAX_PHOTO_BYTES / 1024} KB.`;
    if (!isJpeg(photo)) return `photo ${index + 1} is not a JPEG.`;
  }
  if (!meshPaths.has(meshPath)) return `${meshPath} is not in the catalogue.`;
  const shot = shots[meshPath];
  if (shot?.photos?.length) return `${meshPath} already has photos.`;
  if (shot) return `${meshPath} is closed to uploads.`;
  if (pendingStems.has(meshStem(meshPath))) return `${meshPath} already has an upload waiting to merge.`;
  return null;
}

// json.dumps(..., indent=2) in Python escapes every character past ASCII
const asciiOnly = (text) => text.replace(/[\u0080-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

/** shots.json with `count` photos added for `meshPath`, keys sorted and written as tools/catalogue_files.py writes it. */
export function shotsWithUpload(shots, meshPath, count, nowMs) {
  const photos = Array.from({ length: count }, (_, i) => imageName(meshPath, i + 1));
  const all = { ...shots, [meshPath]: { photos, v: Math.floor(nowMs / 1000) } };
  const sorted = Object.fromEntries(Object.keys(all).sort().map((key) => [key, all[key]]));
  return asciiOnly(JSON.stringify(sorted, null, 2));
}
