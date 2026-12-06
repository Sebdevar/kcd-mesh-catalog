# Several photos per mesh

## Why

A mesh can have only two photos today: a front (`img`) and an optional back (`back`). The coming upload
page will let mappers add several photos of the same mesh, so the catalogue needs any number of photos
first. The first photo is the one shown on the mesh's card.

## Goals

- Any number of photos per mesh, in a chosen order; photo 1 is the card's thumbnail.
- The detail view shows them as a gallery: one large photo, small ones below to switch.
- The existing 191 photos carry over, nothing lost; the 82 door backs become photo 2.
- The tools and checks work with the new shape.

## Non-goals

- The upload page itself (next project). Its "no photo yet" rule will be revisited then.
- Captions per photo. Removing a single photo (done by hand if ever needed).

## Approaches

- **A list of photos per entry, names tied to position (chosen).** `"photos": [...]`; photo 1 is
  `img/<stem>.jpg`, photo N is `img/<stem>__N.jpg`. The data check can prove every name and that no file
  is unused. Reordering means renaming files, which the tool does.
- Keep `img` and `back` and add an `extra` list: no migration, but three places to look for photos and a
  special case forever. Dropped.
- No list at all, photos found from the files on disk: the static site cannot list a folder, so it would
  need a generated index anyway. Dropped.

## Design

**Data** (`data/shots.json`), per mesh path:

```json
{ "photos": ["img/characters__assets__doors__gate_a.jpg", "img/characters__assets__doors__gate_a__2.jpg"],
  "note": "optional", "v": 1796564437 }
```

`unusable: true` entries keep their photos (as now); `photos` may be empty only for those.

**Names:** `image_name(mesh_path, position)` in `tools/catalogue_files.py` gives `img/<stem>.jpg` for
position 1 and `img/<stem>__<position>.jpg` after. `check_data.py` checks each entry's photos are exactly
positions 1..N in order, every listed file exists, and no file in `img/` is unused.

**Migration:** a one-off script (run once, not kept) turns `img` + `back` into `photos` and renames the 82
`__back.jpg` files to `__2.jpg`. Success: the data check passes with the same 191 images.

**Tools:**
- `add_shot.py <mesh> <image> [note]` adds the photo at the end.
- `--first` puts it first (it becomes the thumbnail); the others move down one, files renamed to match.
- `--replace N` replaces photo N (e.g. the chair_fancy retake).
- `--unusable` as now. `--back` goes away.
- `add_door.ps1` adds the front, then the back, so they become photos 1 and 2 as now.

**Site:**
- Card: photo 1, plus a small "N photos" badge when there are more.
- Detail view: the large photo with, when there are several, a row of small photos below; clicking one
  shows it large, and the left and right arrow keys step through them. The selected small photo is
  highlighted. Alt text: "<name>, photo i of N".
- Catalogue code: "photographed" means the entry has at least one photo.

**Tests:** update the add_shot, check_data and catalogue tests for the new shape; add tests for
`--first`, `--replace`, the naming and the order check.

## Left to the builder

The gallery's exact sizes and styling, in the site's existing look; the badge's wording and position.
