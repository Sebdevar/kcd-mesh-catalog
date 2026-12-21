"""Local index of KCD2 meshes and materials, for finding materials and material variants.

  python kcdindex.py build                  rebuild index.db from the game archives (about 25 s)
  python kcdindex.py find <mesh path>       used slots, plus materials ranked by slot match
  python kcdindex.py search <word> [...]    materials whose path, slot names or textures hold every word
  python kcdindex.py material <mtl path>    one material's slots and textures, and the meshes that use it
  python kcdindex.py diff <mtl> <mtl>       compare two materials slot by slot

Paths may leave out "objects/", ".mtl" and ".cgf", and may use backslashes.
A search word starting with "-" excludes; "slot:x", "tex:x" or "path:x" looks in one place only.

index.db: mesh(path, material, used) / material(path, slots); JSON columns.
  used  = {slot number: triangles}; slots = [{name, shader, diffuse, tint, tex, hash}]
  It holds nothing that cannot be rebuilt, so it lives outside the repo: KCD_INDEX_DB, default ~/.kcd-mesh-index/index.db.
searched.json (beside this script, committed): past verdicts by mesh path, kept by hand, printed by find.
KCD_DATA overrides the game's Data folder.
"""
import hashlib, json, os, re, sqlite3, struct, sys, zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

HERE = Path(__file__).parent
DB = Path(os.environ.get("KCD_INDEX_DB", Path.home() / ".kcd-mesh-index" / "index.db"))
LOG = HERE / "searched.json"
DATA = Path(os.environ.get("KCD_DATA", "E:/steamlibrary/steamapps/common/kingdomcomedeliverance2/Data"))
IN_MESH = re.compile(rb"objects/[a-z0-9_/\-.]+", re.I)
BARE = re.compile(rb"\0*([a-z0-9_\-]+)\0", re.I)


def archives():
    return sorted(DATA.glob("*Objects*.pak")) + sorted(DATA.glob("*Characters*.pak"))


def stamp():
    return json.dumps([[a.name, a.stat().st_size, int(a.stat().st_mtime)] for a in archives()])


def clean(path, ext=""):
    """Normalise a path as typed: lower case, forward slashes, objects/ prefix, given extension."""
    p = path.strip().strip('"').replace("\\", "/").lower().lstrip("/")
    p = re.sub(r"\.(mtl|cgfm?)$", "", p)
    if not p.startswith("objects/"):
        p = "objects/" + p
    return p + ext


def mesh_material(b, folder):
    start = max(b.find(b"RCVer"), 0)
    for m in IN_MESH.finditer(b, start):
        f = m.group().rstrip(b".").lower()
        if not f.endswith((b".max", b".cgf", b".tif", b".dds")):
            return f.decode()
    end = b.find(b"\0", start)
    m = BARE.match(b, end) if end >= 0 else None
    return f"{folder}/{m.group(1).decode().lower()}" if m else None


def used_slots(b):
    used = {}
    if b[:4] != b"CrCh":
        return used
    _, _, n, off = struct.unpack_from("<4sIII", b, 0)
    for i in range(n):
        kind, _, _, _, o = struct.unpack_from("<HHIII", b, off + i * 16)
        if kind == 0x1017:
            _, count = struct.unpack_from("<II", b, o)
            for j in range(count):
                _, idx, _, _, mat = struct.unpack_from("<5I", b, o + 16 + j * 36)
                used[mat] = used.get(mat, 0) + idx // 3
    return used


def flags_of(s):
    """Shader feature flags (StringGenMask), e.g. ['DETAIL_ATLAS', 'USE_FIRST_UV_DETMAP']."""
    return sorted(f for f in (s.get("StringGenMask") or "").upper().split("%") if f)


def slots_of(b):
    root = ET.fromstring(b)
    subs = root.find("SubMaterials")
    out = []
    for s in (subs.findall("Material") if subs is not None else [root]):
        tex = {t.get("Map"): (t.get("File") or "").lower() for t in s.iter("Texture")}
        out.append({"name": (s.get("Name") or "").lower(), "shader": s.get("Shader"), "diffuse": tex.get("Diffuse"),
                    "tint": s.get("Diffuse"), "tex": tex, "flags": flags_of(s), "hash": hashlib.md5(ET.tostring(s)).hexdigest()[:8]})
    return out


