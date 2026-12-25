"""Where the catalogue's files live, how photos are named, and reading and writing its JSON data. Shared by the tools."""
import json
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MESHES_FILE = ROOT / "data" / "meshes.json"
SHOTS_FILE = ROOT / "data" / "shots.json"
TAGS_FILE = ROOT / "data" / "tags.json"
IMAGES_FOLDER = ROOT / "img"
GENERATED_FILE = ROOT / "data" / "generated.json"
GENERATED_FOLDER = ROOT / "generated"


def read_json(path, default):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


def write_json(path, data, compact=False):
    """`compact` drops all whitespace, for the large mesh list; otherwise indented for readable diffs."""
    text = json.dumps(data, separators=(",", ":")) if compact else json.dumps(data, indent=2)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def mesh_paths():
    """The path of every mesh in data/meshes.json."""
    return {mesh["path"] for mesh in read_json(MESHES_FILE, [])}


# A mesh with another material (a variant) has its own photos in data/shots.json, under "<mesh path>#<material name>".
VARIANT_MARK = "#"
MAX_VARIANT_PHOTOS = 2


def variant_key(mesh_path, material):
    return f"{mesh_path}{VARIANT_MARK}{material}"


def variant_keys(meshes=None):
    """The shots.json key of every variant in data/meshes.json (or in `meshes`): each mesh with each of its other materials."""
    meshes = read_json(MESHES_FILE, []) if meshes is None else meshes
    return {variant_key(mesh["path"], material) for mesh in meshes for material in mesh.get("materials", [])}


# Tags the catalogue sets itself from data/meshes.json (see VARIANTS_TAG in js/tags.js); nobody may add them by hand.
PROTECTED_TAGS = ("Variants",)


def tag_keys(name):
    """The lowercased name plus each plural-stripped form that keeps 3+ characters, as tagKeys in js/tags.js."""
    key = name.lower()
    keys = [key]
    if key.endswith("s") and len(key) - 1 >= 3:
        keys.append(key[:-1])
    if key.endswith("es") and len(key) - 2 >= 3:
        keys.append(key[:-2])
    return keys


def protected_tag(name):
    """The protected tag `name` stands for (any case, plural or singular), or None; as protectedTag in js/tags.js."""
    keys = tag_keys(name)
    return next((tag for tag in PROTECTED_TAGS if tag.lower() == keys[0]), None) or next(
        (tag for tag in PROTECTED_TAGS if set(tag_keys(tag)) & set(keys)), None)


def tag_name_problem(name):
    """Why a stored tag name is not already clean by the rules of cleanTagName in js/tags.js, or None when it is."""
    if not 1 <= len(name.encode("utf-16-le")) // 2 <= 30:  # UTF-16 units, as JavaScript counts
        return f"tag {name!r} must be 1 to 30 characters"
    # A character Python's Unicode data does not know yet (category Cn) is accepted: the relay checked it with newer data.
    if not all(c.isalnum() or c in " '-" or unicodedata.category(c) == "Cn" for c in name):
        return f"tag {name!r} may only have letters, digits, spaces, hyphens and apostrophes"
    if name != " ".join(name.split()):
        return f"tag {name!r} has leading, trailing or repeated spaces"
    return None


def write_tags(path, tags):
    """Write tags in the relay's format: sorted keys, 2-space indent, UTF-8, LF newlines even on Windows, trailing newline."""
    text = json.dumps(tags, indent=2, sort_keys=True, ensure_ascii=False) + "\n"
    path.write_bytes(text.encode("utf-8"))


def image_name(shot_key, position):
    """objects/manmade/barrels/barrel_a.cgf -> img/manmade__barrels__barrel_a.jpg for photo 1, ..._a__2.jpg for photo 2, and so on
    (the folder keeps names unique). A variant, objects/manmade/barrels/barrel_a.cgf#barrel_b, gets
    img/manmade__barrels__barrel_a@barrel_b.jpg: no game path holds an @, so it cannot clash with a mesh's photo."""
    mesh_path, _, material = shot_key.partition(VARIANT_MARK)
    stem = str(Path(mesh_path).with_suffix("")).replace("\\", "/").removeprefix("objects/")
    look = f"@{material}" if material else ""
    suffix = "" if position == 1 else f"__{position}"
    return f"{IMAGES_FOLDER.name}/{stem.replace('/', '__')}{look}{suffix}.jpg"


def generated_name(shot_key):
    """The generated picture of a mesh or variant: named as photo 1, but generated/<name>.webp."""
    return f"{GENERATED_FOLDER.name}/{Path(image_name(shot_key, 1)).name.removesuffix('.jpg')}.webp"


def generated_keys(generated):
    """The shots.json key of every look listed in data/generated.json ("" is the mesh's own look)."""
    return {variant_key(path, look) if look else path for path, looks in generated.get("looks", {}).items() for look in looks}
