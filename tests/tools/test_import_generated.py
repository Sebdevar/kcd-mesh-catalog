import json
import tempfile
import unittest
from pathlib import Path

from catalogue_files import generated_keys
from import_generated import delete_unlisted, listing, read_items, wanted_pictures

A, B = "objects/x/barrel_a.cgf", "objects/x/barrel_b.cgf"
DATA = "const DATA=" + json.dumps({
    "groups": ["Tools"],
    "mats": ["objects/x/barrel_dark", "objects/y/barrel_dark", "objects/x/barrel_red"],
    "items": [
        [1234, A, 0, [1, 1, 1], 0, [[0, 3, 0], [1, 0, 1], [2, 0, None]], "objects/x/barrel_a"],
        [7, B, 0, 0, 0, [], "objects/x/barrel_b"],
        [8, "objects/x/door.cdf", 0, [1, 1, 1], 0, [], "", ["img/doors/door.jpg"]],
        [9, "objects/x/gate.cdf", 0, [1, 1, 1], 0, [], "", ["img/doors/gate.webp", "img/doors/gate__back.webp"]],
    ],
}) + ";\n"
MESHES = [
    {"path": A, "material": "objects/x/barrel_a", "materials": ["barrel_dark", "barrel_red"]},
    {"path": B},
    {"path": "objects/x/door.cdf"},
]
OWN, DARK = "img/12/01234.webp", "img/12/01234_00.webp"


class WantedPicturesTest(unittest.TestCase):
    def wanted(self, shots, meshes=MESHES):
        return wanted_pictures(meshes, shots, read_items(DATA))

    def test_every_look_without_an_entry_that_has_a_picture(self):
        self.assertEqual(self.wanted({}), {A: OWN, f"{A}#barrel_dark": DARK})

    def test_a_look_with_photos_gets_none(self):
        self.assertEqual(self.wanted({A: {"photos": ["x"]}}), {f"{A}#barrel_dark": DARK})
        self.assertEqual(self.wanted({f"{A}#barrel_dark": {"photos": ["x"]}}), {A: OWN})

    def test_a_blocked_or_unusable_mesh_gets_none(self):
        self.assertEqual(self.wanted({A: {"photos": [], "blocked": True}}), {})
        self.assertEqual(self.wanted({A: {"photos": [], "unusable": True}}), {})

    def test_a_material_from_another_folder(self):
        meshes = [{**MESHES[0], "materialFolders": {"barrel_dark": "objects/y"}}]
        self.assertEqual(self.wanted({}, meshes)[f"{A}#barrel_dark"], "img/12/01234_01.webp")


class DoorTest(unittest.TestCase):
    def test_the_front_is_used_when_it_is_a_render_not_a_photo(self):
        items = read_items(DATA)
        self.assertEqual(items["objects/x/gate.cdf"][0], "img/doors/gate.webp")
        self.assertIsNone(items["objects/x/door.cdf"][0])


class ListingTest(unittest.TestCase):
    def test_keys_survive_the_file(self):
        keys = {A, f"{A}#barrel_dark", f"{B}#barrel_red"}
        generated = listing(keys, 5)
        self.assertEqual(generated["looks"], {A: ["", "barrel_dark"], B: ["barrel_red"]})
        self.assertEqual(generated_keys(generated), keys)

    def test_unlisted_pictures_are_deleted(self):
        with tempfile.TemporaryDirectory() as root:
            folder = Path(root) / "generated"
            folder.mkdir()
            for name in ("x__barrel_a.webp", "x__barrel_b.webp"):
                (folder / name).touch()
            self.assertEqual(delete_unlisted({A}, Path(root)), 1)
            self.assertEqual([file.name for file in folder.iterdir()], ["x__barrel_a.webp"])


if __name__ == "__main__":
    unittest.main()
