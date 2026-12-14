import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import test from "node:test";
import { parse } from "yaml";
import raw from "../src/data/catalog.json" with { type: "json" };
import { parseCatalog } from "../src/data/catalog.ts";
import { SOURCE_FILES, STORY_FILES } from "../src/data/types.ts";
import { applyEdit, loadLocal, Refused } from "../src/lib/local-stories.ts";
import { clean, idComment, joinFile, render, splitFile } from "../src/lib/story-yaml.ts";
import { parseArguments } from "../scripts/editor.ts";

const snapshot = parseCatalog(raw);
const sourceDir = new URL(`../source-data/${snapshot.metadata.commit}/`, import.meta.url);
const sources = Object.fromEntries(
  await Promise.all(SOURCE_FILES.map(async (file) => [file, await readFile(new URL(file, sourceDir), "utf8")])),
);

/** A git checkout holding the snapshot's story files, removed after the test. */
async function checkout(t: { after: (fn: () => Promise<void>) => void }) {
  const dir = await mkdtemp(resolve(tmpdir(), "chap-local-stories-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp(sourceDir, dir, { recursive: true });
  await rm(resolve(dir, "metadata.json"), { force: true });
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=test", "-c", "user.email=test@example.com", ...args], { cwd: dir });
  git("init", "-q");
  git("add", ".");
  git("commit", "-q", "-m", "snapshot");
  return { dir, git, read: (file: string) => readFile(resolve(dir, file), "utf8") };
}

async function storyById(dir: string, id: string) {
  const state = await loadLocal(dir);
  assert.ok(state.ok, state.ok ? "" : state.error);
  const story = state.catalog.stories.find((entry) => entry.id === id);
  assert.ok(story, `story ${id}`);
  const { domain, source, ...base } = story;
  return { story, base, domain, source };
}

async function refused(promise: Promise<unknown>, pattern: RegExp) {
  await assert.rejects(promise, (error: unknown) => {
    assert.ok(error instanceof Refused, String(error));
    assert.match(error.errors.join("\n"), pattern);
    return true;
  });
}

test("splits every story file into blocks and joins it back byte for byte", () => {
  for (const file of STORY_FILES) {
    const split = splitFile(sources[file]);
    assert.equal(joinFile(split), sources[file], file);
    assert.deepEqual(
      split.blocks.map((entry) => entry.story),
      parse(sources[file]),
      file,
    );
  }
});

test("rewrites every story to the same values, in the style of upstream editor.py", () => {
  for (const file of STORY_FILES) {
    for (const entry of splitFile(sources[file]).blocks) {
      const text = render(clean(entry.story), idComment(entry), Object.keys(entry.story));
      assert.deepEqual(parse(text), [clean(entry.story)]);
    }
  }
  const [first] = splitFile(sources["climate-data.yaml"]).blocks;
  assert.equal(render(clean(first.story), idComment(first), Object.keys(first.story)), first.body);
  // Expected output produced by editor.py for the same change.
  const changed = clean({
    ...first.story,
    status: "planned",
    need: "plausible",
    why: "so that predictions can run on schedule without anyone copying files around by hand, every night",
    jira: ["CLIM-646", "CLIM-93"],
    notes: "yes",
  });
  assert.equal(
    render(changed, idComment(first), Object.keys(first.story)),
    "- id: ocs-scheduled-climate-import  # US-A\n  reader: data-manager\n  goal: >-\n    import daily temperature and precipitation data into DHIS2 at a user-defined\n    scheduled interval (e.g. nightly), automatically aggregated to org units\n  why: >-\n    so that predictions can run on schedule without anyone copying files around\n    by hand, every night\n  status: planned\n  importance: primary\n  starts_at:\n    - url: https://open-geo-service.dhis2.org\n  done_when:\n    - >-\n      daily temperature and precipitation values are in DHIS2 as data elements\n      for every org unit at the level I chose\n    - the import runs again at the next scheduled time without manual steps\n    - I can see when the last import ran and whether it succeeded\n    - when an import fails, I am told what went wrong and can run it again\n  jira: [CLIM-646, CLIM-93]\n  notes: 'yes'\n",
  );
});

test("quotes text that PyYAML would read as something else", () => {
  for (const value of ["yes", "no", "2026-12-09", "1.0", "null", "=", "<<", "`make lint` passes", "a: b", "it's", "'quoted' start", "tab\there"]) {
    const text = render({ id: "x", reader: "analyst", goal: value, status: "current" });
    assert.deepEqual(parse(text, { version: "1.1" }), [{ id: "x", reader: "analyst", goal: value, status: "current" }], value);
  }
  assert.match(render({ id: "x", goal: "it's" }), /goal: it's\n/);
  assert.match(render({ id: "x", goal: "'quoted' start" }), /goal: '''quoted'' start'\n/);
  assert.match(render({ id: "x", goal: "line one\nline two" }), /goal: \|-\n {4}line one\n {4}line two\n/);
});

test("saving a story rewrites only that story and leaves comments in place", async (t) => {
  const { dir, read } = await checkout(t);
  const { base } = await storyById(dir, "ocs-population-import");
  await applyEdit(dir, {
    action: "save",
    file: "climate-data.yaml",
    originalId: "ocs-population-import",
    base,
    story: { ...base, status: "planned", done_when: ["population values are in DHIS2 for the current year"] },
  });
  const before = splitFile(sources["climate-data.yaml"]);
  const after = splitFile(await read("climate-data.yaml"));
  assert.equal(after.header, before.header);
  assert.equal(after.blocks.length, before.blocks.length);
  after.blocks.forEach((entry, index) => {
    if (entry.story.id === "ocs-population-import") {
      assert.equal(entry.story.status, "planned");
      assert.match(entry.body, /^- id: ocs-population-import {2}# US-B\n/);
      // Defaults stay out of the file.
      assert.ok(!("need" in entry.story) && !("importance" in entry.story));
    } else {
      assert.equal(entry.body + entry.tail, before.blocks[index].body + before.blocks[index].tail);
    }
  });
  for (const file of SOURCE_FILES.filter((name) => name !== "climate-data.yaml")) {
    assert.equal(await read(file), sources[file], file);
  }
  const state = await loadLocal(dir);
  assert.ok(state.ok);
  assert.deepEqual(state.changed, ["climate-data.yaml"]);
});

test("saving an unchanged story writes nothing", async (t) => {
  const { dir, read } = await checkout(t);
  const { base } = await storyById(dir, "ocs-population-import");
  await applyEdit(dir, { action: "save", file: "climate-data.yaml", originalId: base.id, base, story: { ...base } });
  assert.equal(await read("climate-data.yaml"), sources["climate-data.yaml"]);
});

test("adds a new story at the end of its file and moves a story between files", async (t) => {
  const { dir, read } = await checkout(t);
  await applyEdit(dir, {
    action: "save",
    file: "cross-domain.yaml",
    story: { id: "analyst-new-story", reader: "analyst", goal: "find the new story", status: "planned" },
  });
  const added = await read("cross-domain.yaml");
  assert.ok(added.startsWith(sources["cross-domain.yaml"].replace(/\n+$/, "\n")));
  assert.ok(added.endsWith("\n\n- id: analyst-new-story\n  reader: analyst\n  goal: find the new story\n  status: planned\n"));

  const { base } = await storyById(dir, "ocs-population-import");
  await applyEdit(dir, { action: "save", file: "cross-domain.yaml", originalId: base.id, base, story: { ...base } });
  assert.ok(!(await read("climate-data.yaml")).includes("ocs-population-import"));
  assert.match(await read("cross-domain.yaml"), /\n- id: ocs-population-import {2}# US-B\n[^]*$/);
  const moved = await storyById(dir, "ocs-population-import");
  assert.equal(moved.domain, "cross-domain");
});

test("deleting a story keeps the comment that followed it", async (t) => {
  const { dir, read } = await checkout(t);
  const text = sources["modeling.yaml"];
  const section = text.match(/\n(# --- [^\n]*\n)/)?.[1];
  assert.ok(section, "the snapshot has a section comment in modeling.yaml");
  const owner = splitFile(text).blocks.find((entry) => entry.tail.includes(section));
  assert.ok(owner);
  const { base } = await storyById(dir, String(owner.story.id));
  await applyEdit(dir, { action: "delete", id: base.id, base });
  const after = await read("modeling.yaml");
  assert.ok(!after.includes(`- id: ${base.id}\n`));
  assert.ok(after.includes(section));
  assert.deepEqual(parse(after).length, parse(text).length - 1);
});

test("refuses changes that the upstream rules or the files do not allow", async (t) => {
  const { dir, read, git } = await checkout(t);
  const { base } = await storyById(dir, "ocs-population-import");
  const save = (story: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
    applyEdit(dir, { action: "save", file: "climate-data.yaml", originalId: base.id, base, story, ...extra });

  await refused(save({ ...base, status: "proposed" }), /notes/);
  await refused(save({ ...base, goal: "do one thing. Then another" }), /one sentence/);
  await refused(save({ ...base, reader: "nobody" }), /readers\.yaml/);
  await refused(save({ ...base, id: "renamed-story" }), /keeps its id/);
  await refused(save({ ...base, jira: ["clim-1"] }), /Jira/);
  await refused(save({ ...base, starts_at: [{ url: "javascript:alert(1)" }] }), /starts_at/);
  await refused(save({ ...base }, { file: "../outside.yaml" }), /unknown story file/);
  await refused(
    applyEdit(dir, { action: "save", file: "climate-data.yaml", story: { ...base, id: "ocs-preview-before-import" } }),
    /already used in climate-data\.yaml/,
  );

  // The file changed since the page loaded the story.
  const edited = sources["climate-data.yaml"].replace("goal: >-\n    import population", "goal: >-\n    load population");
  await writeFile(resolve(dir, "climate-data.yaml"), edited);
  await refused(save({ ...base, status: "planned" }), /changed in the file since/);
  await refused(applyEdit(dir, { action: "delete", id: base.id, base }), /changed in the file since/);
  await refused(applyEdit(dir, { action: "delete", id: "no-such-story" }), /no story with id/);
  assert.equal(await read("climate-data.yaml"), edited);

  // Ids are never reused, even after the story is deleted and committed.
  const fresh = await storyById(dir, "ocs-population-on-maps");
  await applyEdit(dir, { action: "delete", id: fresh.base.id, base: fresh.base });
  git("commit", "-q", "-am", "delete a story");
  await refused(
    applyEdit(dir, { action: "save", file: "climate-data.yaml", story: { ...fresh.base } }),
    /belonged to a story that was deleted/,
  );
});

test("reports a broken working copy instead of a catalog", async (t) => {
  const { dir } = await checkout(t);
  await writeFile(resolve(dir, "modeling.yaml"), "- id: broken\n  id: twice\n");
  const state = await loadLocal(dir);
  assert.equal(state.ok, false);
  assert.match(state.ok ? "" : state.error, /modeling\.yaml/);
});

test("the write endpoint accepts only same-origin JSON from this machine", async (t) => {
  const { dir, read } = await checkout(t);
  const previous = process.env.STORIES_DIR;
  process.env.STORIES_DIR = dir;
  t.after(() => {
    if (previous === undefined) delete process.env.STORIES_DIR;
    else process.env.STORIES_DIR = previous;
  });
  const { POST } = await import("../src/app/api/local/stories/route.local.ts");
  const { base } = await storyById(dir, "ocs-population-import");
  const body = JSON.stringify({ action: "save", file: "climate-data.yaml", originalId: base.id, base, story: { ...base, status: "planned" } });
  const request = (headers: Record<string, string>) =>
    new Request("http://127.0.0.1:3043/api/local/stories", { method: "POST", headers, body });
  const local = { host: "127.0.0.1:3043", origin: "http://127.0.0.1:3043", "content-type": "application/json" };

  for (const headers of [
    { ...local, origin: "https://example.com" },
    { ...local, host: "evil.example:3043", origin: "http://evil.example:3043" },
    { ...local, "content-type": "text/plain" },
    { host: local.host, "content-type": "application/json" },
    { ...local, "sec-fetch-site": "cross-site" },
  ]) {
    assert.equal((await POST(request(headers))).status, 403, JSON.stringify(headers));
  }
  assert.equal(await read("climate-data.yaml"), sources["climate-data.yaml"]);

  const invalid = await POST(
    new Request("http://127.0.0.1:3043/api/local/stories", {
      method: "POST",
      headers: local,
      body: JSON.stringify({ action: "save", file: "climate-data.yaml", originalId: base.id, base, story: { ...base, status: "proposed" } }),
    }),
  );
  assert.equal(invalid.status, 400);
  assert.match(JSON.stringify(await invalid.json()), /notes/);

  const saved = await POST(request(local));
  assert.equal(saved.status, 200);
  const written = parse(await read("climate-data.yaml")).find((story: { id: string }) => story.id === base.id);
  assert.equal(written.status, "planned");
});

test("pnpm editor finds the checkout next to this repository unless told otherwise", () => {
  assert.match(parseArguments([], {}).dir, /\/user-stories$/);
  assert.equal(parseArguments(["/tmp/stories"], {}).dir, "/tmp/stories");
  assert.equal(parseArguments([], { STORIES_DIR: "/tmp/env" }).dir, "/tmp/env");
  assert.equal(parseArguments(["--port", "4000"], {}).port, 4000);
  assert.throws(() => parseArguments(["--bogus"], {}), /Usage/);
});
