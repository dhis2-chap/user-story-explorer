# Chap user-story explorer

A standalone viewer and companion MCP for the public YAML in
[dhis2-chap/user-stories](https://github.com/dhis2-chap/user-stories).
This prototype lives separately from the source repository. No changes to that
repository are needed to build, browse, or search the stories.

## Try it

```sh
pnpm install
pnpm dev
```

Open http://127.0.0.1:3042. The checked-in snapshot contains 50 stories and 10
readers from commit `30d3c46e6a8778761a9ad39f47bab8beaa724a9d`.

- Search goals, readers, outcomes, notes and Jira references.
- Filter by reader, domain, status, need and importance.
- Explore the reader/domain matrix and drill into an intersection.
- Open the docs-review scope: all **primary + current** stories, including
  plausible needs. This is scope, not a documentation coverage assessment.
- Read complete outcomes, context, evidence and starting points.
- Present a filtered collection with previous/next navigation.
- Share the URL to retain filters and selected story; browser Back works.
- Follow immutable source links or edit the original YAML through GitHub.

The current/planned/proposed labels describe intent, not verified software
availability. Plausible needs are assumptions. Outcomes are success criteria,
not a checklist of completed work.

## MCP

```sh
pnpm mcp
```

The local stdio MCP provides `search_stories`, `get_story`, `list_readers` and
`create_user_story`. Reads refresh from GitHub. Creation previews validated YAML;
publishing requires explicit write configuration and a matching preview, then
opens a proposal branch and pull request. It never commits to main.

See [connection instructions and write configuration](docs/mcp.md). A hosted
HTTP MCP and in-browser GitHub authentication are not implemented.

## Refresh data

```sh
pnpm sync
# Or pin a particular public revision:
pnpm sync --ref 30d3c46e6a8778761a9ad39f47bab8beaa724a9d
```

The sync resolves a ref once, fetches all five YAML files at that SHA, validates
the complete catalog, preserves the original YAML under `source-data/`, and
atomically replaces `src/data/catalog.json`. The viewer displays the source
revision. It is a build-time snapshot; a fresh website requires syncing and
rebuilding. The MCP uses the same parser and schema, with its own live reads.

## Stack and repository choice

The core follows [Devotta's app-template](https://github.com/dev-otta/app-template):
Next.js 16.4.6, React 19.3.1, TypeScript, Tailwind 4 and Phosphor icons. The visual
design follows Chap learning material and Chap Blocks, with the Chap mark, Inter,
and published DHIS2 colour and spacing tokens. See [design references](docs/design.md).
This is a small standalone application, not a copy of the entire monorepo. Native controls
and dialogs cover the current interactions. It has no database or tRPC service.
The companion MCP uses the official TypeScript SDK v2.

Recommend a separate repository, provisionally `dhis2-chap/user-story-explorer`.
The story repository remains minimal and canonical; the application owns its
dependencies, UI, data adapters and deployment. A separate repo has its own
maintenance cost, but avoids coupling content changes to a framework release.
The existing HTML editor can remain where it is.

## Build and verify

```sh
pnpm test
pnpm typecheck
pnpm build
# Build for the proposed Sandbox location:
NEXT_PUBLIC_BASE_PATH=/user-stories pnpm build
```

Static output is in `out/`. Query-string state needs no server-side router.
The supplied CI workflow builds and uploads a Sandbox-ready artifact. It does
not publish or provision any infrastructure.

See [hosting investigation](docs/hosting.md) for the concrete Sandbox setup and
the separate requirements for a future authenticated remote MCP endpoint.

## Source attribution

`source-data/` and the generated catalog retain content from
`dhis2-chap/user-stories` at the recorded commit. The upstream repository has no
LICENSE file as of this investigation. No new application license is applied
to that content here.
