/**
 * Local editing: read the story files from a checkout of dhis2-chap/user-stories
 * and write a changed story back into them. Used only by `pnpm editor`, never by
 * the static build. See docs/local-editing.md.
 */
import { execFile } from "node:child_process";
import { readFile, rename, writeFile } from "node:fs/promises";
import { isDeepStrictEqual, promisify } from "node:util";
import { resolve } from "node:path";
import { buildCatalog, storyInputSchema } from "../data/catalog.ts";
import {
  SOURCE_FILES,
  STORY_FILES,
  UPSTREAM_REPOSITORY,
  type Catalog,
  type StoryInput,
} from "../data/types.ts";
import {
  appendBlock,
  clean,
  findStory,
  idComment,
  joinFile,
  removeBlock,
  render,
  splitFile,
  type RawStory,
  type StoryFile,
} from "./story-yaml.ts";

const run = promisify(execFile);

export type LocalState =
  | { ok: true; catalog: Catalog; dir: string; changed: string[] }
  | { ok: false; error: string; dir: string };

export type SaveRequest = {
  action: "save";
  /** The story file to write to, such as `modeling.yaml`. */
  file: string;
  /** The id of the story being changed; absent for a new story. */
  originalId?: string;
  /** The story as the page showed it, to detect a change to the file since. */
  base?: unknown;
  story: RawStory;
};
export type DeleteRequest = { action: "delete"; id: string; base?: unknown };
export type EditRequest = SaveRequest | DeleteRequest;

/** A change that the rules refuse; the messages are shown to the person editing. */
export class Refused extends Error {
  constructor(readonly errors: string[]) {
    super(errors.join("; "));
  }
}

async function git(dir: string, ...args: string[]): Promise<string> {
  try {
    const { stdout } = await run("git", args, { cwd: dir, timeout: 10_000 });
    return stdout;
  } catch {
    return "";
  }
}

async function readSources(dir: string): Promise<Record<string, string>> {
  return Object.fromEntries(
    await Promise.all(SOURCE_FILES.map(async (file) => [file, await readFile(resolve(dir, file), "utf8")] as const)),
  );
}

/** The catalog as the working copy has it, or the reason it cannot be read. */
export async function loadLocal(dir: string): Promise<LocalState> {
  try {
    const head = (await git(dir, "rev-parse", "HEAD")).trim();
    const catalog = buildCatalog(await readSources(dir), {
      repository: UPSTREAM_REPOSITORY,
      ref: "working copy",
      commit: /^[a-f0-9]{40}$/.test(head) ? head : "0".repeat(40),
      fetchedAt: new Date().toISOString(),
    });
    const changed = (await git(dir, "status", "--porcelain", "--", ...SOURCE_FILES))
      .split("\n")
      .map((line) => line.slice(3).trim())
      .filter(Boolean);
    return { ok: true, catalog, dir, changed };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error), dir };
  }
}

/** True when a story that is gone from the last commit had this id: ids are never reused. */
async function usedBefore(dir: string, id: string): Promise<boolean> {
  const pattern = `^- id: ${id}( |$)`;
  const inHistory = await git(dir, "log", "--all", "--format=%h", "-n", "1", "-G", pattern, "--", ...STORY_FILES);
  const inHead = await git(dir, "grep", "-E", pattern, "HEAD", "--", ...STORY_FILES);
  return Boolean(inHistory.trim()) && !inHead.trim();
}

function issues(error: unknown): string[] {
  if (error && typeof error === "object" && "issues" in error && Array.isArray(error.issues)) {
    return error.issues.map((issue: { path: PropertyKey[]; message: string }) =>
      issue.path.length ? `${issue.path.join(".")}: ${issue.message}` : issue.message,
    );
  }
  return [error instanceof Error ? error.message : String(error)];
}

/** The story with the explorer's defaults applied, to compare what the page saw with the file. */
function normalized(story: unknown): StoryInput | null {
  if (!story || typeof story !== "object") return null;
  // The catalog holds a missing `done_when` as an empty list; the file leaves it out.
  const { done_when, ...rest } = story as Record<string, unknown>;
  const input = Array.isArray(done_when) && done_when.length === 0 ? rest : story;
  const result = storyInputSchema.safeParse(input);
  return result.success ? result.data : null;
}

function sameStory(a: unknown, b: unknown): boolean {
  const left = normalized(a);
  return left !== null && isDeepStrictEqual(left, normalized(b));
}

