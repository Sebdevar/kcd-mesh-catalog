# Upload relay

A Cloudflare Worker between the upload page (`upload.html`) and GitHub. It holds the passcode and signs in to
GitHub as a GitHub App, so neither ever reaches a browser.

- `GET /pending`: the meshes with an upload waiting to merge, as stems (`manmade__barrels__barrel_a`).
- `POST /upload`: a form with `passcode`, `mesh`, `name` (optional) and `photo1` to `photo4` (JPEG).

For an upload, it checks:
- the passcode
- the daily limits: 25 uploads per IP address, 60 in total, and 10 wrong passcodes per address. The bypass
  passcode (`BYPASS_PASSCODE`) is accepted in place of the passcode and skips the upload limits; a mapper who
  reaches a limit is told to ask Thornholt on Discord for it
- that there are 1 to 4 photos, each a JPEG of at most 500 KB
- that the mesh is in `data/meshes.json`, has no entry in `data/shots.json`, and has no upload waiting

It then commits the photos and the new `shots.json` entry to the branch `upload/<stem>` and opens a pull request.
The upload guard workflow (`.github/workflows/upload-guard.yml`) approves it and turns on auto-merge, and it merges
once CI passes.

Files:
- `src/index.js`: the Worker. It routes the two requests and adds the cross-origin (CORS) headers.
- `src/relay.js`: the two requests.
- `src/checks.js`: what an upload must satisfy, and the `shots.json` it produces.
- `src/github.js`: the GitHub calls.
- `src/keys.js`: signing in as the App.
- `src/limits.js`: the daily limits.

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

## Changing the passcode
Run `npx wrangler secret put UPLOAD_PASSCODE` again and tell the mappers. It takes effect at once.

The bypass passcode works the same way: `npx wrangler secret put BYPASS_PASSCODE`. Give it only to people who need
more than the daily limits; changing it locks out everyone who had the old one.

## Taking photos down
Run `python tools/remove_photos.py <mesh path>` and merge the change. It deletes the photos and blocks the mesh, so
nobody can upload to it again until you delete its entry from `data/shots.json`.
