import contextlib
import io
import json
import unittest
import urllib.error

import tags
from tags import USAGE, admin_body, format_result, main, relay_url, restore_diff

URL = "https://relay.example"


class FakeAnswer:
    def __init__(self, data):
        self.data = data

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def read(self):
        return json.dumps(self.data).encode()


class FakeOpener:
    """Records requests and answers each with the next queued answer (or raises it, if it is an exception)."""

    def __init__(self, *answers):
        self.answers = list(answers)
        self.requests = []

    def __call__(self, request, timeout=None):
        self.requests.append(request)
        answer = self.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return FakeAnswer(answer)


def http_error(status, message):
    return urllib.error.HTTPError(URL, status, "x", {}, io.BytesIO(json.dumps({"error": message}).encode()))


def run(argv, opener=None, answers=(), env=None):
    """main() with captured output; returns (exit code, stdout, stderr, opener)."""
    opener = opener or FakeOpener()
    out, err = io.StringIO(), io.StringIO()
    typed = list(answers)
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        code = main(argv, opener=opener, input=lambda prompt="": (print(prompt, end=""), typed.pop(0))[1],
                    env={"TAGS_ADMIN_PASSCODE": "pw"} if env is None else env, url=URL)
    return code, out.getvalue(), err.getvalue(), opener


class RelayUrlTest(unittest.TestCase):
    def test_reads_the_real_config(self):
        self.assertRegex(relay_url(), r"^https://[^/\s]+$")


class AdminBodyTest(unittest.TestCase):
    def test_each_command(self):
        self.assertEqual(admin_body(["list"], "pw"), {"passcode": "pw", "action": "list"})
        self.assertEqual(admin_body(["remove", "Objects/A.cgf", "Fence"], "pw"),
                         {"passcode": "pw", "action": "remove", "mesh": "objects/a.cgf", "tag": "Fence"})
        self.assertEqual(admin_body(["delete", "Fence"], "pw"), {"passcode": "pw", "action": "delete", "tag": "Fence"})
        self.assertEqual(admin_body(["merge", "Fences", "Fence"], "pw"),
                         {"passcode": "pw", "action": "merge", "from": "Fences", "into": "Fence"})
        self.assertEqual(admin_body(["rename", "Fence", "Wooden fence"], "pw"),
                         {"passcode": "pw", "action": "rename", "tag": "Fence", "name": "Wooden fence"})

    def test_wrong_argument_counts_are_usage_errors(self):
        for args in ([], ["remove", "m"], ["delete"], ["delete", "a", "b"], ["merge", "a"], ["rename", "a", "b", "c"], ["list", "x"], ["nope"]):
            with self.assertRaises(SystemExit, msg=args) as caught:
                admin_body(args, "pw")
            self.assertIn("Usage", str(caught.exception))


class RestoreDiffTest(unittest.TestCase):
    def test_lost_and_gained_pairs(self):
        live = {"M": ["Fence", "Decal"]}
        saved = {"M": ["Fence"], "N": ["Decal"]}
        self.assertEqual(restore_diff(live, saved), ([("M", "Decal")], [("N", "Decal")]))

    def test_same_gives_nothing(self):
        self.assertEqual(restore_diff({"M": ["a"]}, {"M": ["a"]}), ([], []))


class FormatResultTest(unittest.TestCase):
    def test_each_action(self):
        self.assertIn("Fence", format_result("list", {"tags": {"Fence": 3}, "meshes": {}}))
        self.assertIn("3", format_result("list", {"tags": {"Fence": 3}, "meshes": {}}))
        self.assertIn("Removed", format_result("remove", {"removed": True}))
        self.assertIn("did not have", format_result("remove", {"removed": False}))
        self.assertIn("4 meshes", format_result("delete", {"meshes": 4}))
        self.assertIn("1 mesh.", format_result("merge", {"meshes": 1}))
        self.assertIn("Wooden fence", format_result("rename", {"name": "Wooden fence"}))
        self.assertIn("2 meshes", format_result("replace", {"meshes": 2}))


class MainTest(unittest.TestCase):
    def test_missing_passcode_explains_powershell(self):
        code, _, err, opener = run(["list"], env={})
        self.assertEqual(code, 1)
        self.assertIn('$env:TAGS_ADMIN_PASSCODE = "..."', err)
        self.assertEqual(opener.requests, [])

    def test_posts_the_admin_body(self):
        code, out, _, opener = run(["delete", "Fence"], FakeOpener({"meshes": 2}))
        self.assertEqual(code, 0)
        request = opener.requests[0]
        self.assertEqual(request.full_url, URL + "/admin/tags")
        self.assertEqual(json.loads(request.data), {"passcode": "pw", "action": "delete", "tag": "Fence"})
        self.assertEqual(request.get_header("User-agent"), "kcd-mesh-catalog-tags")
        self.assertIn("2 meshes", out)

    def test_http_error_prints_the_relay_message(self):
        code, _, err, _ = run(["delete", "Nope"], FakeOpener(http_error(404, "No such tag: Nope")))
        self.assertEqual(code, 1)
        self.assertIn("No such tag: Nope", err)
        self.assertNotIn("Traceback", err)

    def test_unreachable_relay(self):
        code, _, err, _ = run(["list"], FakeOpener(urllib.error.URLError("down")))
        self.assertEqual(code, 1)
        self.assertEqual(len(err.strip().splitlines()), 1)

    def test_usage_error_exits_1(self):
        code, _, err, _ = run(["delete"])
        self.assertEqual(code, 1)
        self.assertIn("Usage", err)


class RestoreTest(unittest.TestCase):
    def setUp(self):
        self.saved = {"n": ["Decal"], "m": ["Fence"]}
        self.original = tags.read_json
        tags.read_json = lambda path, default: self.saved
        self.addCleanup(setattr, tags, "read_json", self.original)
        self.live = {"tags": {}, "meshes": {"m": ["Fence", "Decal"]}}

    def test_yes_sends_replace(self):
        code, out, _, opener = run(["restore"], FakeOpener(self.live, {"meshes": 2}), answers=["yes"])
        self.assertEqual(code, 0)
        self.assertIn("m: Decal", out)
        self.assertIn("Type yes to replace the live tags with data/tags.json:", out)
        self.assertEqual(json.loads(opener.requests[1].data), {"passcode": "pw", "action": "replace", "meshes": self.saved})

    def test_anything_else_sends_nothing(self):
        code, _, _, opener = run(["restore"], FakeOpener(self.live), answers=["y"])
        self.assertEqual(code, 1)
        self.assertEqual(len(opener.requests), 1)


if __name__ == "__main__":
    unittest.main()