async function readStoryFiles(dir: string): Promise<Record<string, StoryFile>> {
  return Object.fromEntries(
    await Promise.all(
      STORY_FILES.map(async (file) => [file, splitFile(await readFile(resolve(dir, file), "utf8"))] as const),
    ),
  );
}

async function readerKeys(dir: string): Promise<string[]> {
  const readers = splitFile(await readFile(resolve(dir, "readers.yaml"), "utf8"));
  return readers.blocks.map((entry) => String(entry.story.key));
}

/**
 * Apply one change to the files in memory, after the same checks as upstream
 * `editor.py`, and return the new text of every file that changed.
 */
export async function planEdit(dir: string, request: EditRequest): Promise<Record<string, string>> {
  const files = await readStoryFiles(dir);
  const touched = new Set<string>();
  const stale = (id: string) =>
    `${id} was changed in the file since this page loaded it; reload the page and make the change again`;

  if (request.action === "delete") {
    const found = findStory(files, request.id);
    if (!found) throw new Refused([`no story with id ${request.id} in the files any more; reload the page`]);
    if (request.base !== undefined && !sameStory(files[found.file].blocks[found.index].story, request.base)) {
      throw new Refused([stale(request.id)]);
    }
    removeBlock(files[found.file], found.index);
    touched.add(found.file);
  } else {
    const { file: target, originalId } = request;
    if (!(STORY_FILES as readonly string[]).includes(target)) throw new Refused([`unknown story file ${target}`]);
    const story = clean(request.story);
    const errors: string[] = [];
    const parsed = storyInputSchema.safeParse(story);
    if (!parsed.success) errors.push(...issues(parsed.error));
    const keys = await readerKeys(dir);
    if (typeof story.reader === "string" && !keys.includes(story.reader)) {
      errors.push(`reader: ${story.reader} is not a key in readers.yaml`);
    }
    const old = originalId ? findStory(files, originalId) : null;
    if (originalId && !old) errors.push(`no story with id ${originalId} in the files any more; reload the page`);
    const id = story.id;
    if (typeof id === "string" && id !== originalId) {
      if (originalId) errors.push("id: a story keeps its id; add a new story and delete this one instead");
      const other = findStory(files, id);
      if (other) errors.push(`id: ${id} is already used in ${other.file}`);
      else if (/^[a-z0-9-]+$/.test(id) && (await usedBefore(dir, id))) {
        errors.push(`id: ${id} belonged to a story that was deleted; ids are never reused`);
      }
    }
    if (old && request.base !== undefined && !sameStory(files[old.file].blocks[old.index].story, request.base)) {
      errors.push(stale(originalId!));
    }
    if (errors.length) throw new Refused(errors);

    if (!old) {
      appendBlock(files[target], render(story));
      touched.add(target);
    } else {
      const current = files[old.file].blocks[old.index];
      if (isDeepStrictEqual(story, current.story) && target === old.file) return {};
      const body = render(story, idComment(current), Object.keys(current.story));
      if (target === old.file) {
        files[old.file].blocks[old.index] = { ...current, body, story };
      } else {
        removeBlock(files[old.file], old.index);
        appendBlock(files[target], body);
        touched.add(target);
      }
      touched.add(old.file);
    }
  }
  return Object.fromEntries([...touched].map((file) => [file, joinFile(files[file])]));
}

let queue: Promise<unknown> = Promise.resolve();

/** Check and write one change. Changes are applied one at a time. */
export function applyEdit(dir: string, request: EditRequest): Promise<void> {
  const next = queue.then(async () => {
    const changes = await planEdit(dir, request);
    // Every file must still make a valid catalog before anything is written.
    const sources = { ...(await readSources(dir)), ...changes };
    try {
      buildCatalog(sources, {
        repository: UPSTREAM_REPOSITORY,
        ref: "working copy",
        commit: "0".repeat(40),
        fetchedAt: new Date().toISOString(),
      });
    } catch (error) {
      throw new Refused([`the files would not be valid after this change: ${issues(error).join("; ")}`]);
    }
    for (const [file, text] of Object.entries(changes)) {
      const path = resolve(dir, file);
      await writeFile(`${path}.tmp`, text);
      await rename(`${path}.tmp`, path);
    }
  });
  queue = next.catch(() => undefined);
  return next;
}
