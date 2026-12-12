# Upload relay

A Cloudflare Worker between the upload page (`upload.html`) and GitHub. It holds the passcode and signs in to
GitHub as a GitHub App, so neither ever reaches a browser. It also keeps the tags, in a Cloudflare D1 database.

- `GET /pending`: `{"stems", "variants"}`: the meshes with an upload waiting to merge, as stems
  (`manmade__barrels__barrel_a`), and the meshes with another material, as `<stem>@<material>`
  (`manmade__barrels__barrel_a@barrel_dark`). `"variants": true` tells the upload page that this relay takes photos
  of other materials; without it the page offers none, so deploy the relay for them to appear.
- `POST /upload`: a form with `passcode`, `mesh`, `material` (optional: one of the mesh's other materials), `name`
  (optional) and `photo1` to `photo4` (JPEG; `photo1` and `photo2` with a material).
- `GET /tags`: every tag with its mesh count, and each mesh's tags. Kept for 30 seconds.
- `POST /tags`: JSON `{"mesh", "tag"}`, adds a tag to a mesh. No passcode. A tag the mesh already has changes
  nothing. Limits per day: 200 tags and 20 new tag names per IP address, 1,000 tags and 100 new tag names in all.
- `POST /admin/tags`: JSON `{"passcode", "action", ...}`, the owner's `list`, `remove`, `delete`, `merge`, `rename`
  and `replace`, behind the admin passcode. `tools/tags.py` sends these.

Both tag `POST` requests must be sent with `Content-Type: application/json` (anything else gets 415). A request from
a web page whose origin is not in `ALLOWED_ORIGINS` gets 403; a request with no `Origin` header (`tools/tags.py`,
`curl`) is accepted.

For an upload, it checks:
- the passcode
- the daily limits: 25 uploads per IP address, 60 in total, and 10 wrong passcodes per IP address. The bypass
  passcode (`BYPASS_PASSCODE`) is accepted in place of the passcode and skips the upload limits; a mapper who
  reaches a limit is told to ask Thornholt on Discord for it
- that there are 1 to 4 photos (1 or 2 with a material), each a JPEG of at most 500 KB
- that the mesh is in `data/meshes.json`
- without a material: that the mesh has no entry in `data/shots.json` and no upload waiting
- with a material: that the material is one of the mesh's `"materials"` in `data/meshes.json`, that the mesh is not
  blocked or unusable, and that the variant (`<mesh path>#<material>`) has no entry and no upload waiting

It then commits the photos and the new `shots.json` entry to the branch `upload/<stem>` (`upload/<stem>@<material>`
with a material) and opens a pull request.
The upload guard workflow (`.github/workflows/upload-guard.yml`) approves it and turns on auto-merge, and it merges
once CI passes.

Every night (the cron in `wrangler.toml`) it copies the tags into `data/tags.json` on the branch `tags/snapshot` with
a pull request, which the same workflow checks and merges. When nothing changed, it opens no pull request.

Files:
- `src/index.js`: the Worker. It routes the requests above (and runs the nightly copy) and adds the cross-origin (CORS)
  headers.
- `src/relay.js`: `GET /pending` and `POST /upload`.
- `src/http.js`: what every request shares: refusals, passcode comparison, the caller's address and the day.
- `src/checks.js`: what an upload must satisfy, and the `shots.json` it produces.
- `src/github.js`: the GitHub calls.
- `src/keys.js`: signing in as the App.
- `src/limits.js`: the daily upload and passcode limits.
- `src/tag-requests.js`: `GET /tags`, `POST /tags` and `POST /admin/tags`.
- `src/tags-db.js`: the tags in D1.
- `src/tag-limits.js`: the daily tag limits, counted in D1.
- `src/snapshot.js`: the nightly copy into `data/tags.json`.
- `schema.sql`: the D1 tables.

The tests are in `tests/relay/` and run with `npm test`.

## Setting it up (once)

### 1. The GitHub App
On GitHub, go to Settings → Developer settings → GitHub Apps → New GitHub App.
- Name: anything, for example "KCD mesh uploads". Homepage: the catalogue's address. Turn off Webhook.
- Repository permissions: **Contents: Read and write**, **Pull requests: Read and write**. Nothing else. In particular, never
  give it "Workflows": the upload guard is safe only because the App cannot change workflow files.
- Where can it be installed: Only on this account.

Then:
1. Create it.
2. Note the **App ID**.
3. Generate a **private key**. This downloads a `.pem` file.
4. Install the App on `kcd-mesh-catalog` only.
5. Note the **installation ID**, the number at the end of the installation page's address.

### 2. The repository
In the repository's Settings:
- **General → Pull Requests:** tick "Allow auto-merge". Leave "Automatically delete head branches" on.
- **Actions → General → Workflow permissions:** tick "Allow GitHub Actions to create and approve pull requests".
- **Secrets and variables → Actions:**
  - Secrets: `UPLOAD_APP_ID` (the App ID) and `UPLOAD_APP_PRIVATE_KEY` (the whole `.pem` file).
  - Variable: `UPLOAD_BOT_LOGIN`, the App's bot name. That is its slug plus `[bot]`, for example `kcd-mesh-uploads[bot]`.
- **Rules → Rulesets → Main Branch → Require status checks to pass:** untick "Require branches to be up to date
  before merging". Otherwise each merge holds up every other waiting upload.

### 3. The Worker
You need a Cloudflare account (the free plan is enough) and Node.js. From this folder:

```
npx wrangler login
npx wrangler kv namespace create LIMITS     # paste the id it prints into wrangler.toml
npx wrangler secret put APP_ID              # the App ID
npx wrangler secret put INSTALLATION_ID     # the installation ID
npx wrangler secret put APP_PRIVATE_KEY     # paste the whole .pem file
npx wrangler secret put UPLOAD_PASSCODE     # the passcode for the mappers
npx wrangler secret put BYPASS_PASSCODE     # optional: the passcode that skips the daily limits
npx wrangler deploy
```

`deploy` prints the Worker's address, for example `https://kcd-mesh-upload.<account>.workers.dev`. Put it in
`js/relay-config.js` as `RELAY_URL`, and merge that change. The upload page opens once the site redeploys.

### 4. The tags
The tags need the D1 database `kcd-mesh-tags`. It already exists (its `database_id` is in `wrangler.toml`), so from
this folder:

```
npx.cmd wrangler d1 execute kcd-mesh-tags --remote --file schema.sql   # creates the tables
npx.cmd wrangler secret put ADMIN_PASSCODE                              # the owner's passcode for tools/tags.py
npx.cmd wrangler deploy
```

Make `ADMIN_PASSCODE` long and random (for example 32 characters from a password manager), and never give it to the
mappers. The only limit on guessing it is 10 wrong passcodes per IP address a day (shared with the upload passcode),
so a short or guessable passcode is not safe. There is no limit across all addresses, so nobody can lock the owner
out.

To create the database from scratch (a new Cloudflare account, for example), run this first and paste the
`database_id` it prints into `wrangler.toml`, then run the three commands above:

```
npx.cmd wrangler d1 create kcd-mesh-tags
```

## Changing the admin passcode
Run `npx.cmd wrangler secret put ADMIN_PASSCODE` again, and set the new one in `TAGS_ADMIN_PASSCODE` where you run
`tools/tags.py`. It takes effect at once.

## Changing the passcode
Run `npx wrangler secret put UPLOAD_PASSCODE` again and tell the mappers. It takes effect at once.

The bypass passcode works the same way: `npx wrangler secret put BYPASS_PASSCODE`. Give it only to people who need
more than the daily limits; changing it locks out everyone who had the old one.

## Taking photos down
Run `python tools/remove_photos.py <mesh path>` and merge the change. It deletes the photos and blocks the mesh, so
nobody can upload to it again until you delete its entry from `data/shots.json`.
