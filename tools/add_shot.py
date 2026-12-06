"""Add a photo to the catalogue, or mark a mesh unusable.

    python tools/add_shot.py <mesh path> <image file> [note ...]
    python tools/add_shot.py <mesh path> <image file> --back   (photo of the other side)
    python tools/add_shot.py <mesh path> --unusable [note ...]

Copies the image to img/ and records it in data/shots.json.
"""
import argparse
import shutil
import time

from catalogue_files import ROOT, SHOTS_FILE, image_name, mesh_paths, read_json, write_json


def updated_entry(old_entry, image, back, unusable, note):
    """A back photo or the unusable mark is added to the existing entry. A new front photo replaces the
    entry but keeps the back photo. Photos are never dropped, so no file in img/ is left unused."""
    entry = dict(old_entry) if back or unusable else {k: v for k, v in old_entry.items() if k == "back"}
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

    if args.mesh_path not in mesh_paths():
        parser.error(f"not in data/meshes.json: {args.mesh_path}")

    image = None
    if args.image:
        image = image_name(args.mesh_path, args.back)
        shutil.copyfile(args.image, ROOT / image)

    shots = read_json(SHOTS_FILE, {})
    entry = updated_entry(shots.get(args.mesh_path, {}), image, args.back, args.unusable, " ".join(args.note))
    shots[args.mesh_path] = entry
    write_json(SHOTS_FILE, dict(sorted(shots.items())))
    print(f"{args.mesh_path}: {entry}")


if __name__ == "__main__":
    main()
