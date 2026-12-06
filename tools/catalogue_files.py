"""Where the catalogue's files live, and reading and writing its JSON data. Shared by the tools."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MESHES_FILE = ROOT / "data" / "meshes.json"
SHOTS_FILE = ROOT / "data" / "shots.json"


def read_json(path, default):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


def write_json(path, data, compact=False):
    """`compact` drops all whitespace, for the large mesh list; otherwise indented for readable diffs."""
    text = json.dumps(data, separators=(",", ":")) if compact else json.dumps(data, indent=2)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
