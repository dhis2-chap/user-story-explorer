import assert from "node:assert/strict";
import test from "node:test";
import { buildCatalog, parseCatalog, validateStory } from "../src/data/catalog.ts";
import { STORY_FILES, type CatalogMetadata } from "../src/data/types.ts";

const metadata: CatalogMetadata = {
  repository: "dhis2-chap/user-stories",
  ref: "main",
  commit: "a".repeat(40),
  fetchedAt: "2026-12-11T12:00:00.000Z",
};
const minimal = { id: "first-story", reader: "analyst", goal: "understand a forecast", status: "current" };

function sources(story = "# header\n- id: first-story\n  reader: analyst\n  goal: understand a forecast\n  status: current\n"): Record<string, string> {
  return {
    "readers.yaml": "# readers\n- key: analyst\n  name: Analyst\n  description: Checks the data\n",
    ...Object.fromEntries(STORY_FILES.map((file) => [file, file === "modeling.yaml" ? story : "[]\n"])),
  };
}

test("builds normalized defaults and exact source permalinks from YAML line positions", () => {
  const catalog = buildCatalog(sources(), metadata);
  assert.equal(catalog.stories[0].need, "plausible");
  assert.equal(catalog.stories[0].importance, "secondary");
  assert.deepEqual(catalog.stories[0].done_when, []);
  assert.equal(catalog.stories[0].source.line, 2);
  assert.equal(catalog.stories[0].source.url, `https://github.com/dhis2-chap/user-stories/blob/${metadata.commit}/modeling.yaml#L2`);
  assert.equal(catalog.stories[0].domain, "modeling");
  assert.deepEqual(parseCatalog(JSON.parse(JSON.stringify(catalog))), catalog);
});

test("rejects duplicate story IDs across domain files", () => {
  const files = sources();
  files["climate-data.yaml"] = files["modeling.yaml"];
  assert.throws(() => buildCatalog(files, metadata), /Duplicate story id/);
});

test("rejects duplicate readers and missing reader references", () => {
  const files = sources();
  files["readers.yaml"] += "- key: analyst\n  name: Another\n  description: Another reader\n";
  assert.throws(() => buildCatalog(files, metadata), /Duplicate reader key/);
  assert.throws(() => buildCatalog(sources(sources()["modeling.yaml"].replace("reader: analyst", "reader: missing")), metadata), /references missing reader/);
});

test("requires evidence notes and acceptance criteria according to upstream standing rules", () => {
  assert.throws(() => validateStory({ ...minimal, need: "observed" }, ["analyst"]), /require notes/);
  assert.throws(() => validateStory({ ...minimal, status: "proposed" }, ["analyst"]), /require notes/);
  assert.throws(() => validateStory({ ...minimal, importance: "primary" }, ["analyst"]), /starts_at/);
  assert.throws(() => validateStory({ ...minimal, done_when: [] }, ["analyst"]));
  assert.equal(validateStory({ ...minimal, importance: "primary", starts_at: [{ url: "https://chap.dhis2.org" }], done_when: ["The result is understood"] }, ["analyst"]).importance, "primary");
});

test("rejects invalid and ambiguous YAML rather than partially importing it", () => {
  assert.throws(() => buildCatalog(sources("- id: one\n  id: two\n"), metadata), /unique|same|Duplicate/i);
  assert.throws(() => buildCatalog(sources("story: wrong-shape\n"), metadata), /expected a YAML list/);
  const missing = sources();
  delete missing["cross-domain.yaml"];
  assert.throws(() => buildCatalog(missing, metadata), /Missing source file/);
  assert.throws(() => buildCatalog(sources(sources()["modeling.yaml"] + "  unexpected: field\n"), metadata), /Unrecognized key/);
});

test("validates reader details, entrypoint shape, Jira keys and full commit provenance", () => {
  const files = sources();
  files["readers.yaml"] += "  evidence: malformed\n";
  assert.throws(() => buildCatalog(files, metadata), /evidence/);
  assert.throws(() => validateStory({ ...minimal, starts_at: [{ url: "javascript:alert(1)" }] }, ["analyst"]));
  assert.throws(() => validateStory({ ...minimal, starts_at: [{ repo: "repo", url: "https://example.com" }] }, ["analyst"]));
  assert.throws(() => validateStory({ ...minimal, jira: ["not-an-issue"] }, ["analyst"]));
  const catalog = buildCatalog(sources(), metadata);
  catalog.stories[0].source.url = "https://example.com";
  assert.throws(() => parseCatalog(catalog), /Source URL does not match/);
});
