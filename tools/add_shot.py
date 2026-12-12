"""Add a photo to the catalogue, replace one, or mark a mesh unusable.

    python tools/add_shot.py <mesh path> <image file> [note ...]             (adds as the last photo)
    python tools/add_shot.py <mesh path> <image file> --first [note ...]     (adds as photo 1, the thumbnail)
    python tools/add_shot.py <mesh path> <image file> --replace N [note ...] (replaces photo N)
    python tools/add_shot.py <mesh path> --unusable [note ...]

Add --material <name> to file the photo under one of the mesh's other materials (its "materials" in
data/meshes.json) instead of the mesh itself. A material takes at most 2 photos and cannot be marked unusable.

Copies the image to img/ and records it in data/shots.json.
"""
import argparse
import shutil
import time

from catalogue_files import (IMAGES_FOLDER, MAX_VARIANT_PHOTOS, ROOT, SHOTS_FILE, image_name, mesh_paths, read_json,
                             variant_key, variant_keys, write_json)


def photo_position(count, first, replace):
    """Where the new photo goes (1-based): last, first, or the number of the photo it replaces."""
    if replace is not None:
        if not 1 <= replace <= count:
            raise ValueError(f"--replace {replace}: the mesh has {count} photo(s)")
        return replace
    return 1 if first else count + 1


def check_variant_room(key, count, replace):
    """Refuses adding a photo to a variant (a "mesh#material" key) that already has the most it may hold."""
    if "#" in key and replace is None and count >= MAX_VARIANT_PHOTOS:
        raise ValueError(f"{key} already has {count} photos; a material takes at most {MAX_VARIANT_PHOTOS} (use --replace N)")


def renames_for_first(mesh_path, count):
    """The file moves that shift photos 1..count down one, last first so nothing is overwritten."""
    return [(image_name(mesh_path, n), image_name(mesh_path, n + 1)) for n in range(count, 0, -1)]


def updated_entry(old_entry, mesh_path, photo_count, unusable, note):
    """The entry for a mesh with `photo_count` photos. The old note and unusable mark are kept."""
    entry = dict(old_entry)
    entry["photos"] = [image_name(mesh_path, n) for n in range(1, photo_count + 1)]
    if unusable:
        entry["unusable"] = True
    if note:
        entry["note"] = note
    entry["v"] = int(time.time())  # changes the image URLs so browsers fetch the new photo
    return entry


def main():
    parser = argparse.ArgumentParser(usage=__doc__)
    parser.add_argument("mesh_path", type=str.lower)
    parser.add_argument("image", nargs="?")
    parser.add_argument("note", nargs="*")
    where = parser.add_mutually_exclusive_group()
    where.add_argument("--first", action="store_true", help="make this photo 1, the thumbnail")
    where.add_argument("--replace", type=int, metavar="N", help="replace photo N")
    parser.add_argument("--unusable", action="store_true", help="hide the mesh from the catalogue")
    parser.add_argument("--material", type=str.lower, metavar="NAME", help="file the photo under this other material of the mesh")
    args = parser.parse_args()
    if args.unusable and args.image:  # no image with --unusable: the first word is part of the note
        args.note.insert(0, args.image)
        args.image = None
    if not args.image and not args.unusable:
        parser.error("give an image file or --unusable")

    if args.mesh_path not in mesh_paths():
        parser.error(f"not in data/meshes.json: {args.mesh_path}")
    key = args.mesh_path
    if args.material:
        if args.unusable:
            parser.error("--unusable is for a mesh, not one of its materials")
        key = variant_key(args.mesh_path, args.material)
        if key not in variant_keys():
            parser.error(f"{args.material} is not one of the other materials of {args.mesh_path} in data/meshes.json")

    shots = read_json(SHOTS_FILE, {})
    old_entry = shots.get(key, {})
    count = len(old_entry.get("photos", []))
    if args.image:
        try:
            position = photo_position(count, args.first, args.replace)
            check_variant_room(key, count, args.replace)
        except ValueError as error:
            parser.error(str(error))
        incoming = IMAGES_FOLDER / "incoming.tmp"  # copied first: a bad image path then fails before any file moves
        try:
            shutil.copyfile(args.image, incoming)
        except OSError as error:
            incoming.unlink(missing_ok=True)
            parser.error(f"cannot copy {args.image}: {error}")
        if args.first:
            for old, new in renames_for_first(key, count):
                (ROOT / old).replace(ROOT / new)
        incoming.replace(ROOT / image_name(key, position))
        if args.replace is None:
            count += 1

    entry = updated_entry(old_entry, key, count, args.unusable, " ".join(args.note))
    shots[key] = entry
    write_json(SHOTS_FILE, dict(sorted(shots.items())))
    print(f"{key}: {entry}")


if __name__ == "__main__":
    main()
