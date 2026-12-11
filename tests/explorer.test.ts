import assert from "node:assert/strict";
import test from "node:test";
import raw from "../src/data/catalog.json" with { type: "json" };
import { parseCatalog } from "../src/data/catalog.ts";
import {
  emptyFilters,
  filterQuery,
  filterStories,
  readFilters,
} from "../src/lib/explorer.ts";

const catalog = parseCatalog(raw);
const names = Object.fromEntries(
  catalog.readers.map((reader) => [reader.key, reader.name]),
);

test("docs-review scope preserves plausible needs while requiring primary and current", () => {
  const matches = filterStories(
    catalog.stories,
    { ...emptyFilters, status: "current", importance: "primary" },
    names,
  );
  assert.ok(matches.length > 0);
  assert.ok(
    matches.every(
      (story) => story.status === "current" && story.importance === "primary",
    ),
  );
  assert.ok(matches.some((story) => story.need === "plausible"));
});

test("shared links round-trip all filters and selected story safely", () => {
  const filters = {
    ...emptyFilters,
    q: "rainfall & data",
    reader: "analyst",
    domain: "modeling-app",
    status: "current",
    need: "observed",
    importance: "primary",
    view: "map" as const,
    story: "analyst-start-evaluation",
  };
  assert.deepEqual(readFilters(filterQuery(filters)), filters);
  assert.equal(readFilters("?view=invalid").view, "stories");
  assert.equal(filterQuery(emptyFilters), "");
});

test("search intersects reader/domain with multiple terms and supports no results", () => {
  const matches = filterStories(
    catalog.stories,
    {
      ...emptyFilters,
      reader: "analyst",
      domain: "modeling-app",
      q: "missing data",
    },
    names,
  );
  assert.ok(
    matches.some((story) => story.id === "analyst-inspect-data-completeness"),
  );
  assert.ok(
    matches.every(
      (story) => story.reader === "analyst" && story.domain === "modeling-app",
    ),
  );
  assert.deepEqual(
    filterStories(
      catalog.stories,
      { ...emptyFilters, q: "this-string-cannot-match-a-story-888" },
      names,
    ),
    [],
  );
});
