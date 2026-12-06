"""Decide whether an upload pull request may merge without review. Run by .github/workflows/upload-guard.yml
with main's code, never the pull request's.

    python tools/upload_guard.py <files.json> <head shots.json> <branch>

files.json is the pull request's file list from the GitHub API ([{"filename", "status"}, ...]); head shots.json is
data/shots.json as the pull request has it. Prints the problems and exits with an error if there are any.
"""
import json
import sys
from pathlib import Path

from catalogue_files import SHOTS_FILE, image_name, mesh_paths, read_json

MAX_PHOTOS = 4
SHOTS_PATH = "data/shots.json"


def stem_branch(mesh_path):
    """upload/<stem>: the branch the relay names after the mesh."""
    return "upload/" + Path(image_name(mesh_path, 1)).stem


def guard_problems(files, base_shots, head_shots, mesh_paths, branch):
    """An upload may only add one new shots.json entry, for a known mesh with no entry on main, plus that entry's photos."""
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

    mesh = added[0]
    entry = head_shots[mesh]
    if mesh not in mesh_paths:
        found.append(f"{mesh} is not in data/meshes.json")
    if branch != stem_branch(mesh):
        found.append(f"branch should be {stem_branch(mesh)}, not {branch}")
    if set(entry) != {"photos", "v"}:
        found.append(f"the entry for {mesh} may hold only photos and v")
    photos = entry.get("photos", [])
    if not 1 <= len(photos) <= MAX_PHOTOS or photos != [image_name(mesh, n) for n in range(1, len(photos) + 1)]:
        found.append(f"the entry for {mesh} must list 1 to {MAX_PHOTOS} photos named {image_name(mesh, 1)}, ...")

    expected = {SHOTS_PATH: "modified", **{photo: "added" for photo in photos}}
    changed = {file["filename"]: file["status"] for file in files}
    for name, status in changed.items():
        if expected.get(name) != status:
            found.append(f"changes {name}, which uploads may not touch" if name not in expected else f"{name} is {status}, not {expected[name]}")
    for name in expected:
        if name not in changed:
            found.append(f"does not change {name}" if name == SHOTS_PATH else f"does not add {name}")
    return found


def main(files_file, head_shots_file, branch):
    files = json.loads(Path(files_file).read_text(encoding="utf-8"))
    head_shots = json.loads(Path(head_shots_file).read_text(encoding="utf-8"))
    found = guard_problems(files, read_json(SHOTS_FILE, {}), head_shots, mesh_paths(), branch)
    for problem in found:
        print(f"- {problem}")
    if found:
        sys.exit(1)
    print("The upload only adds photos for a mesh that had none.")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    main(*sys.argv[1:])
