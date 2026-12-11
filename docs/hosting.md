# Hosting the user-story explorer

The application repository is
[dhis2-chap/user-story-explorer](https://github.com/dhis2-chap/user-story-explorer).
The site is served at https://chap-sandbox.dhis2.org/user-stories/ and linked from
the [Sandbox homepage](https://chap-sandbox.dhis2.org/).

## Build and publish

```sh
pnpm install --frozen-lockfile
pnpm sync
pnpm test
pnpm typecheck
NEXT_PUBLIC_BASE_PATH=/user-stories pnpm build
```

Next.js uses `output: "export"`, `trailingSlash: true`, and the build-time
`basePath`. The contents of `out/` go directly into `/mnt/data/www/user-stories/`.
There is no second nested `user-stories` directory. Query-string filters and
story selection resolve to the same exported index page. No application server,
DNS change, API route or runtime image optimizer is required.

[Publish story explorer](../.github/workflows/refresh-stories.yml) runs on app
pushes to `main`, manual dispatch, and scheduled upstream checks. It publishes
only after all checks pass. See [refresh.md](refresh.md) for source update behavior.
The deployment manifest at `/user-stories/deployment.json` records the exact app
and source SHAs and links to the Actions run. Build and source artifacts are
retained for 14 days; the public source commit also allows rebuilding later.

## Server and credential scope

The directory is owned by `deploy`, mode 755. Its dedicated ED25519 public key
has this restriction in `/home/deploy/.ssh/authorized_keys`:

```text
restrict,command="/usr/bin/rrsync /mnt/data/www/user-stories"
```

The private key is stored only in this repository's `CHAP_SANDBOX_SSH_KEY` Actions
secret. The workflow pins the Sandbox SSH host key, and the deployment job runs
no application dependencies. Rsync uses delayed updates/deletions and public
file modes, and can write only inside this application's directory. The key and
directory are documented in the private climate-sre host configuration.

For a host rebuild or key rotation, follow the
[Sandbox publishing guide](https://github.com/dhis2-chap/chap-sandbox/blob/main/README.md#publishing-something-new):
create the directory, authorize a dedicated restricted key, update the Actions
secret, and remove obsolete keys. Never commit a private key.

The Sandbox serves everything here publicly. The app imports only the public
story repository. Failed sync/validation/build jobs never reach the publishing
step, preserving the previous deployed build. Reload the browser after a
successful deployment to load the new story snapshot.
