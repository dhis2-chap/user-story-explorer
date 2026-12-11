# Verification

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
- Workflow syntax passes actionlint. A regression test simulates a new upstream
  main revision with a new reader and story, then verifies sync and explorer search.
- The immediate source dispatch template remains optional and has not been installed
  or exercised against the source repository.

## Publishing checks

The publishing workflow checks the public deployment manifest after each deploy,
including both the app and source commits. Scheduled runs compare that manifest
with current upstream main and skip unchanged builds. New source stories are
covered by the sync regression test without adding dummy stories to the public
source repository.

The first real `main` push deployed successfully in
[Actions run 48795092427](https://github.com/dhis2-chap/user-story-explorer/actions/runs/48795092427).
The public manifest matched app commit `5f043b73d657616effc267e48620b7414a8c2c38`
and source commit `30d3c46e6a8778761a9ad39f47bab8beaa724a9d`: 50 stories, 10 readers.
A browser check on the live site verified search, story details, the immutable
YAML source link, and removal of Learning material and Blocks from the navbar.
The Sandbox homepage links to the app. No browser errors or failed assets were
observed. Subsequent deployments are linked from the site's `deployment.json`.

The source repository remains unchanged; source write access is not available
to install the optional immediate trigger. A new public story was not created
solely for testing; the added-story path is covered by the regression test.
