// Which meshes and looks can take an upload, and finding one. No page code here.
// The relay imports the limits from here too, so keep it free of browser-only APIs.
import { queryWords } from "./catalogue.js";
import { uploadStem, variantKey } from "./naming.js";

export const MAX_PHOTOS = 4;
export const MAX_VARIANT_PHOTOS = 2; // MAX_VARIANT_PHOTOS in tools/catalogue_files.py
export const MAX_PHOTO_BYTES = 500 * 1024;

/** The most photos one upload can send: 4 for a mesh's own look, 2 for one of its other materials. */
export const maxPhotosFor = (material) => (material ? MAX_VARIANT_PHOTOS : MAX_PHOTOS);

/** The shots.json key an upload adds: the mesh path, or "<mesh path>#<material>" for one of its other materials. */
export const uploadKey = (meshPath, material) => (material ? variantKey(meshPath, material) : meshPath);

/**
 * The looks of `mesh` that can take an upload, in order: "" for its own look when it has no entry in shots.json
 * (no photos, not blocked, not unusable) and no upload waiting, then each of its other materials with no entry and
 * no upload waiting. A mesh that is blocked or unusable takes no photos of its other materials either.
 */
export function uploadableLooks(mesh, shots, pendingStems) {
  const free = (key) => !(key in shots) && !pendingStems.has(uploadStem(key));
  const own = shots[mesh.path];
  if (own?.blocked || own?.unusable) return [];
  return [
    ...(free(mesh.path) ? [""] : []),
    ...(mesh.materials ?? []).filter((material) => free(variantKey(mesh.path, material))),
  ];
}

/** Meshes with at least one look that can take an upload (see uploadableLooks). */
export function uploadableMeshes(meshes, shots, pendingStems) {
  return meshes.filter((mesh) => uploadableLooks(mesh, shots, pendingStems).length > 0);
}

/** Meshes whose path holds every word of `query`, at most `limit` of them. */
export function searchUploadable(meshes, query, limit = 50) {
  const words = queryWords(query);
  return meshes.filter((mesh) => words.every((word) => mesh.path.includes(word))).slice(0, limit);
}
