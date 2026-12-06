# Several Photos per Mesh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the fixed front/back photo slots with an ordered list of any number of photos per mesh, shown as a gallery.

**Architecture:** `data/shots.json` entries get a `photos` list whose names are fixed by position (`<stem>.jpg`, `<stem>__2.jpg`, …), so an entry's photos are fully described by their count. The Python tools and the data check derive names from `image_name(mesh_path, position)`; the site reads `photos` and draws a gallery in the existing detail dialog.

**Tech Stack:** Python 3.14 standard library (`unittest`), plain ES modules tested with `node:test`, PowerShell 5.1 for `add_door.ps1`.

**Spec:** `docs/superpowers/specs/2026-12-06-multi-photo-design.md`

## Global Constraints

- Photo 1 is the card's thumbnail. Photo 1 is `img/<stem>.jpg`; photo N (N ≥ 2) is `img/<stem>__N.jpg`, `<stem>` as today (`objects/` dropped, `/` → `__`).
- An entry's `photos` lists exactly positions 1..N in order. `photos` may be empty only when `unusable: true`.
- The existing 191 photos carry over; the 82 `__back.jpg` files become `__2.jpg`. Nothing else in `img/` is renamed.
- No hand-written `?v=` keys in `index.html` or `js/` (the deploy adds them; `tests/tools/test_stamp_version.py` enforces it).
- Commands that must pass after every task: `python -m unittest discover -s tests -t .`, `npm test`, `python tools/check_data.py`.
- Work on branch `feat/multi-photo`; commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

- An `unusable` entry with no photos: the site must not count it as photographed, and the data check must accept it. (Task 1 and Task 3 tests.)
- `--replace N` with N = 0 or N greater than the photo count: a clear error, and no file copied or renamed. (Task 2 test on `photo_position`.)
- `--first` on a mesh with no photos yet: it simply becomes photo 1. (Task 2 test.)
- After `--first` renames files, browsers must not show the old image at a reused name: every change sets a new `v`. (Task 2 test.)
- The gallery with one photo shows no row of small photos and the arrow keys do nothing; opening a second mesh starts on its photo 1, not on the position left from the first. (Task 4 browser check.)

---

### Task 1: Photo names, the data check and the migration

**Files:**
- Modify: `tools/catalogue_files.py` (`image_name`)
- Modify: `tools/check_data.py` (`problems`)
- Modify: `data/shots.json`, `img/*__back.jpg` → `img/*__2.jpg` (by a one-off script, not committed)
- Modify: `README.md` (the `shots.json` example and the line about `"back"`)
- Test: `tests/tools/test_catalogue_files.py`, `tests/tools/test_check_data.py`

**Interfaces:**
- Produces: `image_name(mesh_path: str, position: int) -> str` in `catalogue_files.py`;
  `problems(mesh_paths: set[str], shots: dict, image_files: set[str]) -> list[str]` (same signature, new rules).

- [ ] **Step 1: Write the failing tests**

`test_catalogue_files.py` (replace the two `back` tests), with `MESH = "objects/manmade/barrels/barrel_a.cgf"`:
```python
def test_first_photo_keeps_the_plain_name(self):
    self.assertEqual(image_name(MESH, 1), "img/manmade__barrels__barrel_a.jpg")

def test_later_photos_are_numbered(self):
    self.assertEqual(image_name(MESH, 2), "img/manmade__barrels__barrel_a__2.jpg")
    self.assertEqual(image_name(MESH, 12), "img/manmade__barrels__barrel_a__12.jpg")
```

