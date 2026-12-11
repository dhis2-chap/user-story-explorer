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
    { ...emptyFilters, status: ["current"], importance: ["primary"] },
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
    status: ["current", "planned"],
    need: ["observed", "plausible"],
    importance: ["primary", "secondary"],
    view: "map" as const,
    story: "analyst-start-evaluation",
  };
  assert.deepEqual(readFilters(filterQuery(filters)), filters);
  const params = new URLSearchParams(filterQuery(filters));
  assert.deepEqual(params.getAll("status"), ["current", "planned"]);
  assert.deepEqual(params.getAll("need"), ["observed", "plausible"]);
  assert.deepEqual(params.getAll("importance"), ["primary", "secondary"]);
  assert.equal(readFilters("?view=invalid").view, "stories");
  assert.equal(filterQuery(emptyFilters), "");
});

test("legacy single-value links still select one option in each filter", () => {
  assert.deepEqual(
    readFilters(
      "?status=current&need=observed&importance=primary&reader=analyst",
    ),
    {
      ...emptyFilters,
      status: ["current"],
      need: ["observed"],
      importance: ["primary"],
      reader: "analyst",
    },
  );
});

test("shared links discard duplicate, empty and unknown multiselect values", () => {
  const filters = readFilters(
    "?status=&status=current&status=current&status=unknown&status=planned" +
      "&need=observed&need=observed&need=&need=invalid" +
      "&importance=secondary&importance=invalid&importance=secondary",
  );
  assert.deepEqual(filters, {
    ...emptyFilters,
    status: ["current", "planned"],
    need: ["observed"],
    importance: ["secondary"],
  });
  assert.deepEqual(
    readFilters("?status=unknown&need=&importance=invalid"),
    emptyFilters,
  );
  assert.equal(
    filterQuery({
      ...emptyFilters,
      status: ["current", "", "current", "invalid"],
    }),
    "?status=current",
  );
});

test("multiselect filters combine alternatives within a field and intersect fields", () => {
  const stories = [
    { status: "current", need: "observed", importance: "primary" },
    { status: "planned", need: "observed", importance: "primary" },
    { status: "proposed", need: "observed", importance: "primary" },
    { status: "current", need: "plausible", importance: "primary" },
    { status: "planned", need: "plausible", importance: "secondary" },
    { status: "current", need: "observed", importance: "secondary" },
  ].map((fields, index) => ({
    ...catalog.stories[0],
    ...fields,
    id: `story-${index}`,
  })) as typeof catalog.stories;

  const matches = filterStories(
    stories,
    {
      ...emptyFilters,
      status: ["current", "planned"],
      need: ["observed"],
      importance: ["primary"],
    },
    names,
  );
  assert.deepEqual(
    matches.map((story) => story.id),
    ["story-0", "story-1"],
  );
  assert.equal(
    filterStories(
      stories,
      {
        ...emptyFilters,
        status: ["current", "planned"],
        need: ["observed", "plausible"],
        importance: ["primary", "secondary"],
      },
      names,
    ).length,
    5,
  );
});

test("empty multiselects include all stories", () => {
  assert.deepEqual(
    filterStories(catalog.stories, emptyFilters, names),
    catalog.stories,
  );
  assert.deepEqual(readFilters(""), emptyFilters);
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
