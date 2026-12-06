import json
import tempfile
import unittest
from pathlib import Path

from catalogue_files import image_name
from remove_photos import take_down, taken_down

MESH = "objects/manmade/barrels/barrel_a.cgf"
OTHER = "objects/manmade/barrels/barrel_b.cgf"
P1, P2 = image_name(MESH, 1), image_name(MESH, 2)


class TakenDownTest(unittest.TestCase):
    def test_entry_becomes_blocked_and_photos_are_listed(self):
        shots = {MESH: {"photos": [P1, P2], "note": "x", "v": 1}, OTHER: {"photos": [image_name(OTHER, 1)]}}
        new_shots, removed = taken_down(shots, MESH)
        self.assertEqual(new_shots[MESH], {"photos": [], "blocked": True})
        self.assertEqual(new_shots[OTHER], shots[OTHER])
        self.assertEqual(removed, [P1, P2])
        self.assertEqual(shots[MESH]["photos"], [P1, P2], "the input is left alone")

    def test_mesh_without_photos_is_refused(self):
        with self.assertRaises(ValueError):
            taken_down({}, MESH)
        with self.assertRaises(ValueError):
            taken_down({MESH: {"photos": [], "blocked": True}}, MESH)


class TakeDownFilesTest(unittest.TestCase):
    def test_deletes_the_images_and_writes_sorted_shots(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "img").mkdir()
            for image in (P1, P2, image_name(OTHER, 1)):
                (root / image).write_bytes(b"jpeg")
            shots_file = root / "shots.json"
            shots_file.write_text(json.dumps({OTHER: {"photos": [image_name(OTHER, 1)]}, MESH: {"photos": [P1, P2]}}))

            removed = take_down(MESH, shots_file, root)

            self.assertEqual(removed, [P1, P2])
            self.assertFalse((root / P1).exists())
            self.assertFalse((root / P2).exists())
            self.assertTrue((root / image_name(OTHER, 1)).exists())
            shots = json.loads(shots_file.read_text())
            self.assertEqual(list(shots), [MESH, OTHER])
            self.assertEqual(shots[MESH], {"photos": [], "blocked": True})


if __name__ == "__main__":
    unittest.main()
