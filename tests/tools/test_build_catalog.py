import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import build_catalog
from build_catalog import DOORS_FOLDER, catalogue_entry, group_of, is_wanted, prune_tags_file, pruned_tags


class IsWantedTest(unittest.TestCase):
    def test_ordinary_mesh(self):
        self.assertTrue(is_wanted("objects/manmade/barrels/barrel_a.cgf", "barrel_a"))

    def test_skipped(self):
        for path in ("objects/helpers/arrow.cgf",              # editor-only folder
                     "objects/manmade/barrels/barrel_a_lod1.cgf",  # level-of-detail copy
                     "objects/manmade/barrels/barrel_proxy.cgf"):  # shadow proxy
            with self.subTest(path=path):
                self.assertFalse(is_wanted(path, path.rsplit("/", 1)[1][:-4]))


class GroupOfTest(unittest.TestCase):
    def test_first_matching_folder_wins(self):
        self.assertEqual(group_of("objects/manmade/common_fixtures/doors/door_a.cgf"), "Doors")
        self.assertEqual(group_of("objects/manmade/common_fixtures/lamp.cgf"), "Fixtures")

    def test_unknown_folder(self):
        self.assertEqual(group_of("objects/elsewhere/thing.cgf"), "Other")


class CatalogueEntryTest(unittest.TestCase):
    def test_door(self):
        self.assertEqual(catalogue_entry(DOORS_FOLDER + "gate_a.cdf"), {
            "path": DOORS_FOLDER + "gate_a.cdf",
            "name": "gate_a",
            "folder": "characters/assets/doors",
            "group": "Doors",
        })


class PrunedTagsTest(unittest.TestCase):
    def test_drops_meshes_the_game_no_longer_has(self):
        tags = {"objects/a.cgf": ["Fence"], "objects/gone.cgf": ["Decal"]}
        self.assertEqual(pruned_tags(tags, {"objects/a.cgf"}), {"objects/a.cgf": ["Fence"]})

    def test_leaves_the_input_alone(self):
        tags = {"objects/gone.cgf": ["Decal"]}
        pruned_tags(tags, set())
        self.assertEqual(tags, {"objects/gone.cgf": ["Decal"]})


class PruneTagsFileTest(unittest.TestCase):
    def prune(self, text, paths):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "tags.json"
            path.write_bytes(text.encode("utf-8"))
            with mock.patch.object(build_catalog, "TAGS_FILE", path), mock.patch("builtins.print") as self.printed:
                prune_tags_file(paths)
            return path.read_bytes().decode("utf-8")

    def test_rewrites_in_relay_format_when_pruned(self):
        out = self.prune('{"objects/a.cgf": ["K\u0159"], "objects/gone.cgf": ["Decal"]}', {"objects/a.cgf"})
        self.assertEqual(out, '{\n  "objects/a.cgf": [\n    "K\u0159"\n  ]\n}\n')

    def test_leaves_an_unchanged_file_alone(self):
        text = '{"objects/a.cgf":["Fence"]}'
        self.assertEqual(self.prune(text, {"objects/a.cgf"}), text)

    def test_leaves_a_malformed_file_alone_with_a_warning(self):
        self.assertEqual(self.prune('["Decal"]', set()), '["Decal"]')
        self.assertIn("not an object", self.printed.call_args[0][0])


if __name__ == "__main__":
    unittest.main()
