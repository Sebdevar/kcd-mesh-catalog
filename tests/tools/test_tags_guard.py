import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from tags_guard import main, tags_guard_problems

MESH = "objects/manmade/barrels/barrel_a.cgf"
MESHES = {MESH}
TAGS = {MESH: ["barrel", "wood"]}
CHANGED = [{"filename": "data/tags.json", "status": "modified"}]


MANY = [f"objects/m{i}.cgf" for i in range(20)]
DROP = "drops most tags: {} mesh-tag pairs, down from {} on main; the owner can merge by hand if intended"


def check(files=CHANGED, tags=TAGS, branch="tags/snapshot", main_tags=None, meshes=MESHES):
    return tags_guard_problems(files, tags, meshes, branch, main_tags)


def pairs(meshes, count):
    """A tags copy with `count` mesh-tag pairs, one tag per mesh."""
    return {mesh: ["x"] for mesh in meshes[:count]}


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

    def test_a_renamed_file_is_refused(self):
        self.assertIn("data/tags.json is renamed, not modified or added", check([{"filename": "data/tags.json", "status": "renamed"}]))

    def test_an_empty_copy_is_refused(self):
        self.assertIn("empties data/tags.json (would remove every tag); merge by hand if intended", check(tags={}))

    def test_a_copy_with_fewer_than_half_of_mains_pairs_is_refused(self):
        self.assertIn(DROP.format(9, 20), check(tags=pairs(MANY, 9), main_tags=pairs(MANY, 20), meshes=set(MANY)))

    def test_a_copy_with_half_of_mains_pairs_passes(self):
        self.assertEqual(check(tags=pairs(MANY, 10), main_tags=pairs(MANY, 20), meshes=set(MANY)), [])

    def test_pairs_count_every_tag_of_every_mesh(self):
        main_tags = {MANY[0]: [f"t{i}" for i in range(30)]}
        self.assertIn(DROP.format(14, 30), check(tags={MANY[0]: [f"t{i}" for i in range(14)]}, main_tags=main_tags, meshes=set(MANY)))
        self.assertEqual(check(tags={MANY[0]: [f"t{i}" for i in range(15)]}, main_tags=main_tags, meshes=set(MANY)), [])

    def test_a_small_main_is_not_compared(self):
        self.assertEqual(check(tags=pairs(MANY, 1), main_tags=pairs(MANY, 19), meshes=set(MANY)), [])

    def test_without_mains_copy_nothing_is_compared(self):
        self.assertEqual(check(tags=pairs(MANY, 1), meshes=set(MANY)), [])

    def test_an_empty_copy_is_reported_once(self):
        found = check(tags={}, main_tags=pairs(MANY, 20), meshes=set(MANY))
        self.assertEqual([problem for problem in found if "merge by hand" in problem],
                         ["empties data/tags.json (would remove every tag); merge by hand if intended"])

    def test_missing_content_is_refused(self):
        self.assertIn("data/tags.json: must be an object", check(tags=None))

    def test_content_must_be_an_object(self):
        self.assertIn("data/tags.json: must be an object", check(tags=[MESH]))

    def test_content_problems_are_listed(self):
        self.assertIn("objects/ghost.cgf: not in data/meshes.json", check(tags={"objects/ghost.cgf": ["x"]}))
        self.assertIn(f"{MESH}: has an empty tag list", check(tags={MESH: []}))


class CommandLineTest(unittest.TestCase):
    def run_main(self, files, text, branch="tags/snapshot"):
        with tempfile.TemporaryDirectory() as folder:
            (Path(folder) / "files.json").write_text(json.dumps(files), encoding="utf-8")
            (Path(folder) / "tags.json").write_text(text, encoding="utf-8")
            out = io.StringIO()
            with contextlib.redirect_stdout(out), self.assertRaises(SystemExit) as raised:
                main(str(Path(folder) / "files.json"), str(Path(folder) / "tags.json"), branch)
        return raised.exception.code, out.getvalue()

    def test_text_that_is_not_json_is_reported_with_the_other_problems(self):
        code, out = self.run_main([{"filename": "README.md", "status": "modified"}], "{not json", branch="tags/other")
        self.assertEqual(code, 1)
        for line in ("- data/tags.json is not valid JSON", "- branch should be tags/snapshot, not tags/other",
                     "- changes README.md, which the tags copy may not touch", "- does not change data/tags.json"):
            self.assertIn(line, out)

    def test_mains_own_copy_is_compared(self):
        with tempfile.TemporaryDirectory() as folder:
            main_file = Path(folder) / "main_tags.json"
            main_file.write_text(json.dumps(pairs(MANY, 20)), encoding="utf-8")
            with mock.patch("tags_guard.TAGS_FILE", main_file), mock.patch("tags_guard.mesh_paths", return_value=set(MANY)):
                code, out = self.run_main(CHANGED, json.dumps(pairs(MANY, 9)))
        self.assertEqual(code, 1)
        self.assertIn(f"- {DROP.format(9, 20)}", out)

    def test_null_content_exits_with_an_error(self):
        code, out = self.run_main(CHANGED, "null")
        self.assertEqual(code, 1)
        self.assertIn("- data/tags.json: must be an object", out)


if __name__ == "__main__":
    unittest.main()
