"""Decide whether an upload pull request may merge without review. Run by .github/workflows/upload-guard.yml
with main's code, never the pull request's.

    python tools/upload_guard.py <files.json> <head shots.json> <branch>

files.json is the pull request's file list from the GitHub API ([{"filename", "status"}, ...]); head shots.json is
data/shots.json as the pull request has it. Prints the problems and exits with an error if there are any.

The pull request's changes are judged against the commit the relay built it on: the head commit's only parent, which
must already be on main. Two uploads sent seconds apart are built on the same main, so once the first merges, main has
an entry the second never saw; compared with main, the second would seem to remove it. The squash merge applies only
what the pull request changed since that commit, so that is what is checked. The new entry must still be missing on
main. The workflow's GH_TOKEN, REPO and HEAD_SHA say where to read that commit; without them, or when the commit is
not a single commit on top of main, main's shots.json is used, which only refuses more.
"""
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

from catalogue_files import MAX_VARIANT_PHOTOS, SHOTS_FILE, VARIANT_MARK, image_name, mesh_paths, read_json, variant_keys

MAX_PHOTOS = 4
SHOTS_PATH = "data/shots.json"


def stem_branch(shot_key):
    """upload/<stem>, or upload/<stem>@<material> for a variant: the branch the relay names after photo 1."""
    return "upload/" + Path(image_name(shot_key, 1)).stem


def guard_problems(files, base_shots, head_shots, mesh_paths, branch, variants=frozenset(), main_shots=None):
    """An upload may only add one new shots.json entry, plus that entry's photos: for a known mesh (in `mesh_paths`),
    or for a known variant ("<mesh path>#<material>", in `variants`) of a mesh that is not blocked or unusable on main.
    `base_shots` is shots.json in the commit the upload was built on, `main_shots` main's now (the same when omitted).
    Nothing in `base_shots` may change, and the new entry must be missing from both."""
    main_shots = base_shots if main_shots is None else main_shots
    found = []
    for path, entry in base_shots.items():
        if path not in head_shots:
            found.append(f"removes the entry for {path}")
        elif head_shots[path] != entry:
            found.append(f"changes the entry for {path}")
    added = [path for path in head_shots if path not in base_shots]
    if not added:
        return found + ["adds no entry to data/shots.json"]
    if len(added) > 1:
        return found + [f"adds entries for {len(added)} meshes; an upload adds one"]

    mesh = added[0]  # the shots.json key: a mesh path, or a variant's "<mesh path>#<material>"
    entry = head_shots[mesh]
    if mesh in main_shots:
        found.append(f"{mesh} got an entry on main after this upload was sent")
    if not isinstance(entry, dict):
        return found + [f"the entry for {mesh} is not an object"]
    if VARIANT_MARK in mesh:
        most = MAX_VARIANT_PHOTOS
        own_path = mesh.partition(VARIANT_MARK)[0]
        closed = any(isinstance(own, dict) and (own.get("blocked") or own.get("unusable"))
                     for own in (main_shots.get(own_path), base_shots.get(own_path)))
        if mesh not in variants:
            found.append(f"{mesh} is not a material of that mesh in data/meshes.json")
        elif closed:
            found.append(f"{own_path} is closed to uploads, so are its other materials")
    else:
        most = MAX_PHOTOS
        if mesh not in mesh_paths:
            found.append(f"{mesh} is not in data/meshes.json")
    if branch != stem_branch(mesh):
        found.append(f"branch should be {stem_branch(mesh)}, not {branch}")
    if set(entry) != {"photos", "v"}:
        found.append(f"the entry for {mesh} may hold only photos and v")
    photos = entry.get("photos", [])
    if not isinstance(photos, list) or not 1 <= len(photos) <= most or photos != [image_name(mesh, n) for n in range(1, len(photos) + 1)]:
        found.append(f"the entry for {mesh} must list 1 to {most} photos named {image_name(mesh, 1)}, ...")
        photos = photos if isinstance(photos, list) else []

    expected = {SHOTS_PATH: "modified", **{photo: "added" for photo in photos if isinstance(photo, str)}}
    changed = {file["filename"]: file["status"] for file in files}
    for name, status in changed.items():
        if expected.get(name) != status:
            found.append(f"changes {name}, which uploads may not touch" if name not in expected else f"{name} is {status}, not {expected[name]}")
    for name in expected:
        if name not in changed:
            found.append(f"does not change {name}" if name == SHOTS_PATH else f"does not add {name}")
    return found


def github_api(token, repo):
    """A function reading a path under /repos/<repo> from the GitHub API: JSON, or the raw file with raw=True."""
    def call(path, raw=False):
        request = urllib.request.Request(f"https://api.github.com/repos/{repo}{path}", headers={
            "Accept": "application/vnd.github.raw" if raw else "application/vnd.github+json",
            "Authorization": f"Bearer {token}",
            "X-GitHub-Api-Version": "2022-11-28",
        })
        with urllib.request.urlopen(request) as response:
            text = response.read().decode()
        return text if raw else json.loads(text)
    return call


def built_on_shots(api, head_sha):
    """(shots.json in the commit the upload was built on, why not): that commit is the head commit's only parent, and it
    must be on main, so the squash merge applies exactly the head commit's changes. (None, reason) otherwise."""
    parents = api(f"/git/commits/{head_sha}")["parents"]
    if len(parents) != 1:
        return None, f"the head commit has {len(parents)} parents; an upload is one commit"
    parent = parents[0]["sha"]
    # "ahead" or "identical": main contains the parent
    if api(f"/compare/{parent}...main")["status"] not in ("ahead", "identical"):
        return None, f"the upload is not one commit on top of main (its parent {parent[:7]} is not on main)"
    return json.loads(api(f"/contents/{SHOTS_PATH}?ref={parent}", raw=True)), None


def main(files_file, head_shots_file, branch):
    files = json.loads(Path(files_file).read_text(encoding="utf-8"))
    head_shots = json.loads(Path(head_shots_file).read_text(encoding="utf-8"))
    main_shots = read_json(SHOTS_FILE, {})
    base_shots = main_shots
    if all(os.environ.get(name) for name in ("GH_TOKEN", "REPO", "HEAD_SHA")):
        try:
            shots, why_not = built_on_shots(github_api(os.environ["GH_TOKEN"], os.environ["REPO"]), os.environ["HEAD_SHA"])
        except (urllib.error.URLError, ValueError, KeyError) as error:
            shots, why_not = None, f"could not read it: {error}"
        if shots is None:
            print(f"Comparing with main instead of the commit the upload was built on: {why_not}")
        else:
            base_shots = shots
    found = guard_problems(files, base_shots, head_shots, mesh_paths(), branch, variant_keys(), main_shots)
    for problem in found:
        print(f"- {problem}")
    if found:
        sys.exit(1)
    print("The upload only adds photos for a mesh, or a mesh with another material, that had none.")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    main(*sys.argv[1:])
