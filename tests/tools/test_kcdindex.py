import contextlib
import io
import json
import os
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools" / "meshindex"))
import kcdindex  # noqa: E402


def slot(name, diffuse, **tex):
    return {"name": name, "shader": "Illum", "diffuse": diffuse, "tint": "1,1,1",
            "tex": {"Diffuse": diffuse, **tex}, "hash": name}


MATERIALS = {
    "objects/a/stone_wall": [slot("stone", "textures/stone_a_diff.tif"), slot("moss", "textures/moss_diff.tif")],
    "objects/a/plaster_wall": [slot("plaster", "textures/plaster_a_diff.tif", Custom="textures/stone_a_diff.tif")],
    "objects/b/planks": [slot("planks", "textures/planks_diff.tif")],
}
MESHES = [("objects/a/wall.cgf", "objects/a/stone_wall"), ("objects/a/wall_lod1.cgf", "objects/a/stone_wall"),
          ("objects/a/wall2.cgf", "objects/a/plaster_wall"), ("objects/a/wall3.cgf", "objects/a/plaster_wall")]


class CleanTest(unittest.TestCase):
    def test_accepts_paths_as_typed(self):
        self.assertEqual(kcdindex.clean("Manmade\\Stairs\\Step.CGF", ".cgf"), "objects/manmade/stairs/step.cgf")
        self.assertEqual(kcdindex.clean("objects/a/b.mtl"), "objects/a/b")
        self.assertEqual(kcdindex.clean('"a/b"'), "objects/a/b")


class SearchTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        db = Path(self.dir.name) / "index.db"
        c = sqlite3.connect(db)
        c.executescript("create table mesh(path primary key, material, used);"
                        "create table material(path primary key, slots); create table meta(stamp);")
        c.executemany("insert into material values(?,?)", [(p, json.dumps(s)) for p, s in MATERIALS.items()])
        c.executemany("insert into mesh values(?,?,'{}')", MESHES)
        c.commit()
        c.close()
        self.old = kcdindex.DB
        kcdindex.DB = db

    def tearDown(self):
        kcdindex.DB = self.old
        self.dir.cleanup()

    def run_search(self, *words):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            kcdindex.run("search", *words)
        return out.getvalue()

    def test_every_word_must_match_somewhere(self):
        out = self.run_search("stone")
        self.assertIn("2 materials", out)
        self.assertIn("objects/a/plaster_wall", out)  # its Custom texture
        self.assertIn("1 materials", self.run_search("stone", "moss"))

    def test_minus_excludes_and_place_limits(self):
        self.assertNotIn("stone_wall ", self.run_search("stone", "-moss"))
        self.assertIn("0 materials", self.run_search("path:moss"))
        self.assertIn("1 materials", self.run_search("slot:moss"))

    def test_most_used_first_without_lods(self):
        out = self.run_search("wall")
        self.assertLess(out.index("plaster_wall [2]"), out.index("stone_wall [1]"))

    def test_material_lists_textures_and_users(self):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            kcdindex.run("material", "a\\plaster_wall.mtl")
        self.assertIn("Custom", out.getvalue())
        self.assertIn("meshes using it (2)", out.getvalue())

    def test_unknown_material_suggests_near_names(self):
        with self.assertRaises(SystemExit) as e:
            kcdindex.run("material", "objects/z/planks")
        self.assertIn("objects/b/planks", str(e.exception))


if __name__ == "__main__":
    unittest.main()
