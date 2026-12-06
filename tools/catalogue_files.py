"""Where the catalogue's files live, how photos are named, and reading and writing its JSON data. Shared by the tools."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MESHES_FILE = ROOT / "data" / "meshes.json"
SHOTS_FILE = ROOT / "data" / "shots.json"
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


def image_name(mesh_path, position):
    """objects/manmade/barrels/barrel_a.cgf -> img/manmade__barrels__barrel_a.jpg for photo 1, ..._a__2.jpg for photo 2, and so on
    (the folder keeps names unique)."""
    stem = str(Path(mesh_path).with_suffix("")).replace("\\", "/").removeprefix("objects/")
    suffix = "" if position == 1 else f"__{position}"
    return f"{IMAGES_FOLDER.name}/{stem.replace('/', '__')}{suffix}.jpg"
