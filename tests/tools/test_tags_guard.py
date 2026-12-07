import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path

from tags_guard import main, tags_guard_problems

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

    def test_a_renamed_file_is_refused(self):
        self.assertIn("data/tags.json is renamed, not modified or added", check([{"filename": "data/tags.json", "status": "renamed"}]))

    def test_an_empty_copy_is_refused(self):
        self.assertIn("empties data/tags.json (would remove every tag); merge by hand if intended", check(tags={}))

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

    def test_null_content_exits_with_an_error(self):
        code, out = self.run_main(CHANGED, "null")
        self.assertEqual(code, 1)
        self.assertIn("- data/tags.json: must be an object", out)


if __name__ == "__main__":
    unittest.main()
