import json
import tempfile
import unittest
from pathlib import Path

from catalogue_files import ROOT, image_name, protected_tag, tag_name_problem, variant_keys, write_tags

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


class VariantKeysTest(unittest.TestCase):
    def test_each_mesh_with_each_other_material(self):
        meshes = [{"path": MESH, "material": "objects/m/barrel_a", "materials": ["barrel_b", "barrel_c"]},
                  {"path": "objects/m/bucket.cgf"}]
        self.assertEqual(variant_keys(meshes), {MESH + "#barrel_b", MESH + "#barrel_c"})


class ProtectedTagTest(unittest.TestCase):
    def test_variants_in_any_case_or_singular(self):
        for name in ("Variants", "variants", "VARIANT"):
            self.assertEqual(protected_tag(name), "Variants")
        self.assertIsNone(protected_tag("Variant colours"))
        self.assertIsNone(protected_tag("Fence"))


class TagNameProblemTest(unittest.TestCase):
    def test_clean_names(self):
        for name in ("Prefab piece", "Pépin's 2-step"):
            with self.subTest(name=name):
                self.assertIsNone(tag_name_problem(name))

    def test_names_cleanTagName_would_change_or_refuse(self):
        for name in (" Fence", "Fence ", "Fence  post", "Fence,Decal", "🔥", "", "x" * 31):
            with self.subTest(name=name):
                self.assertIsInstance(tag_name_problem(name), str)

    def test_characters_newer_than_pythons_unicode_data_are_accepted(self):
        """U+A7CE is a letter in Node 24's Unicode data but unassigned in Python 3.14's; the relay already checked it."""
        self.assertIsNone(tag_name_problem("Hook ꟎"))

    def test_known_non_letters_are_still_refused(self):
        self.assertIsInstance(tag_name_problem("Hook!"), str)
        self.assertIsInstance(tag_name_problem("Hook ꟎!"), str)

    def test_longest_name(self):
        self.assertIsNone(tag_name_problem("x" * 30))

    def test_length_counts_utf16_units_like_javascript(self):
        self.assertIsNone(tag_name_problem("\U0001D400" * 15))
        self.assertIsInstance(tag_name_problem("\U0001D400" * 16), str)


class WriteTagsTest(unittest.TestCase):
    def test_bytes_match_the_relay_format_with_lf_newlines(self):
        tags = {"objects/b.cgf": ["Z", "a"], "objects/a.cgf": ["K\u0159\u00ed\u017e"]}
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "tags.json"
            write_tags(path, tags)
            data = path.read_bytes()
        expected = json.dumps(tags, indent=2, sort_keys=True, ensure_ascii=False) + "\n"
        self.assertEqual(data, expected.encode("utf-8"))
        self.assertNotIn(b"\r", data)


if __name__ == "__main__":
    unittest.main()
