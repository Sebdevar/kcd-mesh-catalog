"""Check that data/shots.json, data/meshes.json and img/ agree, that every photo has a green background, and that
data/generated.json and generated/ agree.
Exits with an error listing any problems.

    python tools/check_data.py
"""
import sys

from catalogue_files import (GENERATED_FILE, GENERATED_FOLDER, IMAGES_FOLDER, MAX_VARIANT_PHOTOS, ROOT, SHOTS_FILE, TAGS_FILE,
                             VARIANT_MARK, generated_keys, generated_name, image_name, mesh_paths, protected_tag, read_json, tag_name_problem, variant_keys)
from green import GREEN_THRESHOLD, image_green_score


def problems(known_keys, shots, image_files, green_scores=None):
    """Every shot is for a known mesh, or a known variant ("mesh#material", see variant_keys), and lists its photos in
    order under the names add_shot.py gives them; every image is used and exists. A variant has at most 2 photos and
    is never unusable. `green_scores` maps images to their green_score(); a photo below the threshold is a problem."""
    found = []
    used_images = set()
    for path, shot in shots.items():
        photos = shot.get("photos", [])
        variant = VARIANT_MARK in path
        if path not in known_keys:
            found.append(f"{path}: not a material of that mesh in data/meshes.json" if variant else f"{path}: not in data/meshes.json")
        if variant and len(photos) > MAX_VARIANT_PHOTOS:
            found.append(f"{path}: has {len(photos)} photos; a material takes at most {MAX_VARIANT_PHOTOS}")
        if variant and shot.get("unusable"):
            found.append(f"{path}: a material cannot be unusable")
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


def generated_problems(known_keys, keys, files):
    """Every generated picture is for a known mesh or variant, exists, and is listed. One whose mesh has photos by now is
    fine: the site shows the photos, and an upload may not touch generated/ (tools/import_generated.py --prune deletes it)."""
    found = [f"{key}: has a generated picture but is not in data/meshes.json" for key in sorted(keys - known_keys)]
    names = {generated_name(key) for key in keys}
    found += [f"{name}: is missing" for name in sorted(names - files)]
    return found + [f"{name}: not in data/generated.json" for name in sorted(files - names)]


def tag_problems(mesh_paths, tags):
    """Every tagged mesh is known and has a non-empty list of clean names, none repeated in different capitals and
    none protected (the catalogue sets those itself, so the relay never stores them)."""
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
            if protected_tag(name):
                found.append(f"{path}: tag {name!r} is set by the catalogue itself and may not be stored")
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
    generated = generated_keys(read_json(GENERATED_FILE, {}))
    generated_files = {f"{GENERATED_FOLDER.name}/{file.name}" for file in GENERATED_FOLDER.glob("*")}
    known_keys = known_paths | variant_keys()
    found = (problems(known_keys, shots, image_files, green_scores) + generated_problems(known_keys, generated, generated_files)
             + tag_problems(known_paths, tags))
    for problem in found:
        print(problem)
    if found:
        sys.exit(f"{len(found)} problems")
    print(f"{len(shots)} shots and {len(image_files)} images are consistent with {len(known_paths)} meshes, all on green; {len(tags)} meshes tagged; {len(generated)} generated pictures")


if __name__ == "__main__":
    main()
