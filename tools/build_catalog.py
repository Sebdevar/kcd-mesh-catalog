"""Build data/meshes.json from the game's archives.

Usage:
    python tools/build_catalog.py "E:/steamlibrary/steamapps/common/kingdomcomedeliverance2/Data"

Reads only the file lists inside the .pak archives (they are zip files): every mesh (.cgf) in
*Objects*.pak, plus the animated doors (.cdf) in *Characters*.pak, which the editor places like meshes.
Skips level-of-detail copies, shadow proxies and designer helper folders.
"""
import re
import sys
import zipfile
from pathlib import Path

from catalogue_files import MESHES_FILE, TAGS_FILE, read_json, write_json, write_tags

DOORS_FOLDER = "objects/characters/assets/doors/"

SKIPPED_FOLDERS = (
    "objects/special/",
    "objects/intermediates/",
    "objects/custom_hlods/",
    "objects/ui/",
    "objects/particles/",
    "objects/panorama/",
    "objects/animation_props/",
    "objects/default/",
    "objects/helpers/",
    "objects/preproduction/",
    "objects/test_souradnice/",
    "objects/uberlods/",
)
SKIPPED_NAME_WORDS = ("proxy", "occluder", "collision", "dummy")
LOD_COPY = re.compile(r"_lod\d")

# The filter buttons on the site, first matching folder wins.
GROUPS = [
    (DOORS_FOLDER, "Doors"),
    ("objects/manmade/common_fixtures/doors/", "Doors"),
    ("objects/manmade/structures/", "Structures"),
    ("objects/manmade/common_furniture/", "Furniture"),
    ("objects/manmade/common_decorations/", "Decorations"),
    ("objects/manmade/common_fixtures/", "Fixtures"),
    ("objects/manmade/common_illumination/", "Lighting"),
    ("objects/manmade/common_tools/", "Tools"),
    ("objects/manmade/task_specific_props/", "Work props"),
    ("objects/manmade/food/", "Food"),
    ("objects/manmade/weapons/", "Weapons"),
    ("objects/manmade/vehicles/", "Vehicles"),
    ("objects/manmade/stashes/", "Stashes"),
    ("objects/manmade/", "Other manmade"),
    ("objects/natural/vegetation/", "Vegetation"),
    ("objects/natural/rocks/", "Rocks"),
    ("objects/natural/stones/", "Rocks"),
    ("objects/natural/", "Nature"),
    ("objects/quest_items/", "Quest items"),
]


def files_in_archives(data_dir, archive_pattern):
    """Lower-case, forward-slash paths of every file in the matching archives."""
    for archive in sorted(Path(data_dir).glob(archive_pattern)):
        with zipfile.ZipFile(archive) as zip_file:
            for name in zip_file.namelist():
                yield name.replace("\\", "/").lower()


def is_wanted(path, name):
    return not (path.startswith(SKIPPED_FOLDERS)
                or LOD_COPY.search(name)
                or any(word in name for word in SKIPPED_NAME_WORDS))


def group_of(path):
    return next((group for folder, group in GROUPS if path.startswith(folder)), "Other")


def catalogue_entry(path):
    folder, _, file_name = path.rpartition("/")
    return {
        "path": path,
        "name": Path(file_name).stem,
        "folder": folder.removeprefix("objects/"),
        "group": group_of(path),
    }


def pruned_tags(tags, paths):
    """The tags of only those meshes still in the catalogue (a game update can remove some)."""
    return {path: names for path, names in tags.items() if path in paths}


def prune_tags_file(paths):
    """Drop tags of meshes no longer in `paths` from data/tags.json, rewriting it only when something was dropped."""
    tags = read_json(TAGS_FILE, {})
    if not isinstance(tags, dict):
        print(f"warning: {TAGS_FILE} is not an object, left alone")
        return
    kept = pruned_tags(tags, paths)
    if kept != tags:
        write_tags(TAGS_FILE, kept)
        print(f"{len(tags) - len(kept)} meshes no longer in the game dropped from {TAGS_FILE}")


def main(data_dir):
    meshes = {path for path in files_in_archives(data_dir, "*Objects*.pak") if path.endswith(".cgf")}
    doors = {path for path in files_in_archives(data_dir, "*Characters*.pak")
             if path.startswith(DOORS_FOLDER) and path.endswith(".cdf")}
    entries = [catalogue_entry(path) for path in sorted(meshes | doors)
               if is_wanted(path, Path(path).stem)]

    write_json(MESHES_FILE, entries, compact=True)
    print(f"{len(entries)} meshes -> {MESHES_FILE}")
    prune_tags_file({entry["path"] for entry in entries})


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
