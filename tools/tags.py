"""The owner's tag edits: remove, delete, merge, rename, list and restore. Calls the relay's POST /admin/tags.

    python tools/tags.py list
    python tools/tags.py remove <mesh path> <tag>
    python tools/tags.py delete <tag>
    python tools/tags.py merge <from tag> <into tag>
    python tools/tags.py rename <tag> <new name>
    python tools/tags.py restore

The admin passcode comes from the environment, in PowerShell: $env:TAGS_ADMIN_PASSCODE = "..."
restore replaces the live tags with data/tags.json, after showing what would be lost and asking for "yes".
"""
import json
import os
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

from catalogue_files import ROOT, TAGS_FILE, read_json

CONFIG_FILE = ROOT / "js" / "relay-config.js"
USER_AGENT = "kcd-mesh-catalog-tags"
TIMEOUT = 30
MAX_LISTED = 50
ARGUMENTS = {"list": 0, "remove": 2, "delete": 1, "merge": 2, "rename": 2}
USAGE = """Usage:
  python tools/tags.py list
  python tools/tags.py remove <mesh path> <tag>
  python tools/tags.py delete <tag>
  python tools/tags.py merge <from tag> <into tag>
  python tools/tags.py rename <tag> <new name>
  python tools/tags.py restore"""
NO_PASSCODE = """TAGS_ADMIN_PASSCODE is not set. In PowerShell, set it for this window first:
  $env:TAGS_ADMIN_PASSCODE = "..."
"""


def relay_url(config=CONFIG_FILE):
    """The relay's address from js/relay-config.js, without a trailing slash."""
    match = re.search(r'RELAY_URL\s*=\s*"([^"]*)"', Path(config).read_text(encoding="utf-8"))
    if not match or not match.group(1):
        raise SystemExit(f"No RELAY_URL in {config}")
    url = match.group(1).rstrip("/")
    if not url.startswith("https://") and not re.match(r"http://(localhost|127\.0\.0\.1)(:\d+)?$", url):
        raise SystemExit(f"RELAY_URL in {config} must start with https:// (the passcode travels in the request)")
    return url


def admin_body(args, passcode):
    """The /admin/tags request body for a command line (not restore); exits with the usage text when the arguments are wrong."""
    if not args or args[0] not in ARGUMENTS or len(args) - 1 != ARGUMENTS[args[0]]:
        raise SystemExit(USAGE)
    action, rest = args[0], args[1:]
    body = {"passcode": passcode, "action": action}
    if action == "remove":
        body.update(mesh=rest[0].lower(), tag=rest[1])
    elif action == "delete":
        body["tag"] = rest[0]
    elif action == "merge":
        body.update({"from": rest[0], "into": rest[1]})
    elif action == "rename":
        body.update(tag=rest[0], name=rest[1])
    return body


def restore_diff(live, saved):
    """(mesh, tag) pairs the live tags have that the saved ones lack, and pairs the saved ones have that the live ones lack."""
    def pairs(meshes):  # keyed as the relay compares them: mesh and tag lowercased (lower, as JavaScript's toLowerCase)
        return {(mesh.lower(), tag.lower()): (mesh, tag) for mesh, names in meshes.items() for tag in names}
    live_pairs, saved_pairs = pairs(live), pairs(saved)
    return (sorted(live_pairs[key] for key in live_pairs.keys() - saved_pairs.keys()),
            sorted(saved_pairs[key] for key in saved_pairs.keys() - live_pairs.keys()))


def count(number, noun):
    return f"{number} {noun}" + ("" if number == 1 else "es" if noun == "mesh" else "s")


def format_result(action, answer):
    """A line or two telling the owner what an admin action did."""
    if action == "list":
        tags = answer["tags"]
        return "\n".join(f"{tags[name]:>5}  {name}" for name in sorted(tags, key=str.lower)) or "No tags yet."
    if action == "remove":
        return "Removed." if answer["removed"] else "That mesh did not have that tag."
    if action in ("delete", "merge"):
        return f"Done, on {count(answer['meshes'], 'mesh')}."
    if action == "rename":
        return f"Renamed to {answer['name']}."
    return f"Replaced the live tags: {count(answer['meshes'], 'mesh')}."


def send(request, opener):
    """The relay's JSON answer; a failure becomes a SystemExit with a one-line message."""
    try:
        with opener(request, timeout=TIMEOUT) as response:
            answer = json.loads(response.read())
        if not isinstance(answer, dict):
            raise ValueError("not an object")
        return answer
    except urllib.error.HTTPError as error:
        try:
            message = json.loads(error.read())["error"]
        except (ValueError, KeyError, TypeError):
            message = f"The relay answered {error.code}."
        raise SystemExit(message) from None
    except ValueError:
        raise SystemExit("The relay's answer was not JSON.") from None
    except (urllib.error.URLError, OSError) as error:
        raise SystemExit(f"Cannot reach the relay: {getattr(error, 'reason', error)}") from None


def post(url, body, opener):
    request = urllib.request.Request(f"{url}/admin/tags", json.dumps(body).encode(), {"Content-Type": "application/json", "User-Agent": USER_AGENT})
    return send(request, opener)


def restore(url, passcode, opener, input):
    """Compare the live tags with data/tags.json, show what would be lost, and replace them only on a typed "yes"."""
    live = send(urllib.request.Request(f"{url}/tags", headers={"User-Agent": USER_AGENT}), opener)["meshes"]
    try:
        saved = read_json(TAGS_FILE, {})
    except ValueError:
        raise SystemExit("data/tags.json is not valid JSON.") from None
    if not isinstance(saved, dict):
        raise SystemExit("data/tags.json is not an object of tag lists.")
    lost, gained = restore_diff(live, saved)
    print(f"{len(lost)} tag pairs would be lost, {len(gained)} gained.")
    for mesh, tag in lost[:MAX_LISTED]:
        print(f"  lost: {mesh}: {tag}")
    if len(lost) > MAX_LISTED:
        print(f"  ... and {len(lost) - MAX_LISTED} more")
    try:
        answer = input("Type yes to replace the live tags with data/tags.json:")
    except EOFError:
        answer = ""
    if answer != "yes":
        raise SystemExit("Nothing changed.")
    return format_result("replace", post(url, {"passcode": passcode, "action": "replace", "meshes": saved}, opener))


def main(argv=None, opener=urllib.request.urlopen, input=input, env=os.environ, url=None):
    """Runs one command; returns the exit code."""
    for stream in (sys.stdout, sys.stderr):  # tag names may be outside the console's code page
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    args = list(sys.argv[1:] if argv is None else argv)
    try:
        passcode = env.get("TAGS_ADMIN_PASSCODE")
        if args != ["restore"]:
            admin_body(args, "")  # checks the arguments before anything else
        if not passcode:
            raise SystemExit(NO_PASSCODE)
        url = url or relay_url()
        if args == ["restore"]:
            print(restore(url, passcode, opener, input))
        else:
            print(format_result(args[0], post(url, admin_body(args, passcode), opener)))
    except SystemExit as stop:
        if stop.code not in (None, 0):
            print(stop.code, file=sys.stderr)
            return 1
        return 0
    return 0


if __name__ == "__main__":
    sys.exit(main())
