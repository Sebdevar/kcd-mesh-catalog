import unittest

from tags_guard import tags_guard_problems

MESH = "objects/manmade/barrels/barrel_a.cgf"
MESHES = {MESH}
TAGS = {MESH: ["barrel", "wood"]}
CHANGED = [{"filename": "data/tags.json", "status": "modified"}]


def check(files=CHANGED, tags=TAGS, branch="tags/snapshot"):
    return tags_guard_problems(files, tags, MESHES, branch)


class TagsGuardTest(unittest.TestCase):
    def test_a_good_copy_passes(self):
        self.assertEqual(check(), [])
        self.assertEqual(check([{"filename": "data/tags.json", "status": "added"}]), [])

    def test_another_branch_is_refused(self):
        self.assertIn("branch should be tags/snapshot, not tags/other", check(branch="tags/other"))

    def test_another_file_is_refused(self):
        extra = CHANGED + [{"filename": "tools/check_data.py", "status": "modified"}]
        self.assertIn("changes tools/check_data.py, which the tags copy may not touch", check(extra))

    def test_data_tags_json_must_be_changed_not_removed(self):
        self.assertIn("data/tags.json is removed, not modified or added", check([{"filename": "data/tags.json", "status": "removed"}]))
        self.assertIn("does not change data/tags.json", check([]))

    def test_content_must_be_an_object(self):
        self.assertIn("data/tags.json: must be an object", check(tags=[MESH]))

    def test_content_problems_are_listed(self):
        self.assertIn("objects/ghost.cgf: not in data/meshes.json", check(tags={"objects/ghost.cgf": ["x"]}))
        self.assertIn(f"{MESH}: has an empty tag list", check(tags={MESH: []}))


if __name__ == "__main__":
    unittest.main()
