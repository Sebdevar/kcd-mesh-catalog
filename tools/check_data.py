"""Check that data/shots.json, data/meshes.json and img/ agree. Exits with an error listing any problems.

    python tools/check_data.py
"""
import sys

from catalogue_files import IMAGES_FOLDER, SHOTS_FILE, image_name, mesh_paths, read_json


def problems(mesh_paths, shots, image_files):
    """Every shot is for a known mesh and lists its photos in order under the names add_shot.py gives them; every image is used and exists."""
    found = []
    used_images = set()
    for path, shot in shots.items():
        photos = shot.get("photos", [])
        if path not in mesh_paths:
            found.append(f"{path}: not in data/meshes.json")
        if "img" in shot or "back" in shot:
            found.append(f"{path}: uses the old img/back fields")
        if not photos and not shot.get("unusable"):
            found.append(f"{path}: has no photos and is not unusable")
        for position, image in enumerate(photos, start=1):
            used_images.add(image)
            if image != image_name(path, position):
                found.append(f"{path}: photo {position} should be {image_name(path, position)}, not {image}")
            if image not in image_files:
                found.append(f"{path}: {image} is missing")
    found += [f"{image}: not used by any shot" for image in sorted(image_files - used_images)]
    return found


def main():
    known_paths = mesh_paths()
    shots = read_json(SHOTS_FILE, {})
    image_files = {f"{IMAGES_FOLDER.name}/{file.name}" for file in IMAGES_FOLDER.glob("*")}
    found = problems(known_paths, shots, image_files)
    for problem in found:
        print(problem)
    if found:
        sys.exit(f"{len(found)} problems")
    print(f"{len(shots)} shots and {len(image_files)} images are consistent with {len(known_paths)} meshes")


if __name__ == "__main__":
    main()