def build():
    mats, meshes, used, bad = {}, {}, {}, []
    for a in archives():
        with zipfile.ZipFile(a) as z:
            for n in z.namelist():
                p = n.replace("\\", "/").lower()
                try:
                    if p.endswith(".mtl"):
                        mats[p[:-4]] = slots_of(z.read(n))
                    elif p.endswith((".cgf", ".cgfm")):
                        b = z.read(n)
                        if p.endswith(".cgf"):
                            meshes[p] = mesh_material(b, p.rpartition("/")[0])
                        u = used_slots(b)
                        if u:
                            used[p.removesuffix("m") if p.endswith(".cgfm") else p] = u
                except Exception as e:
                    bad.append(f"{p}: {e}")
    DB.parent.mkdir(parents=True, exist_ok=True)
    DB.unlink(missing_ok=True)
    c = sqlite3.connect(DB)
    c.executescript("create table mesh(path primary key, material, used);"
                    "create table material(path primary key, slots); create table meta(stamp);")
    c.executemany("insert into mesh values(?,?,?)", [(p, m, json.dumps(used.get(p, {}))) for p, m in meshes.items()])
    c.executemany("insert into material values(?,?)", [(p, json.dumps(s)) for p, s in mats.items()])
    c.execute("insert into meta values(?)", (stamp(),))
    c.commit()
    print(f"{len(meshes)} meshes ({len(used)} with slots), {len(mats)} materials, {len(bad)} unreadable")
    print("\n".join(bad[:5]))


OPEN = []


def connect(check=True):
    """Open the index; closed again when the command ends (see run)."""
    if not DB.exists():
        sys.exit(f"no index at {DB}; run: python {Path(__file__).name} build")
    c = sqlite3.connect(DB)
    OPEN.append(c)
    if check and DATA.exists() and c.execute("select stamp from meta").fetchone()[0] != stamp():
        print("WARNING: game archives changed since the index was built; run build")
    return c


def material_slots(c, path):
    row = c.execute("select slots from material where path=?", (path,)).fetchone()
    if not row:
        near = [p for (p,) in c.execute("select path from material where path like ?", (f"%{path.rpartition('/')[2]}%",))]
        sys.exit(f"no material {path}" + (f"; did you mean: {', '.join(near[:8])}" if near else ""))
    return json.loads(row[0])


def meshes_using(c, mat):
    return [p for (p,) in c.execute("select path from mesh where material=? order by path", (mat,)) if "_lod" not in p]


def find(path):
    path = clean(path, ".cgf")
    c = connect()
    log = json.loads(LOG.read_text("utf8")) if LOG.exists() else {}
    if path in log:
        print("ALREADY SEARCHED:", log[path])
    row = c.execute("select material, used from mesh where path=?", (path,)).fetchone()
    if not row:
        near = [p for (p,) in c.execute("select path from mesh where path like ?", (f"%{path.rpartition('/')[2][:-4]}%",))]
        sys.exit(f"no mesh {path}" + (f"; did you mean: {', '.join(near[:8])}" if near else ""))
    mat, used = row
    used = {int(k): v for k, v in json.loads(used).items()}
    mats = {p: json.loads(s) for p, s in c.execute("select * from material")}
    if mat not in mats:
        sys.exit(f"mesh {path} names material {mat}, which is not in the archives")
    own = mats[mat]
    print("material", mat, f"({len(own)} slots)")
    for i, s in enumerate(own):
        print(f"  {i:2} {s['name']:28} tris {used.get(i, 0):6} {s['diffuse']} {s['tint']}"
              + (" " + FIRST_UV if FIRST_UV in s.get("flags", []) else ""))
    print("meshes sharing it:", meshes_using(c, mat))
    seen = [i for i in used if used[i] and i < len(own) and not re.search("proxy|lod", own[i]["name"])]
    rows = []
    for p, s in mats.items():
        if p == mat:
            continue
        names = sum(i < len(s) and s[i]["name"] == own[i]["name"] for i in seen)
        tex = sum(i < len(s) and bool(s[i]["diffuse"]) and s[i]["diffuse"] == own[i]["diffuse"] for i in seen)
        near = p.rpartition("/")[0] == mat.rpartition("/")[0]
        if names or tex or near:
            rows.append((names, tex, near, p, [x["name"] for x in s], uv_breaks(own, s, seen)))
    rows.sort(key=lambda r: (-(r[0] + r[1]), not r[2], r[3]))
    print(f"visible slots {len(seen)}; candidates: name matches, diffuse matches, same folder")
    print(f"  UV! [slots] = the mesh's slot uses {FIRST_UV} and the candidate's does not: it renders"
          " white or smeared there (one UV set), so the candidate fails")
    for r in rows[:25]:
        print(" ", *r[:4], r[4][:14], f"UV! {r[5]}" if r[5] else "")


