import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import test from "node:test";
import raw from "../src/data/catalog.json" with { type: "json" };
import { SOURCE_FILES } from "../src/data/types.ts";
import { parseCatalog } from "../src/data/catalog.ts";
import { emptyFilters, filterStories } from "../src/lib/explorer.ts";
import { parseArguments, syncStories } from "../scripts/sync-stories.ts";

const fixture = parseCatalog(raw);
const files = Object.fromEntries(
  await Promise.all(
    SOURCE_FILES.map(async (file) => [
      file,
      await readFile(
        new URL(
          `../source-data/${fixture.metadata.commit}/${file}`,
          import.meta.url,
        ),
        "utf8",
      ),
    ]),
  ),
);
const nextCommit = "1".repeat(40);

async function workspace(t: { after: (fn: () => Promise<void>) => void }) {
  const root = await mkdtemp(resolve(tmpdir(), "chap-story-sync-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(resolve(root, "src/data"), { recursive: true });
  await writeFile(
    resolve(root, "src/data/catalog.json"),
    JSON.stringify(fixture),
  );
  return root;
}

function source(
  commit: string,
  requested: string[],
  override: Record<string, string> = {},
) {
  return async (url: string) => {
    requested.push(url);
    if (url.startsWith("https://api.github.com/"))
      return JSON.stringify({ sha: commit });
    assert.ok(
      url.includes(`/${commit}/`),
      "YAML must use the resolved immutable SHA",
    );
    const file = url.split("/").at(-1)!;
    assert.ok(SOURCE_FILES.includes(file as (typeof SOURCE_FILES)[number]));
    return override[file] ?? files[file];
  };
}

test("sync arguments support read-only checks and reject ambiguous input", () => {
  assert.deepEqual(parseArguments([]), { ref: "main", check: false });
  assert.deepEqual(parseArguments(["--ref", "release/test", "--check"]), {
    ref: "release/test",
    check: true,
  });
  for (const args of [
    ["--check", "--check"],
    ["--ref"],
    ["--ref", "--check"],
    ["--unknown"],
  ]) {
    assert.throws(() => parseArguments(args), /Usage:/);
  }
});

test("default requests authenticate only the GitHub API and support GH_TOKEN fallback", async (t) => {
  const originalTokens = {
    GITHUB_TOKEN: process.env.GITHUB_TOKEN,
    GH_TOKEN: process.env.GH_TOKEN,
  };
  t.after(() => {
    for (const [key, value] of Object.entries(originalTokens)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const requested: { url: string; authorization: string | null }[] = [];
  t.mock.method(globalThis, "fetch", async (input: string, init?: RequestInit) => {
    requested.push({
      url: input,
      authorization: new Headers(init?.headers).get("Authorization"),
    });
    const url = new URL(input);
    if (url.origin === "https://api.github.com") {
      return new Response(JSON.stringify({ sha: nextCommit }));
    }
    assert.equal(url.origin, "https://raw.githubusercontent.com");
    const file = url.pathname.split("/").at(-1)!;
    assert.ok(SOURCE_FILES.includes(file as (typeof SOURCE_FILES)[number]));
    return new Response(files[file]);
  });

  for (const tokens of [
    {
      github: "github-test-token",
      gh: "gh-test-token",
      expected: "github-test-token",
    },
    { github: "", gh: "gh-test-token", expected: "gh-test-token" },
    { github: "", gh: "", expected: null },
  ]) {
    process.env.GITHUB_TOKEN = tokens.github;
    process.env.GH_TOKEN = tokens.gh;
    requested.length = 0;
    const result = await syncStories({ root: await workspace(t) });
    assert.equal(result.status, "synced");
    assert.equal(requested.length, SOURCE_FILES.length + 1);
    assert.equal(
      requested[0].authorization,
      tokens.expected ? `Bearer ${tokens.expected}` : null,
    );
    assert.ok(
      requested.slice(1).every((request) => request.authorization === null),
    );
  }
});

test("unchanged SHA is a no-op and preserves fetchedAt without fetching YAML", async (t) => {
  const root = await workspace(t);
  const before = await readFile(resolve(root, "src/data/catalog.json"), "utf8");
  const requested: string[] = [];
  const result = await syncStories({
    root,
    request: source(fixture.metadata.commit, requested),
    now: () => {
      throw new Error("must not update fetchedAt");
    },
  });
  assert.equal(result.status, "current");
  assert.equal(requested.length, 1);
  assert.equal(
    await readFile(resolve(root, "src/data/catalog.json"), "utf8"),
    before,
  );
  assert.deepEqual(await readdir(root), ["src"]);
});

test("check reports an available revision without fetching YAML or writing files", async (t) => {
  const root = await workspace(t);
  const before = await readFile(resolve(root, "src/data/catalog.json"), "utf8");
  const requested: string[] = [];
  const result = await syncStories({
    root,
    check: true,
    request: source(nextCommit, requested),
  });
  assert.equal(result.status, "update-available");
  assert.equal(result.currentCommit, fixture.metadata.commit);
  assert.equal(result.latestCommit, nextCommit);
  assert.equal(requested.length, 1);
  assert.equal(
    await readFile(resolve(root, "src/data/catalog.json"), "utf8"),
    before,
  );
  assert.deepEqual(await readdir(root), ["src"]);
});

test("sync publishes coherent source files and catalog, then remains unchanged", async (t) => {
  const root = await workspace(t);
  const requested: string[] = [];
  const first = await syncStories({
    root,
    request: source(nextCommit, requested),
    now: () => "2026-12-11T05:37:00.000Z",
  });
  assert.equal(first.status, "synced");
  assert.equal(requested.length, SOURCE_FILES.length + 1);
  const serialized = await readFile(
    resolve(root, "src/data/catalog.json"),
    "utf8",
  );
  const catalog = parseCatalog(JSON.parse(serialized));
  assert.equal(catalog.metadata.commit, nextCommit);
  assert.equal(catalog.metadata.fetchedAt, "2026-12-11T05:37:00.000Z");
  for (const file of SOURCE_FILES) {
    assert.equal(
      await readFile(resolve(root, "source-data", nextCommit, file), "utf8"),
      files[file],
    );
  }
  assert.deepEqual(await readdir(resolve(root, "source-data")), [nextCommit]);
  assert.deepEqual(await readdir(resolve(root, "src/data")), ["catalog.json"]);
  await syncStories({
    root,
    request: source(nextCommit, []),
    now: () => "2026-12-12T05:37:00.000Z",
  });
  assert.equal(
    await readFile(resolve(root, "src/data/catalog.json"), "utf8"),
    serialized,
  );
});

test("invalid upstream YAML preserves the last catalog and writes no source archive", async (t) => {
  const root = await workspace(t);
  const before = await readFile(resolve(root, "src/data/catalog.json"), "utf8");
  await assert.rejects(
    syncStories({
      root,
      request: source(nextCommit, [], { "readers.yaml": "invalid: [" }),
    }),
    /readers.yaml/,
  );
  assert.equal(
    await readFile(resolve(root, "src/data/catalog.json"), "utf8"),
    before,
  );
  assert.deepEqual(await readdir(root), ["src"]);
});

test("a new story and reader merged into main become available to the explorer", async (t) => {
  const root = await workspace(t);
  const requested: string[] = [];
  const addedStory = `
- id: newly-merged-story
  reader: newly-added-reader
  goal: find the latest published stories
  status: planned
`;
  const addedReader = `
- key: newly-added-reader
  name: Newly added reader
  description: Reads the latest stories
`;
  const result = await syncStories({
    root,
    request: source(nextCommit, requested, {
      "modeling.yaml": files["modeling.yaml"] + addedStory,
      "readers.yaml": files["readers.yaml"] + addedReader,
    }),
  });

  assert.equal(result.status, "synced");
  assert.equal(
    requested[0],
    "https://api.github.com/repos/dhis2-chap/user-stories/commits/main",
  );
  const catalog = parseCatalog(
    JSON.parse(await readFile(resolve(root, "src/data/catalog.json"), "utf8")),
  );
  assert.equal(catalog.stories.length, fixture.stories.length + 1);
  assert.equal(catalog.readers.length, fixture.readers.length + 1);
  const matches = filterStories(
    catalog.stories,
    { ...emptyFilters, q: "latest published", reader: "newly-added-reader" },
    Object.fromEntries(catalog.readers.map((reader) => [reader.key, reader.name])),
  );
  assert.deepEqual(matches.map((story) => story.id), ["newly-merged-story"]);
  assert.equal(matches[0].source.file, "modeling.yaml");
  assert.ok(matches[0].source.url.includes(`/blob/${nextCommit}/modeling.yaml#L`));
  assert.equal(catalog.metadata.ref, "main");
});

test("revisiting an archived revision preserves original source metadata", async (t) => {
  const root = await workspace(t);
  await syncStories({
    root,
    request: source(nextCommit, []),
    now: () => "2026-12-11T05:37:00.000Z",
  });
  const archived = await readFile(
    resolve(root, "src/data/catalog.json"),
    "utf8",
  );
  await writeFile(
    resolve(root, "src/data/catalog.json"),
    JSON.stringify(fixture),
  );
  await syncStories({
    root,
    request: source(nextCommit, []),
    now: () => "2026-12-12T05:37:00.000Z",
  });
  assert.equal(
    await readFile(resolve(root, "src/data/catalog.json"), "utf8"),
    archived,
  );
  assert.deepEqual(await readdir(resolve(root, "source-data")), [nextCommit]);
});
