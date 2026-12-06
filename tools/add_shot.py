"""Add a photo to the catalogue, or mark a mesh unusable.

    python tools/add_shot.py <mesh path> <image file> [note ...]
    python tools/add_shot.py <mesh path> <image file> --back   (photo of the other side)
    python tools/add_shot.py <mesh path> --unusable [note ...]

Copies the image to img/ and records it in data/shots.json.
"""
import argparse
import json
import shutil
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SHOTS_FILE = ROOT / "data" / "shots.json"
MESHES_FILE = ROOT / "data" / "meshes.json"


def read_json(path, default):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


def image_name(mesh_path, back):
    """objects/manmade/barrels/barrel_a.cgf -> img/manmade__barrels__barrel_a.jpg (the folder keeps names unique)."""
    stem = str(Path(mesh_path).with_suffix("")).replace("\\", "/").removeprefix("objects/")
    return f"img/{stem.replace('/', '__')}{'__back' if back else ''}.jpg"


def updated_entry(old_entry, image, back, unusable, note):
    """A back photo is added to the existing entry; anything else replaces it but keeps the back photo."""
    entry = dict(old_entry) if back else {k: v for k, v in old_entry.items() if k == "back"}
    if unusable:
        entry["unusable"] = True
    if image:
        entry["back" if back else "img"] = image
    if note:
        entry["note"] = note
    entry["v"] = int(time.time())  # changes the image URLs so browsers fetch the new photo
    return entry


def main():
    parser = argparse.ArgumentParser(usage=__doc__)
    parser.add_argument("mesh_path", type=str.lower)
    parser.add_argument("image", nargs="?")
    parser.add_argument("note", nargs="*")
    parser.add_argument("--back", action="store_true", help="the photo shows the other side")
    parser.add_argument("--unusable", action="store_true", help="hide the mesh from the catalogue")
    args = parser.parse_args()
    if args.unusable and args.image:  # no image with --unusable: the first word is part of the note
        args.note.insert(0, args.image)
        args.image = None
    if not args.image and not args.unusable:
        parser.error("give an image file or --unusable")

    known_paths = {mesh["path"] for mesh in read_json(MESHES_FILE, [])}
    if args.mesh_path not in known_paths:
        parser.error(f"not in data/meshes.json: {args.mesh_path}")

    image = None
    if args.image:
        image = image_name(args.mesh_path, args.back)
        shutil.copyfile(args.image, ROOT / image)

    shots = read_json(SHOTS_FILE, {})
    entry = updated_entry(shots.get(args.mesh_path, {}), image, args.back, args.unusable, " ".join(args.note))
    shots[args.mesh_path] = entry
    SHOTS_FILE.write_text(json.dumps(dict(sorted(shots.items())), indent=2), encoding="utf-8")
    print(f"{args.mesh_path}: {entry}")


if __name__ == "__main__":
    main()
