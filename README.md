# KCD2 map editor mesh catalogue

A static site listing every placeable mesh in the Kingdom Come: Deliverance II map editor, with photos taken in-game.

## Files

The site (no build step, plain ES modules):

- `index.html`: the page.
- `css/style.css`: its look.
- `js/main.js`: the entry point. Holds the page state and connects the controls to the modules below.
- `js/catalogue.js`: loads the data and answers questions about it (search, group and tag counts). No page code.
- `js/filters.js`: reads and writes the filters in the address bar, so a filtered view can be shared as a link.
- `js/view.js`: draws the group and tag buttons, cards and detail view from what it is given. Keeps no state.
- `js/dom.js`: small element-building helpers shared by both pages.
- `js/tags.js`: tag names and suggestions (cleaning a name, matching what was typed, "Did you mean"). Shared with the relay.
- `js/tag-store.js`: loads the tags from the relay, or from `data/tags.json` when the relay does not answer, and sends new ones.
- `js/tag-editor.js`: the tag box in the detail view, with its suggestion list.
- `upload.html` and `js/upload.js`: the upload page (see Uploads).
- `js/uploadable.js`: which meshes and looks (other materials) can take an upload, finding one, and the photo limits
  (shared with the relay).
- `js/naming.js`, `js/green.js`: photo names and the green background check, the same rules as the Python tools.
- `js/relay-config.js`: the upload relay's address.

The data:

- `data/meshes.json`: every mesh, generated from the game's archives: the meshes in `*Objects*.pak`, plus from `*Characters*.pak` the doors, the static clothing meshes (group "Clothing": the `.cgf` files under `objects/characters/humans/<men, women or children>/clothing/`, mostly `_dropmodel` items lying on the ground, and the folded clothes in `objects/characters/drop_models/`), and the static animal meshes with the horse gear (group "Animals": the `.cgf` files under `objects/characters/animals/`). A mesh that can take other materials in the editor also has `"material"` (the path of its own material, without `.mtl`) and `"materials"` (the names of the others, which sit in the same folder as it). A material fits when it is in that folder and has the same sub-materials in the same order; a low-detail slot (`$lod...`), named after its own material, need only be in the same place. A few near matches (a renamed or extra slot) that were tried in the editor are listed in `CONFIRMED_FITS` in `tools/build_catalog.py`, with the material each stands in for; add one there once it is confirmed. Materials from another folder are only looked for in the folder pairs of `PAIRED_FOLDERS` there, confirmed in the editor the same way, or listed for a single mesh in `CONFIRMED_ELSEWHERE` when they were only tried on that one; `"materialFolders"` then gives the folder of each such material, by name. The ones named after the mesh's own material come first; the detail view marks the rest as made for a similar mesh.
- `data/shots.json`: the photos, keyed by mesh path:
  ```json
  { "objects/manmade/common_furniture/barrels/barrel_a.cgf": { "photos": ["img/manmade__common_furniture__barrels__barrel_a.jpg"], "note": "" } }
  ```
  `"photos"` is an ordered list: photo 1 is the thumbnail, and photo N is named `...__N.jpg` (photo 1 has no suffix), e.g. `..._barrel_a__2.jpg`. Doors use photo 2 for the back.
  `"unusable": true` hides a mesh that turns out to be a white or green designer placeholder.
  `"blocked": true` (with no photos) marks a mesh whose photos were taken down with `tools/remove_photos.py`: it shows as not photographed, and uploads to it are refused. Delete the entry to allow uploads again.
  A mesh with one of its other materials (a variant) has its own entry, keyed `<mesh path>#<material name>`, with 1 or 2 photos named `...<mesh stem>@<material name>.jpg` and `...@<material name>__2.jpg`:
  ```json
  { "objects/manmade/structures/industrial/smitheries/unique/nebakov/smithery.cgf#smithery_nebakov_v2": { "photos": ["img/manmade__structures__industrial__smitheries__unique__nebakov__smithery@smithery_nebakov_v2.jpg"] } }
  ```
  The material must be one of the mesh's `"materials"`, and the entry cannot be unusable. In the detail view, a material with photos gets a thumbnail; clicking it shows that look in the photo area. A material with no entry gets an "Add photos of this look" link to the upload page (`upload.html?mesh=<mesh path>&material=<material name>`), unless the mesh is blocked or unusable (see Uploads).
