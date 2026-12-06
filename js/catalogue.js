// The catalogue data and the questions asked of it. No page code here.
//   data/meshes.json: every mesh, from tools/build_catalog.py
//   data/shots.json:  photos taken in the editor, keyed by mesh path (see README.md)

export const ALL_GROUPS = "All";

const byPath = (a, b) => (a.path > b.path) - (a.path < b.path);

async function fetchJson(url) {
  const response = await fetch(url, { cache: "no-cache" });
  if (!response.ok) throw new Error(`${url}: ${response.status} ${response.statusText}`);
  return response.json();
}

export class Catalogue {
  constructor(meshes, shots) {
    this.shots = shots;
    // meshes marked unusable after a look in the game stay out of the catalogue
    this.meshes = meshes.filter((mesh) => !this.shotOf(mesh)?.unusable);
  }

  static async load() {
    const [meshes, shots] = await Promise.all([fetchJson("data/meshes.json"), fetchJson("data/shots.json")]);
    return new Catalogue(meshes, shots);
  }

  shotOf(mesh) {
    return this.shots[mesh.path];
  }

  /** Photo file names for a mesh, in order; empty when there are none. */
  photosOf(mesh) {
    return this.shotOf(mesh)?.photos ?? [];
  }

  isPhotographed(mesh) {
    return this.photosOf(mesh).length > 0;
  }

  /** Mesh count per group, plus the total under ALL_GROUPS. */
  groupCounts() {
    const counts = { [ALL_GROUPS]: this.meshes.length };
    for (const mesh of this.meshes) counts[mesh.group] = (counts[mesh.group] ?? 0) + 1;
    return counts;
  }

  /** Meshes matching the filters: photographed first, then by path. */
  search({ query, group, photographedOnly }) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return this.meshes
      .filter((mesh) =>
        (group === ALL_GROUPS || mesh.group === group) &&
        (!photographedOnly || this.isPhotographed(mesh)) &&
        words.every((word) => mesh.path.includes(word)))
      .sort((a, b) => this.isPhotographed(b) - this.isPhotographed(a) || byPath(a, b));
  }
}
