"""Check that data/shots.json, data/meshes.json and img/ agree, and that every photo has a green background.
Exits with an error listing any problems.

    python tools/check_data.py
"""
import sys

from catalogue_files import IMAGES_FOLDER, ROOT, SHOTS_FILE, TAGS_FILE, image_name, mesh_paths, read_json, tag_name_problem
from green import GREEN_THRESHOLD, image_green_score


def problems(mesh_paths, shots, image_files, green_scores=None):
    """Every shot is for a known mesh and lists its photos in order under the names add_shot.py gives them; every image
    is used and exists. `green_scores` maps images to their green_score(); a photo below the threshold is a problem."""
    found = []
    used_images = set()
    for path, shot in shots.items():
        photos = shot.get("photos", [])
        if path not in mesh_paths:
            found.append(f"{path}: not in data/meshes.json")
        if "img" in shot or "back" in shot:
            found.append(f"{path}: uses the old img/back fields")
        if shot.get("blocked") and photos:
            found.append(f"{path}: is blocked but has photos")
        if not photos and not shot.get("unusable") and not shot.get("blocked"):
            found.append(f"{path}: has no photos and is not unusable")
        for position, image in enumerate(photos, start=1):
            used_images.add(image)
            if image != image_name(path, position):
                found.append(f"{path}: photo {position} should be {image_name(path, position)}, not {image}")
            if image not in image_files:
                found.append(f"{path}: {image} is missing")
    for image, score in sorted((green_scores or {}).items()):
        if score < GREEN_THRESHOLD:
            found.append(f"{image}: background is not green enough ({score:.2f}, needs {GREEN_THRESHOLD:.2f})")
    found += [f"{image}: not used by any shot" for image in sorted(image_files - used_images)]
    return found


def tag_problems(mesh_paths, tags):
    """Every tagged mesh is known and has a non-empty list of clean names, none repeated in different capitals."""
    if not isinstance(tags, dict):
        return ["data/tags.json: must be an object"]
    found = []
    for path, names in tags.items():
        if path not in mesh_paths:
            found.append(f"{path}: not in data/meshes.json")
        if not isinstance(names, list):
            found.append(f"{path}: tags must be a list")
            continue
        if not names:
            found.append(f"{path}: has an empty tag list")
        seen = set()
        for name in names:
            if not isinstance(name, str):
                found.append(f"{path}: tag {name!r} is not a string")
                continue
            problem = tag_name_problem(name)
            if problem:
                found.append(f"{path}: {problem}")
            if name.lower() in seen:
                found.append(f"{path}: tag {name!r} appears twice")
            seen.add(name.lower())
    return found


def main():
    known_paths = mesh_paths()
    shots = read_json(SHOTS_FILE, {})
    tags = read_json(TAGS_FILE, {})
    image_files = {f"{IMAGES_FOLDER.name}/{file.name}" for file in IMAGES_FOLDER.glob("*")}
    green_scores = {image: image_green_score(ROOT / image) for image in image_files if image.endswith(".jpg")}
    found = problems(known_paths, shots, image_files, green_scores) + tag_problems(known_paths, tags)
    for problem in found:
        print(problem)
    if found:
        sys.exit(f"{len(found)} problems")
    print(f"{len(shots)} shots and {len(image_files)} images are consistent with {len(known_paths)} meshes, all on green; {len(tags)} meshes tagged")


if __name__ == "__main__":
    main()
