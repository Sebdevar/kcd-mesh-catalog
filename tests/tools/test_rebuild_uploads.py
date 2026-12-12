import unittest

from catalogue_files import image_name, variant_key
from rebuild_uploads import added_entries, rebuilt_shots, shots_text

MESH = "objects/manmade/barrels/barrel_a.cgf"
NEIGHBOUR = "objects/manmade/barrels/barrel_a_open.cgf"
OLD = "objects/manmade/barrels/barrel_b.cgf"
ENTRY = {"photos": [image_name(MESH, 1)], "v": 2}


class RebuiltShotsTest(unittest.TestCase):
    def test_the_pull_requests_entry_is_added_to_mains_shots(self):
        base = {OLD: {"photos": [image_name(OLD, 1)], "v": 1}}
        head = {**base, MESH: ENTRY}
        main = {**base, NEIGHBOUR: {"photos": [image_name(NEIGHBOUR, 1)], "v": 3}}  # merged meanwhile, next to MESH
        self.assertEqual(added_entries(base, head), {MESH: ENTRY})
        self.assertEqual(rebuilt_shots(main, base, head), {**main, MESH: ENTRY})

    def test_none_when_the_mesh_got_an_entry_on_main_meanwhile(self):
        base = {}
        head = {MESH: ENTRY}
        main = {MESH: {"photos": [image_name(MESH, 1)], "v": 9}}
        self.assertIsNone(rebuilt_shots(main, base, head))

    def test_an_entry_removed_from_main_stays_removed(self):
        base = {OLD: {"photos": [], "blocked": True}}
        head = {**base, MESH: ENTRY}
        self.assertEqual(rebuilt_shots({}, base, head), {MESH: ENTRY})

    def test_a_variant_upload_is_rebuilt_on_its_own_key(self):
        variant = variant_key(MESH, "barrel_dark")
        entry = {"photos": [image_name(variant, 1)], "v": 2}
        head = {variant: entry}
        main = {MESH: {"photos": [image_name(MESH, 1)], "v": 3}}  # the mesh itself got photos meanwhile
        self.assertEqual(rebuilt_shots(main, {}, head), {**main, variant: entry})
        self.assertIsNone(rebuilt_shots({variant: {"photos": [image_name(variant, 1)], "v": 4}}, {}, head))

    def test_shots_text_matches_the_tools(self):
        self.assertEqual(shots_text({"b": {"photos": []}, "a": {"v": 1}}), '{\n  "a": {\n    "v": 1\n  },\n  "b": {\n    "photos": []\n  }\n}')


if __name__ == "__main__":
    unittest.main()
