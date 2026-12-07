import json
import unittest

from catalogue_files import ROOT, image_name, tag_name_problem

MESH = "objects/manmade/barrels/barrel_a.cgf"


class ImageNameTest(unittest.TestCase):
    def test_first_photo_keeps_the_plain_name(self):
        self.assertEqual(image_name(MESH, 1), "img/manmade__barrels__barrel_a.jpg")

    def test_later_photos_are_numbered(self):
        self.assertEqual(image_name(MESH, 2), "img/manmade__barrels__barrel_a__2.jpg")
        self.assertEqual(image_name(MESH, 12), "img/manmade__barrels__barrel_a__12.jpg")

    def test_shared_vectors(self):
        """The same cases js/naming.js is tested against."""
        for mesh, position, expected in json.loads((ROOT / "tests" / "fixtures" / "image_names.json").read_text(encoding="utf-8")):
            with self.subTest(mesh=mesh, position=position):
                self.assertEqual(image_name(mesh, position), expected)


class TagNameProblemTest(unittest.TestCase):
    def test_clean_names(self):
        for name in ("Prefab piece", "Pépin's 2-step"):
            with self.subTest(name=name):
                self.assertIsNone(tag_name_problem(name))

    def test_names_cleanTagName_would_change_or_refuse(self):
        for name in (" Fence", "Fence ", "Fence  post", "Fence,Decal", "🔥", "", "x" * 31):
            with self.subTest(name=name):
                self.assertIsInstance(tag_name_problem(name), str)

    def test_longest_name(self):
        self.assertIsNone(tag_name_problem("x" * 30))


if __name__ == "__main__":
    unittest.main()
