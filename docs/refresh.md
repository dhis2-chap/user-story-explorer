# Keeping the story explorer current

[dhis2-chap/user-stories](https://github.com/dhis2-chap/user-stories) is the source
of truth. Authors merge story YAML into its `main` branch. The explorer imports
that branch, validates the catalog, and publishes a static build at
https://chap-sandbox.dhis2.org/user-stories/.

## Automatic publishing

[Publish story explorer](../.github/workflows/refresh-stories.yml) runs:

- On each push to the explorer repository's `main` branch.
- Every 15 minutes, at minutes 7, 22, 37 and 52 of each hour (UTC).
- From Actions **Run workflow** on `main`, including the optional upstream dispatch.

A scheduled run compares both the app commit and current upstream `main` commit
with the site's `deployment.json`. If both match, it skips the build and deploy.
Otherwise it resolves upstream `main` once to a full SHA, fetches every YAML file
at that revision, validates the data, runs tests and TypeScript checks, and builds
with `NEXT_PUBLIC_BASE_PATH=/user-stories`. A separate job downloads only the
successful build artifact and publishes it with a directory-restricted SSH key.
The workflow then reads the public manifest and checks both revisions.

Story updates do not require a second pull request in this repository. The
checked-in catalog remains useful for offline development; publishing refreshes
the build's catalog from the already-merged upstream source. The exact generated
catalog and original YAML are saved as the `published-story-snapshot` Actions
artifact for 14 days, alongside the static build. To reproduce a deployment,
check out its `appCommit`, sync its `sourceCommit`, and build with the same base
path. The page itself displays the source revision.

Runs are serialized. A build for an app commit superseded by a newer `main` push
is skipped before deployment. Invalid YAML, failed downloads or failed checks
stop publishing and leave the previous site available. No source-repository
write token is required for polling. Pull-request and non-main branch CI cannot
deploy.

**The 15-minute schedule is not a delivery-time guarantee.** GitHub Actions may
delay or drop scheduled runs and may disable schedules in public repositories
after 60 days without repository activity. Check the Actions schedule remains
enabled if the application repository is inactive. Use **Run workflow** for an
on-demand refresh. An already-open browser tab must be reloaded after deployment.

## Optional immediate source push trigger

The current publishing setup polls; no workflow was installed in the source
repository because the setup account has read-only access there.
[upstream-refresh-explorer.yml](upstream-refresh-explorer.yml) is a ready-to-install
source-side workflow for a maintainer who wants an immediate refresh request:

1. Add that file as `.github/workflows/refresh-explorer.yml` in `user-stories`.
2. Set its repository variable `STORY_EXPLORER_REPOSITORY` to
   `dhis2-chap/user-story-explorer`.
3. Set its secret `STORY_EXPLORER_DISPATCH_TOKEN` to a fine-grained token limited
   to the explorer repository with **Actions: write** and metadata access, or an
   equivalent GitHub App token. Do not reuse a broad personal account credential.
4. Merge the workflow and run **Request story explorer refresh** from source
   `main` to verify the complete dispatch and publishing path.

The source's ordinary `GITHUB_TOKEN` cannot dispatch into another repository.
The template runs no source code and sends no selected ref: the explorer always
resolves source `main` itself. Missing configuration produces a notice and skips
dispatch. Polling remains available even if a dispatch is missed.

## Check and refresh locally

```sh
pnpm sync --check
pnpm sync
pnpm test
pnpm typecheck
NEXT_PUBLIC_BASE_PATH=/user-stories pnpm build
```

`--check` is read-only: it validates the local catalog and resolves upstream
`main`, without fetching YAML or writing files. Its JSON output includes
`status`, `repository`, `ref`, `currentCommit` and `latestCommit`.

| Exit code | Meaning                                                           |
| --------- | ----------------------------------------------------------------- |
| 0         | Snapshot matches the requested revision.                          |
| 2         | An update is available, or no local catalog exists.               |
| 1         | Fetch, validation, argument or other error; freshness is unknown. |

Use `pnpm sync --check --ref <branch-or-SHA>` to check another revision, or
`pnpm sync --ref <full-SHA>` to reproduce it. Normal sync exits 0 on success.
An unchanged source commit causes no writes, including no timestamp churn.

The supported files are `readers.yaml`, `modeling.yaml`, `modeling-app.yaml`,
`climate-data.yaml` and `cross-domain.yaml`. Add new stories to the appropriate
domain file and new readers to `readers.yaml`, following the source repository's
schema. Every request uses the same resolved SHA. A new domain/file requires an
adapter change; arbitrary branches and unmerged proposals are not published.

Validation rejects invalid/ambiguous YAML, unexpected fields, duplicate IDs,
missing readers, invalid status/need/importance, and missing required evidence
or outcomes. Source links retain exact commit and line numbers. After validation,
sync stages `source-data/<SHA>/` and atomically replaces `src/data/catalog.json`.
Failed fetches or validation preserve the old catalog. Revisiting an archived SHA
checks its YAML bytes and preserves its original metadata.
