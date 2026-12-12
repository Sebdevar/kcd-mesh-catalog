"""Rebuild upload pull requests that no longer merge cleanly. Run by .github/workflows/upload-rebuild.yml after
every push to main, signed in as the upload App (GH_TOKEN), so the new commits start CI and count as the App's.

    python tools/rebuild_uploads.py

Two uploads for neighbouring meshes add their shots.json entries at the same spot, so once one merges the other
conflicts. Its entry follows from its photos, so it is rebuilt as a single new commit on top of main: the same
photos plus main's shots.json with its entry added. If its mesh got an entry on main meanwhile, it is closed instead.
An upload of a mesh with another material (branch upload/<stem>@<material>, entry "<mesh path>#<material>") is
rebuilt the same way: only its own entry counts, so it is closed when that variant, not the mesh, got an entry.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request

API = "https://api.github.com"
SHOTS_PATH = "data/shots.json"


def added_entries(base_shots, head_shots):
    """The entries a pull request adds to shots.json."""
    return {path: entry for path, entry in head_shots.items() if path not in base_shots}


def rebuilt_shots(main_shots, base_shots, head_shots):
    """main's shots with the pull request's entries added, or None if one of its keys (a mesh, or a mesh with another
    material) has an entry on main now."""
    added = added_entries(base_shots, head_shots)
    if any(path in main_shots for path in added):
        return None
    return {**main_shots, **added}


def shots_text(shots):
    """shots.json as tools/catalogue_files.py writes it."""
    return json.dumps(dict(sorted(shots.items())), indent=2)


class GitHub:
    def __init__(self, token, repo):
        self.token, self.repo = token, repo

    def call(self, method, path, body=None, raw=False):
        request = urllib.request.Request(
            f"{API}/repos/{self.repo}{path}", method=method,
            data=json.dumps(body).encode() if body is not None else None,
            headers={
                "Accept": "application/vnd.github.raw" if raw else "application/vnd.github+json",
                "Authorization": f"Bearer {self.token}",
                "X-GitHub-Api-Version": "2022-11-28",
            })
        with urllib.request.urlopen(request) as response:
            text = response.read().decode()
        return text if raw else (json.loads(text) if text else None)

    def shots_at(self, sha):
        return json.loads(self.call("GET", f"/contents/{SHOTS_PATH}?ref={sha}", raw=True))

    def mergeable(self, number):
        """GitHub works this out in the background: ask until it knows."""
        for _ in range(10):
            pull = self.call("GET", f"/pulls/{number}")
            if pull["mergeable"] is not None:
                return pull["mergeable"]
            time.sleep(3)
        return None


def rebuild(github, pull):
    number, branch, head_sha = pull["number"], pull["head"]["ref"], pull["head"]["sha"]
    head_commit = github.call("GET", f"/git/commits/{head_sha}")
    base_shots = github.shots_at(head_commit["parents"][0]["sha"])
    head_shots = github.shots_at(head_sha)
    main_sha = github.call("GET", "/git/ref/heads/main")["object"]["sha"]
    main_commit = github.call("GET", f"/git/commits/{main_sha}")
    shots = rebuilt_shots(github.shots_at(main_sha), base_shots, head_shots)
    if shots is None:
        github.call("POST", f"/issues/{number}/comments", {"body": "Closed: this mesh (or this look of it) got photos on main in the meantime."})
        github.call("PATCH", f"/pulls/{number}", {"state": "closed"})
        github.call("DELETE", f"/git/refs/heads/{branch}")
        print(f"#{number}: closed, its mesh has photos now")
        return
    files = [f for f in github.call("GET", f"/pulls/{number}/files?per_page=100") if f["filename"] != SHOTS_PATH]
    tree = [{"path": f["filename"], "mode": "100644", "type": "blob", "sha": f["sha"]} for f in files]
    tree.append({"path": SHOTS_PATH, "mode": "100644", "type": "blob", "content": shots_text(shots)})
    new_tree = github.call("POST", "/git/trees", {"base_tree": main_commit["tree"]["sha"], "tree": tree})
    commit = github.call("POST", "/git/commits", {"message": pull["title"], "tree": new_tree["sha"], "parents": [main_sha]})
    github.call("PATCH", f"/git/refs/heads/{branch}", {"sha": commit["sha"], "force": True})
    print(f"#{number}: rebuilt on {main_sha[:7]}")


def main():
    github = GitHub(os.environ["GH_TOKEN"], os.environ["REPO"])
    pulls = github.call("GET", "/pulls?state=open&per_page=100")
    uploads = [p for p in pulls if p["head"]["ref"].startswith("upload/") and (p["head"]["repo"] or {}).get("full_name") == github.repo]
    failed = False
    for pull in uploads:
        mergeable = github.mergeable(pull["number"])
        if mergeable is False:
            try:
                rebuild(github, pull)
            except urllib.error.HTTPError as error:
                failed = True
                print(f"#{pull['number']}: {error} {error.read().decode()}", file=sys.stderr)
        else:
            print(f"#{pull['number']}: {'merges cleanly' if mergeable else 'GitHub has not worked out whether it merges; left as it is'}")
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
