"""Decide whether the nightly tags copy may merge without review. Run by .github/workflows/upload-guard.yml
with main's code, never the pull request's.

    python tools/tags_guard.py <files.json> <head tags.json> <branch>

files.json is the pull request's file list from the GitHub API ([{"filename", "status"}, ...]); head tags.json is
data/tags.json as the pull request has it. main's own data/tags.json (the workflow checks out main) is read to
refuse a copy that drops most tags. Prints the problems and exits with an error if there are any.
"""
import json
import sys
from pathlib import Path

from catalogue_files import TAGS_FILE, mesh_paths, read_json
from check_data import tag_problems

TAGS_PATH = "data/tags.json"
BRANCH = "tags/snapshot"
MIN_PAIRS_TO_COMPARE = 20  # below this on main, a big drop is too likely to be ordinary owner edits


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


def pair_count(tags):
    """The number of mesh-tag pairs in a tags copy; 0 for anything that is not a tags object."""
    if not isinstance(tags, dict):
        return 0
    return sum(len(names) for names in tags.values() if isinstance(names, list))


def tags_guard_problems(files, head_tags, mesh_paths, branch, main_tags=None):
    """The nightly copy may only change data/tags.json, on its own branch, to tags that pass the data check, and may
    not drop to fewer than half of main's mesh-tag pairs when main has at least 20 (`main_tags` None skips that)."""
    found = scope_problems(files, branch)
    if head_tags == {}:
        found.append(f"empties {TAGS_PATH} (would remove every tag); merge by hand if intended")
    elif isinstance(head_tags, dict) and main_tags is not None:
        head, main = pair_count(head_tags), pair_count(main_tags)
        if main >= MIN_PAIRS_TO_COMPARE and head * 2 < main:
            found.append(f"drops most tags: {head} mesh-tag pairs, down from {main} on main; the owner can merge by hand if intended")
    return found + tag_problems(mesh_paths, head_tags)


def main(files_file, head_tags_file, branch):
    files = json.loads(Path(files_file).read_text(encoding="utf-8"))
    try:
        head_tags = json.loads(Path(head_tags_file).read_text(encoding="utf-8"))
    except ValueError:
        found = scope_problems(files, branch) + [f"{TAGS_PATH} is not valid JSON"]
    else:
        found = tags_guard_problems(files, head_tags, mesh_paths(), branch, read_json(TAGS_FILE, {}))
    for problem in found:
        print(f"- {problem}")
    if found:
        sys.exit(1)
    print("The tags copy only changes data/tags.json, and the tags pass the data check.")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    main(*sys.argv[1:])
