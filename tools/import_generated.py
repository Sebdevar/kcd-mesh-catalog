"""Bring in generated pictures for the meshes, and their other materials, that have no photos.

    python tools/import_generated.py <folder>   (a checkout of the gh-pages branch of huester-dev/kcd-mesh-catalog)
    python tools/import_generated.py --prune    (only deletes the pictures that photos have replaced)

The folder holds data.js, listing each mesh with its picture number and those of its other materials, and img/.
Copies the pictures to generated/ and lists them in data/generated.json. A mesh or material with an entry in
data/shots.json (photos, blocked or unusable) gets none. Importing again replaces every generated picture.
"""
import json
import re
import shutil
import sys
import time
from pathlib import Path

from catalogue_files import (GENERATED_FILE, GENERATED_FOLDER, MESHES_FILE, ROOT, SHOTS_FILE, generated_keys,
                             generated_name, read_json, variant_key, write_json)

SOURCE = "https://github.com/huester-dev/kcd-mesh-catalog"
DOOR_PICTURE = re.compile(r"img/doors/\w+\.webp")


def read_items(text):
    """data.js (`const DATA={...};`) as {mesh path: (picture of its own look or None, {material path: picture})},
    the pictures relative to the folder."""
    data = json.loads(text[text.index("{"):text.rindex("}") + 1])

    def picture(number, look=None):
        return f"img/{number // 100:02d}/{number:05d}{'' if look is None else f'_{look:02d}'}.webp"

    items = {}
    for number, path, _group, size, _unfinished, variants, _material, *doors in data["items"]:
        # an item with no size has no picture; a door lists its front and back instead (as JPEG when they are photos)
        own = picture(number) if size else None
        if doors and doors[0]:
            own = doors[0][0] if DOOR_PICTURE.fullmatch(doors[0][0]) else None
        items[path.lower()] = (own, {data["mats"][material]: picture(number, look)
                                     for material, _uses, look in variants if look is not None})
    return items


def wanted_pictures(meshes, shots, items):
    """{shots.json key: picture} for every mesh, and mesh with another material, that has no entry in `shots`."""
    wanted = {}
    for mesh in meshes:
        path = mesh["path"]
        own_shot = shots.get(path, {})
        if path not in items or own_shot.get("blocked") or own_shot.get("unusable"):
            continue
        own, materials = items[path]
        if own and path not in shots:
            wanted[path] = own
        own_folder = mesh.get("material", "").rpartition("/")[0]
        for name in mesh.get("materials", []):
            folder = mesh.get("materialFolders", {}).get(name, own_folder)
            key = variant_key(path, name)
            if key not in shots and f"{folder}/{name}" in materials:
                wanted[key] = materials[f"{folder}/{name}"]
    return wanted


def listing(keys, version):
    """data/generated.json for these keys: under each mesh path, "" for its own look and the names of other materials."""
    looks = {}
    for key in sorted(keys):
        path, _, material = key.partition("#")
        looks.setdefault(path, []).append(material)
    return {"source": SOURCE, "v": version, "looks": looks}


def is_webp(path):
    with open(path, "rb") as file:
        head = file.read(12)
    return head[:4] == b"RIFF" and head[8:] == b"WEBP"


def delete_unlisted(keys, root=ROOT):
    """Deletes the pictures in generated/ that are for none of `keys`; returns how many."""
    listed = {generated_name(key) for key in keys}
    stray = [file for file in (root / GENERATED_FOLDER.name).glob("*.webp") if f"{GENERATED_FOLDER.name}/{file.name}" not in listed]
    for file in stray:
        file.unlink()
    return len(stray)


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    shots = read_json(SHOTS_FILE, {})
    if sys.argv[1] == "--prune":
        current = read_json(GENERATED_FILE, {})
        keys = {key for key in generated_keys(current) if key not in shots}
        version = current.get("v", 0)
    else:
        folder = Path(sys.argv[1])
        wanted = wanted_pictures(read_json(MESHES_FILE, []), shots, read_items((folder / "data.js").read_text(encoding="utf-8")))
        usable = {key: folder / picture for key, picture in wanted.items() if (folder / picture).is_file() and is_webp(folder / picture)}
        for key in sorted(wanted.keys() - usable.keys()):
            print(f"{key}: {wanted[key]} is missing or not a WebP picture, skipped")
        GENERATED_FOLDER.mkdir(exist_ok=True)
        for key, picture in usable.items():
            shutil.copyfile(picture, ROOT / generated_name(key))
        keys, version = usable.keys(), int(time.time())
    write_json(GENERATED_FILE, listing(keys, version), compact=True)
    deleted = delete_unlisted(keys)
    variants = sum("#" in key for key in keys)
    print(f"{len(keys) - variants} meshes and {variants} other materials have a generated picture; {deleted} old ones deleted")


if __name__ == "__main__":
    main()
