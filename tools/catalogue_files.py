"""Where the catalogue's files live, how photos are named, and reading and writing its JSON data. Shared by the tools."""
import json
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MESHES_FILE = ROOT / "data" / "meshes.json"
SHOTS_FILE = ROOT / "data" / "shots.json"
TAGS_FILE = ROOT / "data" / "tags.json"
IMAGES_FOLDER = ROOT / "img"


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


def image_name(mesh_path, position):
    """objects/manmade/barrels/barrel_a.cgf -> img/manmade__barrels__barrel_a.jpg for photo 1, ..._a__2.jpg for photo 2, and so on
    (the folder keeps names unique)."""
    stem = str(Path(mesh_path).with_suffix("")).replace("\\", "/").removeprefix("objects/")
    suffix = "" if position == 1 else f"__{position}"
    return f"{IMAGES_FOLDER.name}/{stem.replace('/', '__')}{suffix}.jpg"
