"""Build data/meshes.json from the game's object archives.

Usage:
    python tools/build_catalog.py "E:/steamlibrary/steamapps/common/kingdomcomedeliverance2/Data"

Reads only the file lists inside IPL_Objects-part*.pak (they are zip files), plus the
animated doors (.cdf) from IPL_Characters-part*.pak.
Skips level-of-detail copies, shadow proxies and designer helper folders.
"""
import glob
import json
import os
import re
import sys
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "data", "meshes.json")

SKIP_PREFIXES = (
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
SKIP_WORDS = ("proxy", "occluder", "collision", "dummy")

# top-level groups shown as filters on the site
GROUPS = [
    ("objects/characters/assets/doors/", "Doors"),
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
    ("", "Other"),
]


def group_of(path):
    for prefix, name in GROUPS:
        if path.startswith(prefix):
            return name
    return "Other"


def main(data_dir):
    paths = set()
    for pak in sorted(glob.glob(os.path.join(data_dir, "*Objects*.pak"))):
        with zipfile.ZipFile(pak) as z:
            for name in z.namelist():
                n = name.replace("\\", "/").lower()
                if n.endswith(".cgf"):
                    paths.add(n)
    # animated doors are character files (.cdf); the editor places them like meshes
    for pak in sorted(glob.glob(os.path.join(data_dir, "*Characters*.pak"))):
        with zipfile.ZipFile(pak) as z:
            for name in z.namelist():
                n = name.replace("\\", "/").lower()
                if n.startswith("objects/characters/assets/doors/") and n.endswith(".cdf"):
                    paths.add(n)

    items = []
    for p in sorted(paths):
        leaf = p.rsplit("/", 1)[-1][:-4]
        if re.search(r"_lod\d", leaf) or p.startswith(SKIP_PREFIXES):
            continue
        if any(w in leaf for w in SKIP_WORDS):
            continue
        folder = p.rsplit("/", 1)[0]
        items.append({
            "path": p,
            "name": leaf,
            "folder": folder[len("objects/"):] if folder.startswith("objects/") else folder,
            "group": group_of(p),
        })

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(items, f, separators=(",", ":"))
    print(f"{len(items)} meshes -> {os.path.normpath(OUT)}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
