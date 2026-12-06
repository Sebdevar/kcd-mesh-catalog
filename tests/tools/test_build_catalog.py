import unittest

from build_catalog import DOORS_FOLDER, catalogue_entry, group_of, is_wanted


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


if __name__ == "__main__":
    unittest.main()
