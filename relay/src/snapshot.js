// The nightly copy of the live tags (D1) into data/tags.json, as a pull request the guard workflow merges.
import { GitHubError } from "./github.js";
import { readTags } from "./tags-db.js";

export const SNAPSHOT_BRANCH = "tags/snapshot";
export const TAGS_PATH = "data/tags.json";

const byName = (a, b) => a.toLowerCase().localeCompare(b.toLowerCase()) || (a < b ? -1 : a > b ? 1 : 0);

/** Only the known meshes with at least one tag; keys sorted, tags sorted ignoring case. */
export function snapshotOf(meshes, meshPaths) {
  const snapshot = {};
  for (const path of Object.keys(meshes).filter((p) => meshPaths.has(p) && meshes[p].length > 0).sort()) {
    snapshot[path] = [...meshes[path]].sort(byName);
  }
  return snapshot;
}

/** The file's text. */
export function snapshotText(snapshot) {
  return JSON.stringify(snapshot, null, 2) + "\n";
}

/** The parsed tags.json on `main`; a missing file counts as no tags. */
async function tagsOnMain(github, sha) {
  try {
    return JSON.parse(await github.fileText(sha, TAGS_PATH));
  } catch (error) {
    if (error instanceof GitHubError && error.status === 404) return {};
    throw error;
  }
}

/** The tags.json text on a branch, or null when the branch or the file is missing. */
async function textOnBranch(github, branch) {
  try {
    return await github.fileText(branch, TAGS_PATH);
  } catch (error) {
    if (error instanceof GitHubError && error.status === 404) return null;
    throw error;
  }
}

/** Copies the tags in D1 into data/tags.json on the branch tags/snapshot with a pull request. Returns what it did. */
export async function runSnapshot({ db, github, now = new Date() }) {
  const day = new Date(now).toISOString().slice(0, 10);
  const main = await github.mainCommit();
  const known = new Set(JSON.parse(await github.fileText(main.sha, "data/meshes.json")).map((mesh) => mesh.path));
  const snapshot = snapshotOf((await readTags(db)).meshes, known);
  const current = await tagsOnMain(github, main.sha);
  const text = snapshotText(snapshot);
  const open = await github.openPullForBranch(SNAPSHOT_BRANCH);
  if (text === snapshotText(snapshotOf(current, new Set(Object.keys(current))))) {
    if (!open) return "unchanged";
    // an earlier copy that never merged would bring back stale tags
    await github.closePull(open.number);
    await github.deleteBranchIfPresent(SNAPSHOT_BRANCH);
    return "closed";
  }
  // the open pull request already carries these tags: a new commit would only re-run the checks
  if (open && (await textOnBranch(github, SNAPSHOT_BRANCH)) === text) return "unchanged";

  const commit = await github.commitFiles({
    parent: main,
    files: [{ path: TAGS_PATH, text }],
    message: `Tags snapshot ${day}`,
  });
  if (open) {
    await github.moveBranch(SNAPSHOT_BRANCH, commit);
    return "updated";
  }
  await github.deleteBranchIfPresent(SNAPSHOT_BRANCH);
  await github.createBranch(SNAPSHOT_BRANCH, commit);
  await github.openPull({
    branch: SNAPSHOT_BRANCH,
    title: "Tags snapshot",
    body: `The nightly copy of the live tags (${day}). It merges by itself once the guard approves it and the checks pass.`,
  });
  return "opened";
}
