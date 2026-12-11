# Keeping the story explorer current

`dhis2-chap/user-stories` remains the source of truth. Authors edit its YAML;
this application's snapshot is generated.
Do not edit `src/data/catalog.json` as a substitute for changing a story upstream.
The page uses the snapshot bundled into its last build, not live GitHub reads.

## Check and refresh locally

```sh
pnpm sync --check
pnpm sync
pnpm test
pnpm typecheck
NEXT_PUBLIC_BASE_PATH=/user-stories pnpm build
```

`--check` is read-only: it validates the local catalog and resolves upstream
`main`, without fetching YAML or writing files. It prints a JSON object containing
`status`, `repository`, `ref`, `currentCommit` and `latestCommit`.

| Exit code | Meaning                                                                 |
| --------- | ----------------------------------------------------------------------- |
| 0         | Snapshot matches the requested source revision.                         |
| 2         | An update is available (also used when no local catalog exists).        |
| 1         | Fetch, local validation, argument or other error; freshness is unknown. |

Use `pnpm sync --check --ref <branch-or-SHA>` to check another revision, or
`pnpm sync --ref <full-SHA>` to reproduce it. Normal sync exits 0 on success and
prints `current` or `synced`; errors exit 1. An unchanged source commit is a true
no-op, including `fetchedAt`, so repeated runs do not generate timestamp diffs.

A changed revision is resolved to one full Git SHA before fetching these files:

- `readers.yaml`
- `modeling.yaml`
- `modeling-app.yaml`
- `climate-data.yaml`
- `cross-domain.yaml`

All five requests use that SHA, even if `main` moves during the operation.
Validation rejects invalid/ambiguous YAML, unexpected fields, duplicate reader
or story IDs, missing readers, invalid status/need/importance, and missing
required evidence or outcomes. Source URLs retain exact commit and line numbers.

Only after all files validate does sync stage `source-data/<SHA>/`, publish that
immutable directory, then atomically replace `src/data/catalog.json` with a
rename. Failed fetches or validation leave the prior catalog untouched. A failure
between source publication and catalog replacement may leave an unused source
archive, but the previous catalog remains usable. Revisiting an archived SHA
checks its YAML bytes and preserves its original metadata instead of rewriting it.

## Refresh immediately when stories change

The source-side `.github/workflows/refresh-explorer.yml` requests an explorer
refresh after a push to `user-stories/main` changes any of the five YAML files.
It can also be run manually from `main`. The
[reviewable source-workflow copy](upstream-refresh-explorer.yml) is kept here for
setup; the installed workflow in `user-stories` is authoritative. Keep the copy
aligned when changing the source workflow. This is the only application-related
file added to the story repository; no app dependencies are installed there.

Set up both sides once:

1. Publish this application's workflows on the explorer repository's default
   branch. Set its repository variable `ENABLE_STORY_REFRESH=true` and allow
   GitHub Actions to create pull requests.
2. In `user-stories`, set repository variable `STORY_EXPLORER_REPOSITORY` to the
   chosen `owner/repository` (for example `dhis2-chap/user-story-explorer`).
3. Create a fine-grained token limited to **that explorer repository**, with
   repository **Actions: write** and the automatically required metadata access.
   Store it as the `user-stories` Actions secret
   `STORY_EXPLORER_DISPATCH_TOKEN`. It does not need Contents write or permission
   to edit stories. Set an expiration and arrange renewal according to the
   team's credential policy. A GitHub App installation token with equivalent
   access is an alternative if the team already manages one.
4. Merge the small source-side workflow. Run **Request story explorer refresh**
   from `main` once to verify the configuration without making a dummy story
   edit. Confirm the explorer's **Refresh story snapshot** run succeeds.

The source repository's ordinary `GITHUB_TOKEN` cannot dispatch a workflow in
another repository because its access is repository-scoped. The target workflow
dispatch endpoint supports a token with Actions write; see
[GitHub token scope](https://docs.github.com/en/actions/concepts/security/github_token#about-the-github_token)
and [workflow dispatch permissions](https://docs.github.com/en/rest/actions/workflows#create-a-workflow-dispatch-event).

Missing variables/secrets produce a notice and skip dispatch. Invalid repository
syntax fails clearly. The source workflow runs no checkout or repository code,
and sends no story content or user-selected revision. It dispatches the target's
default-branch workflow; the explorer then resolves current upstream `main` to a
single SHA and uses the same validation and PR process described below. Rapid
successive pushes can be combined into the latest coherent snapshot.

This trigger means **push → fetch/validate/build → snapshot PR**. It does not
merge that PR or deploy the page; those remain the review and publishing steps
below. No token has been created, configuration enabled, workflow published, or
cross-repository dispatch performed by this local implementation.

## Daily fallback and manual proposal workflow

`.github/workflows/refresh-stories.yml` implements a daily check at **05:37 UTC**
and an Actions **Run workflow** trigger. It is opt-in: set the explorer repository
variable `ENABLE_STORY_REFRESH=true` after publishing this application repository
and agreeing on its review/deployment process. It runs only on the default branch.
No schedule is active in this local prototype, and this change does not create a
remote repository, enable Actions, or configure Sandbox hosting.

The workflow:

1. Fetches and validates current upstream `main` in a job with read-only access.
2. Does nothing if the bundled SHA is current, or that SHA is already represented
   by the open `automation/story-snapshot` PR. This avoids daily timestamp churn
   on an unmerged proposal.
3. Runs tests, TypeScript checks and a `/user-stories` production export.
4. Passes only the validated catalog and source archive to a separate job.
5. Creates or updates one snapshot PR using the repository's `GITHUB_TOKEN`.
   That write-capable job runs no application dependencies; it commits only the
   two data paths. It does not merge, deploy, or write to `user-stories`.

The repository/organization must allow GitHub Actions to create pull requests;
see the [create-pull-request action's permissions documentation](https://github.com/peter-evans/create-pull-request#workflow-permissions).
No personal access token is needed for the daily/manual explorer workflow itself;
the optional source push trigger uses the scoped dispatch credential above. The existing normal CI
workflow retains `contents: read`, including on pull requests from forks.

## Review, merge and deploy

Review the refresh PR's story changes and source SHA. GitHub currently puts CI
runs caused by `GITHUB_TOKEN` PR creation/updates into an approval-required state;
a maintainer selects **Approve workflows to run**. Required branch-protection
checks still need to pass on the PR. The refresh job's checks are evidence for
its tested input, not a replacement for protected-branch requirements. Do not
bypass those requirements. A future GitHub App token could start CI automatically
if the team wants that additional configuration.
[GitHub documents the token-trigger behavior here](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow#triggering-a-workflow-from-a-workflow).

After merging, the existing check workflow builds and uploads the Sandbox-ready
artifact from the committed snapshot. Once a deployment workflow is configured,
that successful default-branch build should deploy `out/` to the dedicated
Sandbox directory. Until then, redeploy manually using the procedure in
[hosting.md](hosting.md). Refreshing data or merging a PR alone does not change a
running static page. Reload the page after deployment and confirm its source SHA
matches the merged snapshot.

This PR-based process keeps builds reproducible and source changes reviewable.
Do not also fetch mutable `main` during ordinary CI builds: doing so could deploy
stories that were never part of the reviewed app commit. An immediate pre-meeting
refresh can use **Run workflow** or the local commands above. Invalid upstream
content should fail the refresh and leave the last successful page available.
