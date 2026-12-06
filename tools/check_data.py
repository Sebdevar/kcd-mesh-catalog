"""Check that data/shots.json, data/meshes.json and img/ agree. Exits with an error listing any problems.

    python tools/check_data.py
"""
import sys

from add_shot import image_name
from catalogue_files import MESHES_FILE, ROOT, SHOTS_FILE, read_json

IMAGES_FOLDER = ROOT / "img"


def problems(mesh_paths, shots, image_files):
    """Every shot is for a known mesh and names its images as add_shot.py does; every image is used and exists."""
    found = []
    used_images = set()
    for path, shot in shots.items():
        if path not in mesh_paths:
            found.append(f"{path}: not in data/meshes.json")
        if not shot.get("img") and not shot.get("unusable"):
            found.append(f"{path}: has neither a photo nor unusable")
        for key, back in (("img", False), ("back", True)):
            if key not in shot:
                continue
            image = shot[key]
            used_images.add(image)
            if image != image_name(path, back):
                found.append(f"{path}: {key} should be {image_name(path, back)}, not {image}")
            if image not in image_files:
                found.append(f"{path}: {image} is missing")
    found += [f"{image}: not used by any shot" for image in sorted(image_files - used_images)]
    return found


def main():
    mesh_paths = {mesh["path"] for mesh in read_json(MESHES_FILE, [])}
    shots = read_json(SHOTS_FILE, {})
    image_files = {f"img/{file.name}" for file in IMAGES_FOLDER.iterdir()} if IMAGES_FOLDER.exists() else set()
    found = problems(mesh_paths, shots, image_files)
    for problem in found:
        print(problem)
    if found:
        sys.exit(f"{len(found)} problems")
    print(f"{len(shots)} shots and {len(image_files)} images are consistent with {len(mesh_paths)} meshes")


if __name__ == "__main__":
    main()
