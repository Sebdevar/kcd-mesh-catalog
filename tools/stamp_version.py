"""Give every local file the site loads a ?v=<version> key, so a deploy reaches returning visitors at once.

    python tools/stamp_version.py <site folder> <version>

GitHub Pages lets browsers keep a file for 10 minutes. A new key is a new address, so the browser downloads
the new file instead of reusing its copy, and never mixes old and new modules. The deploy workflow runs this
on its copy of the site with the commit id; the files in the repository carry no keys.
"""
import re
import sys
from pathlib import Path

# the stylesheet and script links in a page, and the relative imports in a module
LOCAL_REFERENCE = re.compile(r'((?:href|src)="(?:css|js)/[^"?]+|from "\./[^"?]+)"')


def stamped(text, version):
    return LOCAL_REFERENCE.sub(rf'\1?v={version}"', text)


def site_sources(site):
    return [*sorted(site.glob("*.html")), *sorted((site / "js").glob("*.js"))]


def main(site, version):
    for source in site_sources(Path(site)):
        source.write_text(stamped(source.read_text(encoding="utf-8"), version), encoding="utf-8")
        print(f"{source}: ?v={version}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(*sys.argv[1:])
