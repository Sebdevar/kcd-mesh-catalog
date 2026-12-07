"""Decide whether the nightly tags copy may merge without review. Run by .github/workflows/upload-guard.yml
with main's code, never the pull request's.

    python tools/tags_guard.py <files.json> <head tags.json> <branch>

files.json is the pull request's file list from the GitHub API ([{"filename", "status"}, ...]); head tags.json is
data/tags.json as the pull request has it. Prints the problems and exits with an error if there are any.
"""
import json
import sys
from pathlib import Path

from catalogue_files import mesh_paths
from check_data import tag_problems

TAGS_PATH = "data/tags.json"
BRANCH = "tags/snapshot"


def scope_problems(files, branch):
    """Problems with where the copy comes from and which files it changes."""
    found = []
    if branch != BRANCH:
        found.append(f"branch should be {BRANCH}, not {branch}")
    changed = {file["filename"]: file["status"] for file in files}
    for name, status in changed.items():
        if name != TAGS_PATH:
            found.append(f"changes {name}, which the tags copy may not touch")
        elif status not in ("modified", "added"):
            found.append(f"{TAGS_PATH} is {status}, not modified or added")
    if TAGS_PATH not in changed:
        found.append(f"does not change {TAGS_PATH}")
    return found


def tags_guard_problems(files, head_tags, mesh_paths, branch):
    """The nightly copy may only change data/tags.json, on its own branch, to tags that pass the data check."""
    found = scope_problems(files, branch)
    if head_tags == {}:
        found.append(f"empties {TAGS_PATH} (would remove every tag); merge by hand if intended")
    return found + tag_problems(mesh_paths, head_tags)


def main(files_file, head_tags_file, branch):
    files = json.loads(Path(files_file).read_text(encoding="utf-8"))
    try:
        head_tags = json.loads(Path(head_tags_file).read_text(encoding="utf-8"))
    except ValueError:
        found = scope_problems(files, branch) + [f"{TAGS_PATH} is not valid JSON"]
    else:
        found = tags_guard_problems(files, head_tags, mesh_paths(), branch)
    for problem in found:
        print(f"- {problem}")
    if found:
        sys.exit(1)
    print("The tags copy only changes data/tags.json, and the tags pass the data check.")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    main(*sys.argv[1:])
