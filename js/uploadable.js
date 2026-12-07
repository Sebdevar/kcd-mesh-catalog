// Which meshes can take an upload, and finding one. No page code here.
// The relay imports the limits from here too, so keep it free of browser-only APIs.
import { queryWords } from "./catalogue.js";
import { meshStem } from "./naming.js";

export const MAX_PHOTOS = 4;
export const MAX_PHOTO_BYTES = 500 * 1024;

/** Meshes with no entry in shots.json (no photos, not blocked, not unusable) and no upload waiting for review. */
export function uploadableMeshes(meshes, shots, pendingStems) {
  return meshes.filter((mesh) => !(mesh.path in shots) && !pendingStems.has(meshStem(mesh.path)));
}

/** Meshes whose path holds every word of `query`, at most `limit` of them. */
export function searchUploadable(meshes, query, limit = 50) {
  const words = queryWords(query);
  return meshes.filter((mesh) => words.every((word) => mesh.path.includes(word))).slice(0, limit);
}
