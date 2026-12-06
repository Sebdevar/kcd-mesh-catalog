import unittest

from add_shot import image_name, updated_entry

MESH = "objects/manmade/barrels/barrel_a.cgf"


class ImageNameTest(unittest.TestCase):
    def test_folder_is_part_of_the_name(self):
        self.assertEqual(image_name(MESH, back=False), "img/manmade__barrels__barrel_a.jpg")

    def test_back_photo(self):
        self.assertEqual(image_name(MESH, back=True), "img/manmade__barrels__barrel_a__back.jpg")


class UpdatedEntryTest(unittest.TestCase):
    OLD = {"img": "old.jpg", "back": "back.jpg", "note": "old note", "v": 1}

    def test_new_front_photo_keeps_only_the_back(self):
        entry = updated_entry(self.OLD, "new.jpg", back=False, unusable=False, note="")
        self.assertEqual(entry["img"], "new.jpg")
        self.assertEqual(entry["back"], "back.jpg")
        self.assertNotIn("note", entry)
        self.assertGreater(entry["v"], 1)

    def test_back_photo_keeps_everything_else(self):
        entry = updated_entry(self.OLD, "new_back.jpg", back=True, unusable=False, note="")
        self.assertEqual((entry["img"], entry["back"], entry["note"]), ("old.jpg", "new_back.jpg", "old note"))

    def test_unusable_with_note(self):
        entry = updated_entry({}, None, back=False, unusable=True, note="green placeholder")
        self.assertEqual((entry["unusable"], entry["note"]), (True, "green placeholder"))
        self.assertNotIn("img", entry)


if __name__ == "__main__":
    unittest.main()