`test_check_data.py` (rewrite), with `P1 = image_name(MESH, 1)`, `P2 = image_name(MESH, 2)`:
- `test_consistent_data`: `problems({MESH}, {MESH: {"photos": [P1, P2]}}, {P1, P2}) == []`
- `test_unusable_needs_no_photo`: `problems({MESH}, {MESH: {"unusable": True, "photos": []}}, set()) == []`
- `test_entry_without_photos_or_unusable`: `{MESH: {"photos": []}}` gives `[f"{MESH}: has no photos and is not unusable"]`
- `test_photos_out_of_order`: `{MESH: {"photos": [P2, P1]}}` with both files gives
  `[f"{MESH}: photo 1 should be {P1}, not {P2}", f"{MESH}: photo 2 should be {P2}, not {P1}"]`
- `test_each_kind_of_problem`: shots `{"objects/gone.cgf": {"photos": ["img/gone.jpg"]}, MESH: {"photos": [P1]}}`, files `{"img/stray.jpg"}` gives, in this order:
  `"objects/gone.cgf: not in data/meshes.json"`, `"objects/gone.cgf: img/gone.jpg is missing"`, `f"{MESH}: {P1} is missing"`, `"img/stray.jpg: not used by any shot"`
- `test_old_fields_are_rejected`: `{MESH: {"img": P1, "photos": [P1]}}` with `{P1}` gives `[f"{MESH}: uses the old img/back fields"]`

- [ ] **Step 2: Run the tests to verify they fail**

Run: `python -m unittest discover -s tests -t .`
Expected: FAIL (`image_name()` gets an int; `problems` still reads `img`/`back`).

- [ ] **Step 3: Implement**

`image_name(mesh_path, position)`: suffix `""` for position 1, `f"__{position}"` otherwise.
`problems`: per entry, in this order: unknown mesh; old `img`/`back` keys present; no photos and not unusable; then for each photo at position i (from 1), name mismatch, then missing file. Collect used names; unused files last, sorted. Messages exactly as in the tests.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `python -m unittest discover -s tests -t .`
Expected: OK. (`python tools/check_data.py` now fails on the real data: expected until Step 5.)

- [ ] **Step 5: Migrate the real data with a one-off script in the scratchpad (not committed)**

For each entry: `photos = [img]`, plus `image_name(path, 2)` when there is a `back`; delete `img` and `back`; `git mv` each `__back.jpg` to its `__2.jpg` name; write `shots.json` with `write_json(SHOTS_FILE, dict(sorted(shots.items())))`.

- [ ] **Step 6: Verify the migration**

Run: `python tools/check_data.py`
Expected: `109 shots and 191 images are consistent with 7480 meshes`. Also `git status` shows 82 renames and no deletions.

- [ ] **Step 7: Update `README.md`** (the `shots.json` example uses `"photos": [...]`; photo 1 is the thumbnail; photo N is `__N`).

- [ ] **Step 8: Commit**

```bash
git add -A tools/catalogue_files.py tools/check_data.py tests/tools data/shots.json img README.md
git commit -m "Store photos as an ordered list; door backs become photo 2"
```

Note: the site still reads `img` until Task 3. Do not deploy between tasks (nothing deploys until the branch merges).

---

### Task 2: `add_shot.py` adds, reorders and replaces photos

**Files:**
- Modify: `tools/add_shot.py`, `tools/add_door.ps1`, `README.md` (the `add_shot.py` usage lines)
- Test: `tests/tools/test_add_shot.py` (rewrite)

**Interfaces:**
- Consumes: `image_name(mesh_path, position)` from Task 1.
- Produces, all in `add_shot.py`:
  - `photo_position(count: int, first: bool, replace: int | None) -> int`: where the new photo goes. Append → `count + 1`; `first` → `1`; `replace` → that number. Raises `ValueError` when `replace` is not in `1..count`.
  - `renames_for_first(mesh_path: str, count: int) -> list[tuple[str, str]]`: the file moves that shift photos 1..count down one, last first, so nothing is overwritten.
  - `updated_entry(old_entry: dict, mesh_path: str, photo_count: int, unusable: bool, note: str) -> dict`: `photos` = names 1..photo_count; keeps the old note unless a new one is given; keeps or adds `unusable`; new `v`.

