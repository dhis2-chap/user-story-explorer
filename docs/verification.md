# Prototype verification

Verified locally on 11 December 2026 against public story commit
`30d3c46e6a8778761a9ad39f47bab8beaa724a9d`.

## Frontend

- TypeScript check passed.
- Next.js production static export passed at both the root path and the
  `/user-stories` base path. Sandbox output is about 1.1 MB uncompressed.
- Served the actual exported output from a local directory under
  `/user-stories/`; the query-based deep link and all eight referenced assets
  returned HTTP 200.
- Browser checked search with intersecting filters, docs-review preset (18
  primary/current stories), reader-map drill-down, source and Jira links,
  details, filtered previous/next navigation, presentation mode, Escape,
  empty results, and restoring reader/selected-story state after reload.
- Checked desktop, narrow-panel and phone layouts. At 390 px the document
  width equalled the viewport width. Mobile filter selection dismisses the
  expanded navigation and restores focus. No browser console errors were seen.
- Reviewed core reader/need/status contrast and accessible card descriptions.
  This is a focused accessibility check, not a full conformance audit.

## Data and MCP

- Unit and integration tests cover schema constraints, duplicate IDs/readers,
  coherent commit provenance, query/filter round trips, docs-review scope,
  MCP search, source fallback, preview validation, write opt-in, expired or
  mismatched previews, changed-source rejection, conflict stopping, and empty
  or flow-style YAML domains.
- A real stdio client negotiated the protocol and discovered the four tools.
- A live public-GitHub search for `bulletin` returned two stories. A live
  create-story request returned a validated YAML preview with writes disabled.
- GitHub write tests use mocked responses. No real branch, pull request,
  story edit or credential configuration was created.

## Boundaries

- No remote repository or Sandbox deployment has been provisioned.
- The MCP is local stdio; a shared authenticated HTTP service is documented
  as a future deployment, not implemented or verified.
- The viewer uses its explicit bundled snapshot and does not automatically
  follow every upstream edit. Run `pnpm sync` and rebuild to refresh it.
- The original `user-stories` checkout stayed clean at its existing commit.
