import re
import unittest

from catalogue_files import ROOT
from stamp_version import site_sources, stamped

# Counted independently of the script's own pattern: every import statement, and every href or src
# that does not point to another site or to another page of this one.
IMPORTS = re.compile(r"^import\b[^;]*?[\"']([^\"']+)[\"']", re.MULTILINE)
PAGE_LINKS = re.compile(r'(?:href|src)="(?!https?:|#|data:|\./"|[\w-]+\.html)([^"]+)"')


class StampedTest(unittest.TestCase):
    def test_page_links_and_module_imports(self):
        page = '<link rel="stylesheet" href="css/style.css">\n<script type="module" src="js/main.js"></script>'
        self.assertEqual(stamped(page, "abc"),
                         '<link rel="stylesheet" href="css/style.css?v=abc">\n'
                         '<script type="module" src="js/main.js?v=abc"></script>')
        self.assertEqual(stamped('import { x } from "./view.js";', "abc"), 'import { x } from "./view.js?v=abc";')

    def test_leaves_other_addresses_alone(self):
        text = '<a href="https://example.com/js/x.js">\nimport { test } from "node:test";\nfetch("data/meshes.json")'
        self.assertEqual(stamped(text, "abc"), text)


class SiteFilesTest(unittest.TestCase):
    """The real site files: every local reference gets the key, and none is written with a key by hand."""

    def test_every_local_reference_is_stamped(self):
        for source in site_sources(ROOT):
            text = source.read_text(encoding="utf-8")
            references = (PAGE_LINKS if source.suffix == ".html" else IMPORTS).findall(text)
            with self.subTest(file=source.name):
                for reference in references:
                    self.assertTrue(reference.startswith(("./", "css/", "js/")), reference)
                    self.assertNotIn("?v=", reference, "keys are added at deploy time, not written by hand")
                self.assertEqual(stamped(text, "abc").count("?v=abc"), len(references))

    def test_pages_load_the_stylesheet_and_their_script(self):
        for page, script in (("index.html", "js/main.js"), ("upload.html", "js/upload.js")):
            with self.subTest(page=page):
                text = (ROOT / page).read_text(encoding="utf-8")
                self.assertEqual(PAGE_LINKS.findall(text), ["css/style.css", script])

    def test_every_page_is_a_site_source(self):
        names = [source.name for source in site_sources(ROOT)]
        self.assertIn("index.html", names)
        self.assertIn("upload.html", names)


if __name__ == "__main__":
    unittest.main()
