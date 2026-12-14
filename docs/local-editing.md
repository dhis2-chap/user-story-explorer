# Local editing

`pnpm editor [path]` runs the explorer on this machine against a checkout of
[dhis2-chap/user-stories](https://github.com/dhis2-chap/user-stories) (default
`../user-stories`, or `STORIES_DIR`) on http://127.0.0.1:3043. Stories are read
from the working copy on every page load and whenever the window regains focus,
so changes made in a text editor appear too. The header shows which story files
have uncommitted changes. Nothing is committed or pushed for you.

## What can be changed

- Every field of a story: reader, goal, why, context, status, need, importance,
  done when, where the reader starts, Jira keys and notes.
- The file a story is in (moving it to another domain).
- New stories, appended to the end of the chosen file, and deletion.

A story keeps its `id`; upstream says never to rename one. Readers,
terminology and principles are not edited here.

## How a save is written and checked

The writer in `src/lib/story-yaml.ts` is a port of upstream `editor.py`. It splits
a file into a header and one block per story, and replaces only the saved block,
so comments and every other story stay byte for byte as they were. A rewritten
story keeps the order of its fields, folds text at 80 columns, keeps a comment
after its `id`, and leaves out empty fields and the defaults (`need: plausible`,
`importance: secondary`). For all 51 stories in upstream commit `742f682` it
writes the same bytes as `editor.py`. It quotes text the way PyYAML, which the
upstream checks use, needs it quoted.

A save is refused, with the reason shown in the form, when:

- the story breaks a rule from upstream `check_stories.py`: for example a goal of
  more than one sentence, `notes` missing on a `proposed` story or an observed
  need, or `starts_at` and `done_when` missing on a `primary`, `current` story;
- the reader is not a key in `readers.yaml` (upstream only prints a note, but the
  explorer cannot show a story without its reader);
- the id is used by another story, or belonged to a deleted story in the git
  history (ids are never reused);
- the story changed in the file since the page loaded it. Reload the page and
  make the change again, so that a change made elsewhere is not overwritten.

Every file must still form a valid catalog before anything is written. Writes go
through a temporary file and a rename, one save at a time.

## Why it cannot reach the published site

- `next.config.ts` adds the `.local.ts` page extension only when `STORIES_DIR`
  is set, so `src/app/api/local/stories/route.local.ts` is not a route in
  `pnpm dev` or the static build. A build with `STORIES_DIR` set fails.
- The editor component is bundled only when `LOCAL_EDITING` is set; the static
  export contains no editor code.
- The server listens on 127.0.0.1. The endpoint accepts only JSON requests whose
  Host is `127.0.0.1` or `localhost` and whose Origin is the page itself, so
  other sites and DNS rebinding cannot write.