- [ ] **Step 1: Write the failing tests**

With `MESH` as in Task 1 and `name = lambda n: image_name(MESH, n)`:
- `test_append_goes_last`: `photo_position(2, first=False, replace=None) == 3`
- `test_first_on_an_empty_mesh_is_photo_1`: `photo_position(0, first=True, replace=None) == 1`
- `test_replace_must_name_an_existing_photo`: `photo_position(2, False, 2) == 2`; `photo_position(2, False, 0)` and `photo_position(2, False, 3)` raise `ValueError`
- `test_renames_for_first_start_from_the_last`: `renames_for_first(MESH, 2) == [(name(2), name(3)), (name(1), name(2))]`; `renames_for_first(MESH, 0) == []`
- `test_entry_lists_photos_by_position`: `updated_entry({}, MESH, 3, False, "")["photos"] == [name(1), name(2), name(3)]`
- `test_note_kept_unless_replaced`: old `{"photos": [name(1)], "note": "old", "v": 1}` keeps `"old"` with note `""`, becomes `"new"` with note `"new"`
- `test_unusable_keeps_the_photos`: old with 2 photos, `updated_entry(old, MESH, 2, True, "")` has both photos and `unusable is True`
- `test_every_change_gets_a_new_version`: old `"v": 1` → result `"v" > 1`

- [ ] **Step 2: Run the tests to verify they fail**

Run: `python -m unittest tests.tools.test_add_shot -v`
Expected: FAIL with ImportError on `photo_position`.

- [ ] **Step 3: Implement the three functions and the command line**

Arguments: `mesh_path`, `image` (optional), `note*`, `--first`, `--replace N` (int), `--unusable`; `--back` removed; `--first` and `--replace` together is an argparse error; `--unusable` moves a given `image` into the note as today. Order in `main`: validate the mesh path, compute `photo_position` (turn `ValueError` into `parser.error`), apply `renames_for_first` with `Path.replace` only when `--first` and the mesh has photos, copy the image to `image_name(mesh, position)`, write the entry with the new count (`count + 1` unless replacing). Update the module docstring usage.

`add_door.ps1`: call `Add-DoorPhoto $BackImage @()` (append) instead of `@("--back")`; update its header comment.

- [ ] **Step 4: Run all checks**

Run: `python -m unittest discover -s tests -t .` then `python tools/check_data.py`
Expected: OK, and the data check unchanged (`109 shots and 191 images …`).

- [ ] **Step 5: Try the tool in a throwaway copy** (`tools`, `data`, `img` copied to the scratchpad)

Run in the copy, on `objects/characters/assets/doors/gate_a.cdf` (2 photos):
1. append a photo → 3 photos, `__3.jpg` exists;
2. `--first` → 4 photos, the new image is `gate_a.jpg`, the old photo 1 is now `__2.jpg`;
3. `--replace 9` → error, no file changed;
4. `powershell -File tools/add_door.ps1 gate_b <img> <img>` from PowerShell → 2 photos.
After each: `python tools/check_data.py` in the copy passes.

- [ ] **Step 6: Commit**

```bash
git add tools/add_shot.py tools/add_door.ps1 tests/tools/test_add_shot.py README.md
git commit -m "add_shot.py: add, put first or replace any photo"
```

---

### Task 3: The catalogue reads the photo list

**Files:**
- Modify: `js/catalogue.js`
- Test: `tests/js/catalogue.test.js`

**Interfaces:**
- Produces: `Catalogue#photosOf(mesh) -> string[]` (empty when none); `Catalogue#isPhotographed(mesh) -> boolean` is true only when `photosOf(mesh).length > 0`.

- [ ] **Step 1: Write the failing tests**

