// The few GitHub REST calls the relay makes, signed in as the GitHub App's installation on the repository.
import { appJwt } from "./keys.js";

const API = "https://api.github.com";
export const UPLOAD_BRANCH_PREFIX = "upload/";

export class GitHubError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** The mesh paths in data/meshes.json at commit `sha`. */
export async function meshPathsAt(github, sha) {
  return new Set(JSON.parse(await github.fileText(sha, "data/meshes.json")).map((mesh) => mesh.path));
}

/** Each mesh path in data/meshes.json at commit `sha`, with the names of its other materials (none for most). */
export async function meshMaterialsAt(github, sha) {
  return new Map(JSON.parse(await github.fileText(sha, "data/meshes.json")).map((mesh) => [mesh.path, mesh.materials ?? []]));
}

/** A file's text at `ref`, or null when the ref or the file is missing. */
export async function fileTextIfPresent(github, ref, path) {
  try {
    return await github.fileText(ref, path);
  } catch (error) {
    if (error instanceof GitHubError && error.status === 404) return null;
    throw error;
  }
}

/** Base64 of bytes, in chunks so large photos do not overflow the argument list. */
export function base64(bytes) {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

export class GitHub {
  /** `fetch` is injected so the tests can stand in for GitHub. */
  constructor({ appId, privateKey, installationId, repo, fetch, now = () => Date.now() }) {
    Object.assign(this, { appId, privateKey, installationId, repo, fetch, now });
    this.installationToken = null;
  }

  async call(method, path, { body, token, accept = "application/vnd.github+json" } = {}) {
    const response = await this.fetch(`${API}${path}`, {
      method,
      headers: {
        Accept: accept,
        Authorization: `Bearer ${token ?? (await this.token())}`,
        "User-Agent": "kcd-mesh-catalog-relay",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) throw new GitHubError(response.status, `GitHub ${method} ${path}: ${response.status} ${await response.text()}`);
    if (response.status === 204) return null;
    return accept.endsWith(".raw") ? response.text() : response.json();
  }

  async token() {
    if (!this.installationToken || this.installationToken.expires - this.now() < 60_000) {
      const jwt = await appJwt(this.appId, this.privateKey, Math.floor(this.now() / 1000));
      const answer = await this.call("POST", `/app/installations/${this.installationId}/access_tokens`, { token: jwt });
      this.installationToken = { value: answer.token, expires: Date.parse(answer.expires_at) };
    }
    return this.installationToken.value;
  }

  async mainCommit() {
    const ref = await this.call("GET", `/repos/${this.repo}/git/ref/heads/main`);
    const commit = await this.call("GET", `/repos/${this.repo}/git/commits/${ref.object.sha}`);
    return { sha: commit.sha, tree: commit.tree.sha };
  }

  /** A file's text at a commit. The raw form also works past the 1 MB limit of the JSON form (meshes.json is larger). */
  fileText(sha, path) {
    return this.call("GET", `/repos/${this.repo}/contents/${path}?ref=${sha}`, { accept: "application/vnd.github.raw" });
  }

  /** The branch names (without "upload/") of the open upload pull requests from this repository:
   *  <stem> for a mesh, <stem>@<material> for one of its other materials. */
  async pendingStems() {
    const pulls = await this.call("GET", `/repos/${this.repo}/pulls?state=open&per_page=100`);
    return new Set(pulls
      .filter((pull) => pull.head.repo?.full_name === this.repo && pull.head.ref.startsWith(UPLOAD_BRANCH_PREFIX))
      .map((pull) => pull.head.ref.slice(UPLOAD_BRANCH_PREFIX.length)));
  }

  async deleteBranchIfPresent(branch) {
    try {
      await this.call("DELETE", `/repos/${this.repo}/git/refs/heads/${branch}`);
    } catch (error) {
      if (!(error instanceof GitHubError) || error.status !== 422 && error.status !== 404) throw error;
    }
  }

  /** Commits `files` ({path, base64} or {path, text}) on top of `parent`; returns the new commit's sha. Touches no branch. */
  async commitFiles({ parent, files, message }) {
    const tree = [];
    for (const file of files) {
      const blob = await this.call("POST", `/repos/${this.repo}/git/blobs`, {
        body: file.base64 ? { content: file.base64, encoding: "base64" } : { content: file.text, encoding: "utf-8" },
      });
      tree.push({ path: file.path, mode: "100644", type: "blob", sha: blob.sha });
    }
    const newTree = await this.call("POST", `/repos/${this.repo}/git/trees`, { body: { base_tree: parent.tree, tree } });
    const commit = await this.call("POST", `/repos/${this.repo}/git/commits`, { body: { message, tree: newTree.sha, parents: [parent.sha] } });
    return commit.sha;
  }

  /** Creates the branch at `sha`; returns false if it already exists. */
  async createBranch(branch, sha) {
    try {
      await this.call("POST", `/repos/${this.repo}/git/refs`, { body: { ref: `refs/heads/${branch}`, sha } });
      return true;
    } catch (error) {
      if (error instanceof GitHubError && error.status === 422) return false;
      throw error;
    }
  }

  /** Points an existing branch at `sha`, discarding what it had. */
  async moveBranch(branch, sha) {
    await this.call("PATCH", `/repos/${this.repo}/git/refs/heads/${branch}`, { body: { sha, force: true } });
  }

  /** The {number, url} of the first open pull request from `branch`, or null. */
  async openPullForBranch(branch) {
    const owner = this.repo.split("/")[0];
    const pulls = await this.call("GET", `/repos/${this.repo}/pulls?state=open&head=${owner}:${branch}`);
    return pulls[0] ? { number: pulls[0].number, url: pulls[0].html_url } : null;
  }

  async closePull(number) {
    await this.call("PATCH", `/repos/${this.repo}/pulls/${number}`, { body: { state: "closed" } });
  }

  async openPull({ branch, title, body }) {
    const pull = await this.call("POST", `/repos/${this.repo}/pulls`, { body: { title, head: branch, base: "main", body } });
    return pull.html_url;
  }
}
