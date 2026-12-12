import unittest

from add_shot import check_variant_room, photo_position, renames_for_first, updated_entry
from catalogue_files import image_name

MESH = "objects/manmade/barrels/barrel_a.cgf"


def name(position):
    return image_name(MESH, position)


class PhotoPositionTest(unittest.TestCase):
    def test_append_goes_last(self):
        self.assertEqual(photo_position(2, first=False, replace=None), 3)

    def test_first_on_an_empty_mesh_is_photo_1(self):
        self.assertEqual(photo_position(0, first=True, replace=None), 1)

    def test_first_goes_to_the_front(self):
        self.assertEqual(photo_position(2, first=True, replace=None), 1)

    def test_replace_must_name_an_existing_photo(self):
        self.assertEqual(photo_position(2, False, 2), 2)
        with self.assertRaises(ValueError):
            photo_position(2, False, 0)
        with self.assertRaises(ValueError):
            photo_position(2, False, 3)


class CheckVariantRoomTest(unittest.TestCase):
    def test_a_material_takes_two_photos(self):
        check_variant_room(MESH + "#barrel_b", 1, None)
        with self.assertRaisesRegex(ValueError, "at most 2"):
            check_variant_room(MESH + "#barrel_b", 2, None)

    def test_replacing_is_always_allowed(self):
        check_variant_room(MESH + "#barrel_b", 2, 1)

    def test_the_mesh_itself_is_not_limited_here(self):
        check_variant_room(MESH, 5, None)

    def test_variant_photos_are_renamed_under_the_material(self):
        self.assertEqual(renames_for_first(MESH + "#barrel_b", 1),
                         [("img/manmade__barrels__barrel_a@barrel_b.jpg", "img/manmade__barrels__barrel_a@barrel_b__2.jpg")])


class RenamesForFirstTest(unittest.TestCase):
    def test_renames_for_first_start_from_the_last(self):
        self.assertEqual(renames_for_first(MESH, 2), [(name(2), name(3)), (name(1), name(2))])
        self.assertEqual(renames_for_first(MESH, 0), [])


class UpdatedEntryTest(unittest.TestCase):
    def test_entry_lists_photos_by_position(self):
        entry = updated_entry({}, MESH, 3, False, "")
        self.assertEqual(entry["photos"], [name(1), name(2), name(3)])

    def test_note_kept_unless_replaced(self):
        old = {"photos": [name(1)], "note": "old", "v": 1}
        self.assertEqual(updated_entry(old, MESH, 1, False, "")["note"], "old")
        self.assertEqual(updated_entry(old, MESH, 1, False, "new")["note"], "new")

    def test_unusable_keeps_the_photos(self):
        old = {"photos": [name(1), name(2)], "v": 1}
        entry = updated_entry(old, MESH, 2, True, "")
        self.assertEqual(entry["photos"], [name(1), name(2)])
        self.assertIs(entry["unusable"], True)

    def test_every_change_gets_a_new_version(self):
        old = {"photos": [name(1)], "v": 1}
        self.assertGreater(updated_entry(old, MESH, 1, False, "")["v"], 1)


if __name__ == "__main__":
    unittest.main()
