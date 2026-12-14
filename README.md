# Chap user-story explorer

A standalone viewer for the public YAML in
[dhis2-chap/user-stories](https://github.com/dhis2-chap/user-stories).
The app lives in [dhis2-chap/user-story-explorer](https://github.com/dhis2-chap/user-story-explorer)
and is published at [Chap sandbox / User stories](https://chap-sandbox.dhis2.org/user-stories/).
No changes to the source repository are needed to build, browse, or refresh the stories.

## Try it

```sh
pnpm install
pnpm dev
```

Open http://127.0.0.1:3042. The checked-in snapshot contains 50 stories and 10
readers from commit `30d3c46e6a8778761a9ad39f47bab8beaa724a9d`.

- Search goals, readers, outcomes, notes and Jira references.
- Filter by reader, domain, status, need and importance.
- Select multiple statuses, needs and importance levels. Choices within a field
  match any selected value; fields combine with each other.
- Explore the reader/domain matrix and drill into an intersection.
- Open the docs-review scope: all **primary + current** stories, including
  plausible needs. This is scope, not a documentation coverage assessment.
- Read complete outcomes, context, evidence and starting points.
- Present a filtered collection with previous/next buttons or Left/Right keys.
- Share the URL to retain filters and selected story; browser Back works.
- Follow immutable source links or edit the original YAML through GitHub.

The current/planned/proposed labels describe intent, not verified software
availability. Plausible needs are assumptions. Outcomes are success criteria,
not a checklist of completed work.

## Edit stories locally

```sh
git clone https://github.com/dhis2-chap/user-stories ../user-stories
pnpm editor                    # or: pnpm editor path/to/user-stories
```

Open http://127.0.0.1:3043. The explorer reads the YAML in your checkout on every
load, and each story gets an **Edit story** button; **New story** adds one. Saving
writes the story to its YAML file and rewrites only that story, in the same style
as upstream `editor.py`. Comments and every other story stay byte for byte as they
were. Commit and push the change with git as usual. Saves that the upstream rules
would refuse are refused, with the reason, before anything is written. See
[local editing](docs/local-editing.md).

## Refresh data

```sh
pnpm sync --check
pnpm sync
# Or pin a particular public revision:
pnpm sync --ref 30d3c46e6a8778761a9ad39f47bab8beaa724a9d
```

The sync resolves a ref once, fetches all five YAML files at that SHA, validates
the complete catalog, preserves the original YAML under `source-data/`, and
atomically replaces `src/data/catalog.json`. The viewer displays the source
revision. It is a build-time snapshot; a fresh website requires syncing and
rebuilding.
Unchanged commits produce no file or timestamp changes.

The [publishing workflow](.github/workflows/refresh-stories.yml) syncs, validates,
builds and deploys automatically on app pushes to `main`. It also checks upstream
`main` every 15 minutes and publishes changed stories without a snapshot PR.
GitHub can delay scheduled runs; Actions **Run workflow** forces a refresh.
See [refresh behavior](docs/refresh.md) for details and the optional immediate push trigger.

## Stack and repository choice

The core follows [Devotta's app-template](https://github.com/dev-otta/app-template):
Next.js 16.4.6, React 19.3.1, TypeScript, Tailwind 4 and Phosphor icons. The visual
design follows Chap learning material and Chap Blocks, with the Chap mark, Inter,
and published DHIS2 colour and spacing tokens. See [design references](docs/design.md).
This is a small standalone application, not a copy of the entire monorepo. Native controls
and dialogs cover the current interactions. It has no database or tRPC service.

The story repository remains minimal and canonical; this application owns its
dependencies, UI, data adapters and deployment. A separate repo has its own
maintenance cost, but avoids coupling content changes to a framework release.
Upstream `editor.py` remains the editor in the story repository; `pnpm editor`
writes the same YAML from this interface.

## Build and verify

```sh
pnpm test
pnpm typecheck
pnpm build
# Build for the Sandbox location:
NEXT_PUBLIC_BASE_PATH=/user-stories pnpm build
```

Static output is in `out/`. Query-string state needs no server-side router.
Branch and pull-request CI builds a Sandbox-ready artifact. The publishing
workflow deploys only from `main`, after sync, tests, type checking and build pass.
Each build archives its exact source snapshot and exposes `deployment.json` with
the app commit, source commit and Actions run URL.

See [hosting configuration](docs/hosting.md) for the Sandbox setup.

## Source attribution

`source-data/` and the generated catalog retain content from
`dhis2-chap/user-stories` at the recorded commit. The upstream repository has no
LICENSE file as of this investigation. No new application license is applied
to that content here.
