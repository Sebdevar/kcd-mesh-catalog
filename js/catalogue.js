// The catalogue data and the questions asked of it. No page code here.
//   data/meshes.json: every mesh, from tools/build_catalog.py
//   data/shots.json:  photos taken in the editor, keyed by mesh path (see README.md)

export const ALL_GROUPS = "All";

/** Meshes with this tag (any case) are hidden unless the tag is one of the selected filters. */
export const UNUSABLE_TAG = "Unusable";
const isUnusableTag = (name) => name.toLowerCase() === UNUSABLE_TAG.toLowerCase();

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

  /** Whether a mesh has the Unusable tag, in any case. */
  isTaggedUnusable(mesh) {
    return this.tagsOf(mesh).some(isUnusableTag);
  }

  /** Mesh count per tag name, over shown meshes only: a mesh tagged Unusable counts toward that tag alone.
   *  No prototype, so any tag name is safe as a key. */
  tagCounts() {
    const counts = Object.create(null);
    for (const mesh of this.meshes) {
      const tags = this.tagsOf(mesh);
      const unusable = tags.some(isUnusableTag);
      for (const name of tags) if (!unusable || isUnusableTag(name)) counts[name] = (counts[name] ?? 0) + 1;
    }
    return counts;
  }

  /** Mesh count per group, plus the total under ALL_GROUPS; meshes tagged Unusable are left out. */
  groupCounts() {
    const shown = this.meshes.filter((mesh) => !this.isTaggedUnusable(mesh));
    const counts = { [ALL_GROUPS]: shown.length };
    for (const mesh of shown) counts[mesh.group] = (counts[mesh.group] ?? 0) + 1;
    return counts;
  }

  /** Meshes matching the filters: photographed first, then by path. Query words match the path or a tag name; every tag must be present.
   *  Meshes tagged Unusable only show when the Unusable tag is selected. */
  search({ query, group, photographedOnly, tags }) {
    const words = queryWords(query);
    const wanted = tags.map((tag) => tag.toLowerCase());
    const showUnusable = tags.some(isUnusableTag);
    return this.meshes
      .filter((mesh) => {
        const have = this.tagsOf(mesh).map((tag) => tag.toLowerCase());
        return (showUnusable || !have.some(isUnusableTag)) &&
          (group === ALL_GROUPS || mesh.group === group) &&
          (!photographedOnly || this.isPhotographed(mesh)) &&
          wanted.every((tag) => have.includes(tag)) &&
          words.every((word) => mesh.path.includes(word) || have.some((tag) => tag.includes(word)));
      })
      .sort((a, b) => this.isPhotographed(b) - this.isPhotographed(a) || byPath(a, b));
  }
}
