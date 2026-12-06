"""Add a photo to the catalogue, or mark a mesh unusable.

    python tools/add_shot.py <mesh path> <image file> [note]
    python tools/add_shot.py <mesh path> --unusable [note]
    python tools/add_shot.py <mesh path> <image file> --back   (photo of the other side)

Copies the image to img/<mesh name>.jpg and records it in data/shots.json.
"""
import json
import os
import shutil
import sys
import time

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SHOTS = os.path.join(ROOT, "data", "shots.json")
MESHES = os.path.join(ROOT, "data", "meshes.json")


def main(args):
    if len(args) < 2:
        sys.exit(__doc__)
    back = "--back" in args
    args = [a for a in args if a != "--back"]
    path, src, note = args[0].lower(), args[1], " ".join(args[2:])
    known = {m["path"] for m in json.load(open(MESHES, encoding="utf-8"))}
    if path not in known:
        sys.exit(f"not in data/meshes.json: {path}")
    shots = json.load(open(SHOTS, encoding="utf-8")) if os.path.exists(SHOTS) else {}
    # a back photo is added to the existing entry; a front photo replaces it but keeps the back
    old = shots.get(path, {})
    entry = dict(old) if back else ({"back": old["back"]} if "back" in old else {})
    if src == "--unusable":
        entry["unusable"] = True
    else:
        # the folder keeps names unique: furniture/barrels/barrel_a -> furniture__barrels__barrel_a.jpg
        rel = path[len("objects/"):-len(".cgf")].replace("/", "__")
        dest = os.path.join("img", rel + ("__back" if back else "") + ".jpg")
        shutil.copyfile(src, os.path.join(ROOT, dest))
        entry["back" if back else "img"] = dest.replace("\\", "/")
    if note:
        entry["note"] = note
    entry["v"] = int(time.time())  # changes the image URLs so browsers fetch the new photo
    shots[path] = entry
    with open(SHOTS, "w", encoding="utf-8") as f:
        json.dump(dict(sorted(shots.items())), f, indent=2)
    print(f"{path}: {entry}")


if __name__ == "__main__":
    main(sys.argv[1:])
