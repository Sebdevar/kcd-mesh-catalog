// The nightly copy of the live tags (D1) into data/tags.json, as a pull request the guard workflow merges.
import { fileTextIfPresent, meshPathsAt } from "./github.js";
import { dayOf } from "./http.js";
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

/** Copies the tags in D1 into data/tags.json on the branch tags/snapshot with a pull request. Returns what it did. */
export async function runSnapshot({ db, github, now = new Date() }) {
  const day = dayOf(now);
  const main = await github.mainCommit();
  const snapshot = snapshotOf((await readTags(db)).meshes, await meshPathsAt(github, main.sha));
  // a missing tags.json on main counts as no tags
  const current = JSON.parse((await fileTextIfPresent(github, main.sha, TAGS_PATH)) ?? "{}");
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
  if (open && (await fileTextIfPresent(github, SNAPSHOT_BRANCH, TAGS_PATH)) === text) return "unchanged";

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
