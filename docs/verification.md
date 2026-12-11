# Prototype verification

Verified locally on 11 December 2026 against public story commit
`30d3c46e6a8778761a9ad39f47bab8beaa724a9d`.

## Frontend

- TypeScript and the Next.js production static export under `/user-stories` pass.
- The local preview serves the exported files under the proposed Sandbox path.
- Browser checks cover search, intersecting multiselect filters, repeated-key
  shared URLs and restoration after reload, reader map, source links, details,
  and presentation navigation with Left/Right and Escape.
- Compared Chap learning-material and Blocks pages and committed stylesheets.
  The explorer uses the Chap mark, Inter typography and DHIS2 design tokens.
- Checked desktop, narrow-panel and 390 px phone layouts. Dropdown menus remain
  within the viewport; mobile navigation closes after a selection and restores
  focus. Keyboard checks cover checkbox selection, Arrow keys and Escape.
- Focused accessibility checks cover labels, table semantics, focus visibility,
  keyboard navigation and the skip link. This is not a full conformance audit.

## Data and refresh

- Unit tests cover schema constraints, duplicate IDs/readers, coherent source
  provenance, filter intersections, legacy/shared URLs and docs-review scope.
- Sync tests cover read-only freshness checks, unchanged-revision no-ops,
  fetching all YAML at one SHA, atomic publication, failed validation preserving
  the prior snapshot, and revisiting an archived revision.
- A live upstream check confirmed the bundled SHA matches `user-stories/main`.
- Both refresh workflows pass actionlint. A mocked dispatch verifies target
  repository and default-branch handling; no real cross-repository dispatch ran.

## Boundaries

- No remote application repository or Sandbox deployment has been provisioned.
- The push trigger and daily fallback are prepared locally. They require the
  repository variable, scoped dispatch token and refresh enable flag documented
  in [refresh.md](refresh.md).
- A refresh creates a validated snapshot proposal; merge/build/deployment still
  precede any change to a published page.
- The original story YAML is unchanged. Its only addition is a small notification
  workflow for relevant pushes to main.
