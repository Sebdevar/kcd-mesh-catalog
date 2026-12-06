"""Take a mesh's photos down: deletes its images and blocks it, so no upload can add photos to it again.

    python tools/remove_photos.py <mesh path>

The mesh's entry in data/shots.json becomes {"photos": [], "blocked": true}. To let uploads in again, delete that entry.
"""
import sys

from catalogue_files import ROOT, SHOTS_FILE, read_json, write_json


def taken_down(shots, mesh_path):
    """The shots with `mesh_path` blocked, and the images to delete. Refuses a mesh with no photos."""
    photos = shots.get(mesh_path, {}).get("photos", [])
    if not photos:
        raise ValueError(f"{mesh_path} has no photos")
    return {**shots, mesh_path: {"photos": [], "blocked": True}}, list(photos)


def take_down(mesh_path, shots_file=SHOTS_FILE, root=ROOT):
    """Blocks the mesh in `shots_file` and deletes its images under `root`. Returns the deleted images."""
    shots, removed = taken_down(read_json(shots_file, {}), mesh_path)
    write_json(shots_file, dict(sorted(shots.items())))
    for image in removed:
        (root / image).unlink(missing_ok=True)
    return removed


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    try:
        removed = take_down(sys.argv[1].lower())
    except ValueError as error:
        sys.exit(str(error))
    print(f"{sys.argv[1]}: blocked, deleted {', '.join(removed)}")


if __name__ == "__main__":
    main()