FIRST_UV = "USE_FIRST_UV_DETMAP"


def uv_breaks(own, cand, seen):
    """Visible slots where the mesh's material reads its detail map from the first UV set and the
    candidate does not. KCD2 meshes carry one UV set, so such a slot renders wrong (the stairs_platform_a
    planks went white with handrail_wooden_stairs, 2026-12-21)."""
    out = []
    for i in seen:
        x = cand[i] if i < len(cand) else None
        drawn = x and (x["shader"] or "").lower() != "nodraw"
        if drawn and FIRST_UV in own[i].get("flags", []) and FIRST_UV not in x.get("flags", []):
            out.append(i)
    return out


def parse_terms(words):
    """[(place or None, word, wanted)] from search words like 'stone', '-moss', 'tex:plaster'."""
    out = []
    for w in words:
        wanted = not w.startswith("-")
        w = w.lstrip("-").lower()
        place, _, rest = w.partition(":")
        if rest and place in ("slot", "tex", "path"):
            out.append((place, rest, wanted))
        else:
            out.append((None, w, wanted))
    return out


def term_hits(path, slots, place, word):
    """Slot numbers that hold the word (or [-1] for a path hit); empty when nothing does."""
    if place in (None, "path") and word in path:
        return [-1]
    if place == "path":
        return []
    hits = []
    for i, s in enumerate(slots):
        if place in (None, "slot") and word in s["name"]:
            hits.append(i)
        elif place in (None, "tex") and any(word in t for t in s["tex"].values()):
            hits.append(i)
    return hits


def search(*words, limit=40):
    if not words:
        sys.exit("search needs at least one word")
    terms = parse_terms(words)
    c = connect(check=False)
    rows = []
    for path, raw in c.execute("select * from material"):
        slots = json.loads(raw)
        hits, ok = set(), True
        for place, word, wanted in terms:
            h = term_hits(path, slots, place, word)
            if bool(h) != wanted:
                ok = False
                break
            if wanted:
                hits.update(h)
        if ok:
            rows.append((path, slots, sorted(hits)))
    users = {}
    for (m,) in c.execute("select material from mesh where instr(path, '_lod') = 0"):
        users[m] = users.get(m, 0) + 1
    rows.sort(key=lambda r: (-users.get(r[0], 0), r[0]))
    print(f"{len(rows)} materials (most used first; meshes using each in brackets)")
    for path, slots, hits in rows[:limit]:
        shown = [i for i in hits if i >= 0][:4]
        detail = "; ".join(f"{i} {slots[i]['name']}: {slots[i]['diffuse']}" for i in shown)
        print(f"  {path} [{users.get(path, 0)}] {len(slots)} slots" + (f" | {detail}" if detail else ""))
    if len(rows) > limit:
        print(f"  ... {len(rows) - limit} more; add a word to narrow")


def material(path):
    path = clean(path)
    c = connect(check=False)
    slots = material_slots(c, path)
    print("material", path, f"({len(slots)} slots)")
    for i, s in enumerate(slots):
        print(f"  {i:2} {s['name']:28} {s['shader'] or '':14} tint {s['tint']}")
        if s.get("flags"):
            print(f"       flags     {' '.join(s['flags'])}")
        for k, v in s["tex"].items():
            print(f"       {k:9} {v}")
    users = meshes_using(c, path)
    print(f"meshes using it ({len(users)}):")
    for p in users[:30]:
        print(" ", p)
    if len(users) > 30:
        print(f"  ... {len(users) - 30} more")


def diff(a, b):
    c = connect(check=False)
    a, b = (material_slots(c, clean(p)) for p in (a, b))
    for i in range(max(len(a), len(b))):
        x, y = (s[i] if i < len(s) else None for s in (a, b))
        if x and y and x["hash"] == y["hash"]:
            print(i, x["name"], "identical")
        else:
            for s in (x, y):
                print(i, s and (s["name"], s["shader"], s["tint"], s.get("flags"), s["tex"]))


COMMANDS = {"build": build, "find": find, "search": search, "material": material, "diff": diff}


def run(name, *args):
    """Run one command, closing the index afterwards (Windows cannot delete an open database)."""
    try:
        COMMANDS[name](*args)
    finally:
        while OPEN:
            OPEN.pop().close()

if __name__ == "__main__":
    if len(sys.argv) < 2 or sys.argv[1] not in COMMANDS:
        sys.exit(__doc__)
    run(*sys.argv[1:])