Change `SHOTS` to `{ "objects/b/bucket_a.cgf": { photos: ["img/b__bucket_a.jpg", "img/b__bucket_a__2.jpg"] }, "objects/a/table.cgf": { photos: [], note: "x" }, "objects/a/placeholder.cgf": { unusable: true, photos: [] } }` and add:
- `photosOf lists the photos in order`: `catalogue.photosOf(MESHES[0])` deep-equals the two names; `catalogue.photosOf(MESHES[1])` deep-equals `[]`
- `an entry with no photos is not photographed`: `search({ photographedOnly: true })` deep-equals `["objects/b/bucket_a.cgf"]` (the table has an entry but no photos)

The existing ordering, query, group and count tests stay as they are.

- [ ] **Step 2: Run to verify they fail**

Run: `npm test`
Expected: FAIL (`photosOf` is not a function; the table counts as photographed).

- [ ] **Step 3: Implement `photosOf` and base `isPhotographed` on it**

- [ ] **Step 4: Run to verify they pass**

Run: `npm test`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add js/catalogue.js tests/js/catalogue.test.js
git commit -m "Catalogue reads the photo list"
```

---

### Task 4: Cards and the gallery

**Files:**
- Modify: `js/view.js`, `js/main.js`, `css/style.css`

**Interfaces:**
- Consumes: `Catalogue#photosOf(mesh)` from Task 3.
- Produces (view.js):
  - `meshCard(mesh, photos: string[], version: number | undefined, onOpen)`: shows `photos[0]` or the "not photographed yet" placeholder; when `photos.length > 1`, a `span.photo-count` reading `"<n> photos"`.
  - `showDetail(mesh, shot, photos: string[])`: opens the dialog on photo 1. When there are 2 or more photos, `#detailPhotos` holds the large image and a `div.gallery-thumbs` of buttons (`aria-label` `"Photo i of N"`, `aria-current="true"` on the shown one); clicking one shows it large; `ArrowLeft`/`ArrowRight` on the dialog step through, clamped at the ends (set with `dialog.onkeydown` so opening another mesh replaces the handler). Large image alt text: `"<name>, photo i of N"`. With 0 photos: the placeholder; with 1: just the image.
- `main.js` passes `catalogue.photosOf(mesh)` and the shot's `v` to both.
- CSS: remove `.two-sides`; style `.gallery-thumbs` (small photos in a row under the large one, the current one outlined in `var(--gold)`) and `.photo-count` (a small label on the card, in the existing palette).

- [ ] **Step 1: Implement the card and gallery as above**

- [ ] **Step 2: Run the automated checks**

Run: `python -m unittest discover -s tests -t .`, `npm test`, `python tools/check_data.py`
Expected: all pass (the stamp test confirms no hand-written `?v=`).

- [ ] **Step 3: Check in the browser** (preview server `catalog`, http://localhost:8765)

1. `#g=Doors&shot=1&q=townhouse_j`: 4 cards, each with a "2 photos" label.
2. Open one: large photo 1, two small photos, the first outlined; click the second → it shows large and is outlined; `ArrowLeft` → back to photo 1; `ArrowLeft` again stays on photo 1.
3. Close, open another door → it starts on its photo 1.
4. `#q=bucket`: a one-photo mesh shows no small photos, the arrow keys do nothing, and its card has no label; an unphotographed mesh shows the placeholder in both places.
5. No console errors.

- [ ] **Step 4: Commit**

```bash
git add js/view.js js/main.js css/style.css
git commit -m "Cards show a photo count; the detail view is a gallery"
```

---

### Task 5: Ship

- [ ] **Step 1: Full verification on the branch:** all three commands pass, then build the deploy copy as `deploy.yml` does (`index.html .nojekyll css js data img` into a scratch `_site`, then `python tools/stamp_version.py _site test`), serve it and repeat Task 4 Step 3 items 1 and 2.
- [ ] **Step 2: Push `feat/multi-photo` and open the pull request** against `main` with what changed and how it was tested. Do not push to `main`.
