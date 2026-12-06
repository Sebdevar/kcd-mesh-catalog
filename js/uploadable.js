// Which meshes can take an upload, and finding one. No page code here.
import { meshStem } from "./naming.js";

export const MAX_PHOTOS = 4;

/** Meshes with no entry in shots.json (no photos, not blocked, not unusable) and no upload waiting for review. */
export function uploadableMeshes(meshes, shots, pendingStems) {
  return meshes.filter((mesh) => !(mesh.path in shots) && !pendingStems.has(meshStem(mesh.path)));
}

/** Meshes whose path holds every word of `query`, at most `limit` of them. */
export function searchUploadable(meshes, query, limit = 50) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return meshes.filter((mesh) => words.every((word) => mesh.path.includes(word))).slice(0, limit);
}
