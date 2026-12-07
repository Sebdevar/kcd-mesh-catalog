// The catalogue data and the questions asked of it. No page code here.
//   data/meshes.json: every mesh, from tools/build_catalog.py
//   data/shots.json:  photos taken in the editor, keyed by mesh path (see README.md)

export const ALL_GROUPS = "All";

const byPath = (a, b) => (a.path > b.path) - (a.path < b.path);

/** The lowercased words of a search query. */
export const queryWords = (query) => query.toLowerCase().split(/\s+/).filter(Boolean);

async function fetchJson(url) {
  const response = await fetch(url, { cache: "no-cache" });
  if (!response.ok) throw new Error(`${url}: ${response.status} ${response.statusText}`);
  return response.json();
}

export class Catalogue {
  constructor(meshes, shots) {
    this.shots = shots;
    this.tags = {};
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

  /** Replaces all tags: {path: [names]}. */
  setTags(meshes) {
    this.tags = meshes;
  }

  /** Tag names of a mesh; empty when it has none. */
  tagsOf(mesh) {
    return Object.hasOwn(this.tags, mesh.path) ? this.tags[mesh.path] : [];
  }

  /** Sets one mesh's tags, by path. */
  setMeshTags(path, tags) {
    this.tags[path] = tags;
  }

  /** Mesh count per tag name, over shown (not unusable) meshes only. No prototype, so any tag name is safe as a key. */
  tagCounts() {
    const counts = Object.create(null);
    for (const mesh of this.meshes) for (const name of this.tagsOf(mesh)) counts[name] = (counts[name] ?? 0) + 1;
    return counts;
  }

  /** Mesh count per group, plus the total under ALL_GROUPS. */
  groupCounts() {
    const counts = { [ALL_GROUPS]: this.meshes.length };
    for (const mesh of this.meshes) counts[mesh.group] = (counts[mesh.group] ?? 0) + 1;
    return counts;
  }

  /** Meshes matching the filters: photographed first, then by path. Query words match the path or a tag name; every tag must be present. */
  search({ query, group, photographedOnly, tags }) {
    const words = queryWords(query);
    const wanted = tags.map((tag) => tag.toLowerCase());
    return this.meshes
      .filter((mesh) => {
        const have = this.tagsOf(mesh).map((tag) => tag.toLowerCase());
        return (group === ALL_GROUPS || mesh.group === group) &&
          (!photographedOnly || this.isPhotographed(mesh)) &&
          wanted.every((tag) => have.includes(tag)) &&
          words.every((word) => mesh.path.includes(word) || have.some((tag) => tag.includes(word)));
      })
      .sort((a, b) => this.isPhotographed(b) - this.isPhotographed(a) || byPath(a, b));
  }
}
