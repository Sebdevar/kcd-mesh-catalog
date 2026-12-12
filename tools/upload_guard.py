"""Decide whether an upload pull request may merge without review. Run by .github/workflows/upload-guard.yml
with main's code, never the pull request's.

    python tools/upload_guard.py <files.json> <head shots.json> <branch>

files.json is the pull request's file list from the GitHub API ([{"filename", "status"}, ...]); head shots.json is
data/shots.json as the pull request has it. Prints the problems and exits with an error if there are any.
"""
import json
import sys
from pathlib import Path

from catalogue_files import MAX_VARIANT_PHOTOS, SHOTS_FILE, VARIANT_MARK, image_name, mesh_paths, read_json, variant_keys

MAX_PHOTOS = 4
SHOTS_PATH = "data/shots.json"


def stem_branch(shot_key):
    """upload/<stem>, or upload/<stem>@<material> for a variant: the branch the relay names after photo 1."""
    return "upload/" + Path(image_name(shot_key, 1)).stem


def guard_problems(files, base_shots, head_shots, mesh_paths, branch, variants=frozenset()):
    """An upload may only add one new shots.json entry, plus that entry's photos: for a known mesh (in `mesh_paths`),
    or for a known variant ("<mesh path>#<material>", in `variants`) of a mesh that is not blocked or unusable on main.
    The entry must have no counterpart on main."""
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
    if not isinstance(entry, dict):
        return found + [f"the entry for {mesh} is not an object"]
    if VARIANT_MARK in mesh:
        most = MAX_VARIANT_PHOTOS
        own_path = mesh.partition(VARIANT_MARK)[0]
        own = base_shots.get(own_path)
        if mesh not in variants:
            found.append(f"{mesh} is not a material of that mesh in data/meshes.json")
        elif isinstance(own, dict) and (own.get("blocked") or own.get("unusable")):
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


def main(files_file, head_shots_file, branch):
    files = json.loads(Path(files_file).read_text(encoding="utf-8"))
    head_shots = json.loads(Path(head_shots_file).read_text(encoding="utf-8"))
    found = guard_problems(files, read_json(SHOTS_FILE, {}), head_shots, mesh_paths(), branch, variant_keys())
    for problem in found:
        print(f"- {problem}")
    if found:
        sys.exit(1)
    print("The upload only adds photos for a mesh, or a mesh with another material, that had none.")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    main(*sys.argv[1:])