- `data/tags.json`: a nightly copy of the tags, keyed by mesh path (see Tags):
  ```json
  { "objects/manmade/common_furniture/barrels/barrel_a.cgf": ["Barrel", "Prefab piece"] }
  ```
- `img/`: the photos. Every photo is taken against the editor's green background; `tools/check_data.py` refuses one that is not (see below).
- `data/generated.json` and `generated/`: pictures rendered from the game's files, from [huester-dev's fork](https://github.com/huester-dev/kcd-mesh-catalog), for the looks with no photos:
  ```json
  { "source": "https://...", "v": 1798243200, "looks": { "objects/manmade/common_furniture/barrels/barrel_a.cgf": ["", "barrel_dark"] } }
  ```
  `""` is the mesh's own look, the others are its other materials. The picture is named like photo 1, as `generated/<name>.webp`. The site labels it "Generated" and says it may look slightly different in-game. It does not count as a photo: the mesh is still listed as not photographed and still takes uploads. Any entry for the look in `data/shots.json` replaces it, disclaimer included.

The tools:

- `tools/build_catalog.py`: rebuilds `data/meshes.json` after a game update:
  ```
  python tools/build_catalog.py "E:/steamlibrary/steamapps/common/kingdomcomedeliverance2/Data"
  ```
- `tools/add_shot.py`: copies a photo into `img/` and records it in `data/shots.json`, or marks a mesh unusable:
  ```
  python tools/add_shot.py <mesh path> <image file> [note ...]
  python tools/add_shot.py <mesh path> <image file> --first             # adds it as photo 1, the thumbnail; the others move down
  python tools/add_shot.py <mesh path> <image file> --replace <N>      # replaces photo N
  python tools/add_shot.py <mesh path> --unusable [note ...]
  python tools/add_shot.py <mesh path> <image file> --material <name>  # a photo of the mesh with one of its other materials (at most 2)
  ```
  `--material` works with `--first` and `--replace` too.
- `tools/check_data.py`: checks that every photo in `data/shots.json` is for a known mesh, has the expected name and exists in `img/`, that `img/` holds no unused photos, that every photo has a green background, and that `generated/` matches `data/generated.json`.
- `tools/import_generated.py`: brings in the generated pictures from a checkout of the fork's `gh-pages` branch, or deletes the ones photos have replaced (the site already ignores those):
  ```
  python tools/import_generated.py <folder>
  python tools/import_generated.py --prune
  ```
- `tools/green.py`: the green background check. It samples the pixels 1 pixel in from each edge, 60 per side, and counts those that are green in hue, saturation and value (HSV): hue 0.25 to 0.45, saturation at least 0.35 (glare washes the green out), value at least 0.12. A photo passes when at least 80% of the samples are green.
- `tools/remove_photos.py`: takes a mesh's photos down and blocks it:
  ```
  python tools/remove_photos.py <mesh path>
  ```
- `tools/stamp_version.py`: adds the cache keys when the site is published (see Publishing).
- `tools/catalogue_files.py`: what the Python tools share: where the data files live, how photos are named, and reading and writing the JSON.
- `tools/add_door.ps1`: files a door's front and back screenshots as photos 1 and 2 in one go, replacing them on a door that already has them (converts them, then calls `add_shot.py`).
- `tools/to_jpg.ps1`, `tools/crop.ps1`: convert a screenshot to JPEG, or crop part of one.
- `tools/upload_guard.py`, `tools/rebuild_uploads.py`: run by the upload workflows (see Uploads).
- `tools/tags.py`: the owner's tag edits (see Tags).
- `tools/tags_guard.py`: run by the upload guard workflow on the nightly tags copy (see Tags).
- `tools/meshindex/`: a local index of every mesh and material in the game archives, for finding materials and the other materials a mesh can take. Not used by the site.
  ```
  python tools/meshindex/kcdindex.py build                 # after a game update; about 25 s
  python tools/meshindex/kcdindex.py search <word> [...]   # materials by name, slot or texture; -word excludes, slot:/tex:/path: narrow
  python tools/meshindex/kcdindex.py material <mtl path>   # its slots, textures and the meshes that use it
  python tools/meshindex/kcdindex.py find <mesh path>      # its slots, and materials ranked by how well they fit
  python tools/meshindex/kcdindex.py diff <mtl> <mtl>      # two materials slot by slot
  python tools/meshindex/vcol.py <mesh path>               # average vertex colour per slot (alpha drives a blend layer)
  ```
  The index itself (`index.db`, about 17 MB) can always be rebuilt, so it stays out of the repo, in `~/.kcd-mesh-index/` (or `KCD_INDEX_DB`). `searched.json` beside the script holds past search verdicts by mesh path; `find` prints them.

## Tests

```
python -m unittest discover -s tests -t .
npm test
python tools/check_data.py
```

The tools need Pillow (`python -m pip install -r requirements.txt`). The site tests need Node.js 22 or newer and no packages. GitHub Actions runs all three on every pull request (`.github/workflows/ci.yml`).

## Uploads

Mappers with the passcode add photos from `upload.html`, for meshes that have no photos and no upload waiting, and
for a mesh with one of its other materials (a variant, see `data/shots.json` above) that has none. After choosing a
mesh, the page asks for the look: the mesh's own, or one of the other materials in its `"materials"` with no entry and
no upload waiting. A mesh's own look takes 1 to 4 photos, another material 1 or 2. A blocked or unusable mesh takes
neither.
1. The page shrinks each photo to at most 1000 pixels on its longest side and saves it as a JPEG. It also checks the
   green background, and refuses a photo that fails.
2. It sends the photos to the relay (`relay/`, a Cloudflare Worker). The relay checks the upload again, commits the
   photos and the `shots.json` entry to the branch `upload/<stem>` (`upload/<stem>@<material>` for another material,
   e.g. `upload/manmade__barrels__barrel_a@barrel_dark`) as a GitHub App, and opens a pull request. The relay lists
   these branch names, without `upload/`, as the uploads waiting (`GET /pending`), so the page leaves those out.
3. `.github/workflows/upload-guard.yml` runs `main`'s `tools/upload_guard.py` on the pull request, without running
   any of its code. If the pull request only adds one new entry and its photos, the guard approves it and turns on
   auto-merge. Otherwise it leaves a comment, and the pull request waits for a person. The entry must hold only
   `photos` and `v`, its photos must be named as `tools/add_shot.py` names them, the branch must be the one named
   after photo 1, and only `data/shots.json` and those photos may change. Its key is either a mesh in `main`'s
   `data/meshes.json` (1 to 4 photos), or `<mesh path>#<material>` for a material in that mesh's `"materials"` there,
   for a mesh that is not blocked or unusable on `main` (1 or 2 photos).
   The guard compares the pull request with the commit it was built on (its only parent, which must be on `main`),
   not with `main` as it is now: an upload sent while another merged would otherwise seem to remove that other
   entry. Its new entry must still be missing on `main`.
4. CI runs as for any pull request, green check included. The pull request merges once CI passes, and the site
   redeploys.
5. `.github/workflows/upload-rebuild.yml` runs after every merge. If an upload for a neighbouring mesh now conflicts,
   it rebuilds that upload on top of `main`. An upload whose entry (the mesh, or the mesh with that material) got one
   on `main` meanwhile is closed instead.

Setting the relay up, changing the passcode and taking photos down are described in `relay/README.md`.

## Tags

Anyone can tag a mesh from its detail view, with no passcode. The box suggests the tags already in use, and asks
"Did you mean" when a new name is close to an existing one, including a plural or singular form of it ("Arm" for
"Arms"); the visitor can use the existing tag or keep their own spelling. A name the catalogue already has, in any
case, is used as it is. Tag names are 1 to 30 letters, digits, spaces, hyphens or apostrophes. The tag
buttons under the groups filter the meshes (`#t=` in the address bar), cards show up to three tags, and search words
also match tag names. Nobody can remove a tag from the page.

The "Variants" tag is protected: the site gives it to every mesh with other materials (`"materials"` in
`data/meshes.json`), so it follows `tools/build_catalog.py`, and nobody adds it by hand. The relay refuses it from
visitors and from the owner's rename and merge, in any case or as "Variant"; the tag box never suggests it; and
`tools/check_data.py` (so also the nightly tags guard) refuses it in `data/tags.json`. The list of protected tags is
`PROTECTED_TAGS` in `js/tags.js` and `tools/catalogue_files.py`.

Meshes tagged "Unusable" (in any case) are hidden from the grid, the search and the group counts until the
"Unusable" tag button is selected. Since anyone can tag, the owner removes a wrong "Unusable" tag with `tools/tags.py`.

The tags live in the relay (`relay/`, in a Cloudflare D1 database). It takes at most 200 tags and 20 new tag names a
day per IP address, and 1,000 tags and 100 new tag names a day in all.

Every night the relay copies the tags into `data/tags.json` with a pull request on the branch `tags/snapshot`. The
upload guard workflow runs `main`'s `tools/tags_guard.py` on it, approves it if it only changes `data/tags.json` and
the tags pass the data check, and it merges once CI passes. The guard refuses a copy that is empty, or that has fewer
than half of the mesh-tag pairs in `main`'s copy when that has at least 20; the owner merges such a copy by hand if it
is intended. The page uses this copy when the relay does not answer
within 4 seconds. `tools/check_data.py` checks it, and `tools/build_catalog.py` drops the tags of meshes that are no
longer in the catalogue.

The owner removes, deletes, merges and renames tags with `tools/tags.py`:
```
python tools/tags.py list
python tools/tags.py remove <mesh path> <tag>
python tools/tags.py delete <tag>
python tools/tags.py merge <from tag> <into tag>
python tools/tags.py rename <tag> <new name>
python tools/tags.py restore
```
`restore` puts back the tags in `data/tags.json`, after showing what would be lost and asking for "yes". The tool
needs the relay's admin passcode (`ADMIN_PASSCODE`, see `relay/README.md`). Set it for the PowerShell window first:
```
$env:TAGS_ADMIN_PASSCODE = "..."
```

## What is left out

Level-of-detail copies (`_lod1` and so on), shadow proxies, occluders, collision and dummy meshes, and the
editor-only folders (`special`, `intermediates`, `helpers`, `ui`, `particles`, `panorama` and a few test folders).
Worn clothing (`.skin`, `.chr` and `.cdf` files) is skinned to a character's skeleton and cannot be placed as a mesh,
so only the clothing `.cgf` files are in. The same goes for animals: only their `.cgf` files are in. The human bodies and
the other props in `objects/characters/` are not in yet.

## Publishing

Every push to `main` runs `.github/workflows/deploy.yml`, which publishes the site to GitHub Pages
(Settings → Pages → Source: "GitHub Actions"). It copies only the site's files (`index.html`, `css/`,
`js/`, `data/`, `img/`, `generated/`), then `tools/stamp_version.py` adds the commit id as a `?v=` key to the stylesheet,
the script and every `import`. GitHub Pages lets browsers keep a file for 10 minutes; the new key makes
returning visitors download the new files at once, and never mix old and new ones. The files in the
repository carry no keys, so there is nothing to change by hand.

## Preview locally

```
python -m http.server 8765
```
then open http://localhost:8765.
