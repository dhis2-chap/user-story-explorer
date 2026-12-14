/**
 * Read and rewrite story files the way upstream `editor.py` does, so that the
 * explorer and that editor produce the same YAML:
 *
 * - A file is a header followed by one block of lines per story. Only the
 *   story that is saved is rewritten; every other byte, comments included,
 *   stays as it was.
 * - A rewritten story keeps the order of the fields it had, folds long text at
 *   80 columns and keeps a comment after its `id`.
 *
 * This module is pure: it turns file text into file text. `local-stories.ts`
 * reads and writes the files.
 */
import { isDeepStrictEqual } from "node:util";
import { parse, stringify } from "yaml";

const WIDTH = 80;
const FIELD_ORDER = [
  "id",
  "reader",
  "goal",
  "why",
  "context",
  "status",
  "need",
  "importance",
  "starts_at",
  "done_when",
  "jira",
  "notes",
];
const DEFAULTS: Record<string, string> = {
  need: "plausible",
  importance: "secondary",
};
const ID_COMMENT = /^- id:\s*\S+\s+(#.*)$/;

export type RawStory = Record<string, unknown>;

/** Upstream reads the files with PyYAML, which follows YAML 1.1: `yes` and `2026-12-09` are not strings there. */
function load(text: string): unknown {
  return parse(text, { version: "1.1", uniqueKeys: true });
}

/** Length in code points, as Python counts it. */
const length = (text: string) => [...text].length;

// --- Reading: a file is a header, then one block of lines per story ---------

export interface Block {
  /** The story's own lines. */
  body: string;
  /** Blank lines and comments between this story and the next. */
  tail: string;
  story: RawStory;
}

export interface StoryFile {
  header: string;
  blocks: Block[];
}

function lines(text: string): string[] {
  return text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
}

function block(body: string, tail: string): Block {
  const parsed = load(body);
  if (!Array.isArray(parsed) || parsed.length !== 1 || typeof parsed[0] !== "object" || parsed[0] === null) {
    throw new Error(`Not a story: ${body.split("\n", 1)[0]}`);
  }
  return { body, tail, story: parsed[0] as RawStory };
}

export function splitFile(text: string): StoryFile {
  const all = lines(text);
  const starts = all.flatMap((line, index) => (line.startsWith("- ") ? [index] : []));
  if (!starts.length) return { header: text, blocks: [] };
  const blocks = starts.map((start, n) => {
    const end = n + 1 < starts.length ? starts[n + 1] : all.length;
    let cut = end;
    while (cut > start + 1 && (all[cut - 1].trim() === "" || all[cut - 1].startsWith("#"))) cut--;
    return block(all.slice(start, cut).join(""), all.slice(cut, end).join(""));
  });
  return { header: all.slice(0, starts[0]).join(""), blocks };
}

export function joinFile({ header, blocks }: StoryFile): string {
  const text = header + blocks.map((entry) => entry.body + entry.tail).join("");
  return text.replace(/\n+$/, "") + "\n";
}

// --- Writing: one story as YAML, in the style the files already use ---------

// Characters PyYAML's emitter will only write inside double quotes.
const SPECIAL = /[^\x20-\x7e\x85\xa0-퟿-﻾＀-�\u{10000}-\u{10ffff}]/u;

/**
 * The text as a one-line YAML scalar, quoted only when it has to be, with the
 * quotes PyYAML would choose: single where they will do, double for control
 * characters. `=` and `<<` have a meaning of their own in PyYAML.
 */
function inline(text: string): string {
  if (SPECIAL.test(text)) return JSON.stringify(text);
  const dumped = stringify(text, { version: "1.1", lineWidth: 0, singleQuote: true }).replace(/\n$/, "");
  if (dumped.startsWith('"') || text === "=" || text === "<<") return `'${text.replaceAll("'", "''")}'`;
  return dumped;
}

/** Greedy wrapping on whitespace that never breaks a word, as Python's textwrap does. */
function wrap(text: string, width: number): string[] {
  const chunks = text.replace(/[\t\n\v\f\r]/g, " ").split(/(\s+)/).filter(Boolean);
  const out: string[] = [];
  while (chunks.length) {
    let line: string[] = [];
    let used = 0;
    if (out.length && chunks[0].trim() === "") chunks.shift();
    while (chunks.length && used + length(chunks[0]) <= width) {
      used += length(chunks[0]);
      line.push(chunks.shift()!);
    }
    if (chunks.length && !line.length) line.push(chunks.shift()!);
    if (line.length && line[line.length - 1].trim() === "") line = line.slice(0, -1);
    if (line.length) out.push(line.join(""));
  }
  return out;
}

/** `prefix` followed by the text: on one line when it fits, else folded. */
function scalar(value: string, prefix: string, indent: number): string {
  const text = value.trim();
  const pad = " ".repeat(indent);
  let out: string;
  if (text.includes("\n")) {
    const body = text.split("\n").map((line) => (line ? pad + line : "")).join("\n");
    out = `${prefix}|-\n${body}\n`;
  } else if (length(prefix) + length(inline(text)) <= WIDTH) {
    out = `${prefix}${inline(text)}\n`;
  } else {
    out = `${prefix}>-\n${wrap(text, WIDTH - indent).map((line) => `${pad}${line}\n`).join("")}`;
  }
  // Folding can change odd text (double spaces, a word longer than a line): quote it then.
  const key = prefix.endsWith(": ") ? "k: " : "- ";
  let probe: unknown;
  try {
    const loaded = load(key + out.slice(prefix.length)) as Record<string, unknown> | unknown[];
    probe = Array.isArray(loaded) ? loaded[0] : loaded.k;
  } catch {
    probe = undefined;
  }
  return probe === text ? out : `${prefix}${JSON.stringify(text)}\n`;
}

/** Fields the story had keep their order; new ones go where FIELD_ORDER puts them. */
function keyOrder(story: RawStory, oldKeys: readonly string[] = []): string[] {
  const rank = (key: string) => (FIELD_ORDER.includes(key) ? FIELD_ORDER.indexOf(key) : 99);
  const order = oldKeys.filter((key) => key in story && key !== "id");
  const added = Object.keys(story)
    .filter((key) => !order.includes(key) && key !== "id")
    .sort((a, b) => rank(a) - rank(b));
  for (const key of added) {
    const later = order.findIndex((other) => rank(other) > rank(key));
    order.splice(later === -1 ? order.length : later, 0, key);
  }
  return ["id", ...order];
}

/** One story as YAML text, starting with `- id:`. */
export function render(story: RawStory, idComment = "", oldKeys: readonly string[] = []): string {
  const out: string[] = [];
  for (const key of keyOrder(story, oldKeys)) {
    const value = story[key];
    if (key === "id") {
      out.push(`- id: ${inline(String(value))}${idComment ? `  ${idComment}` : ""}\n`);
    } else if (key === "starts_at" && Array.isArray(value)) {
      out.push("  starts_at:\n");
      for (const entry of value as Record<string, string>[]) {
        // An entry is `url`, or `repo` with an optional `path`.
        (["url", "repo", "path"] as const)
          .filter((field) => field in entry)
          .forEach((field, n) => out.push(scalar(entry[field], `    ${n === 0 ? "- " : "  "}${field}: `, 8)));
      }
    } else if (key === "done_when" && Array.isArray(value)) {
      out.push("  done_when:\n", ...value.map((item: string) => scalar(item, "    - ", 6)));
    } else if (key === "jira" && Array.isArray(value)) {
      out.push(`  jira: [${value.join(", ")}]\n`);
    } else if (typeof value === "string") {
      out.push(scalar(value, `  ${key}: `, 4));
    } else {
      throw new Error(`could not write field ${key} of story ${String(story.id)} as YAML`);
    }
  }
  const text = out.join("");
  if (!isDeepStrictEqual(load(text), [story])) {
    throw new Error(`could not write story ${String(story.id)} as YAML`);
  }
  return text;
}

/** The story the browser sent, with empty fields and default values left out. */
export function clean(raw: RawStory): RawStory {
  const story: RawStory = {};
  for (const [key, original] of Object.entries(raw)) {
    let value = typeof original === "string" ? original.trim() : original;
    if (key === "starts_at" && Array.isArray(value)) {
      value = value
        .filter((entry): entry is Record<string, unknown> => typeof entry === "object" && entry !== null)
        .filter((entry) => Object.values(entry).some((field) => String(field).trim()))
        .map((entry) =>
          Object.fromEntries(
            Object.entries(entry).flatMap(([field, text]) =>
              typeof text === "string" && text.trim() ? [[field, text.trim()]] : [],
            ),
          ),
        );
    } else if ((key === "done_when" || key === "jira") && Array.isArray(value)) {
      value = value.flatMap((item) => (typeof item === "string" && item.trim() ? [item.trim()] : []));
    }
    if (value === "" || value === null || value === undefined) continue;
    if (Array.isArray(value) && value.length === 0) continue;
    if (DEFAULTS[key] === value) continue;
    story[key] = value;
  }
  return story;
}

/** The comment after a story's `id`, such as `# US-A`. */
export function idComment(entry: Block): string {
  return entry.body.split("\n", 1)[0].match(ID_COMMENT)?.[1] ?? "";
}

// --- Changing a file --------------------------------------------------------

export function findStory(files: Record<string, StoryFile>, id: string): { file: string; index: number } | null {
  for (const [file, { blocks }] of Object.entries(files)) {
    const index = blocks.findIndex((entry) => entry.story.id === id);
    if (index !== -1) return { file, index };
  }
  return null;
}

export function appendBlock(file: StoryFile, body: string): void {
  if (!file.blocks.length) {
    // An empty story file may be written as `[]`; the first story replaces that.
    file.header = file.header.replace(/^\[\]\s*$/m, "");
    if (file.header && !file.header.endsWith("\n")) file.header += "\n";
  }
  const last = file.blocks.at(-1);
  if (last && !last.tail.replace(/^\n+|\n+$/g, "")) last.tail = "\n";
  file.blocks.push(block(body, ""));
}

export function removeBlock(file: StoryFile, index: number): void {
  const [gone] = file.blocks.splice(index, 1);
  const comments = lines(gone.tail).filter((line) => line.startsWith("#")).join("");
  if (!comments) return;
  // A comment after a removed story stays, after the story before it.
  if (index > 0) {
    const before = file.blocks[index - 1];
    before.tail = `${before.tail.replace(/\n+$/, "")}\n\n${comments}\n`;
  } else {
    file.header = `${file.header.replace(/\n+$/, "")}${file.header.trim() ? "\n\n" : ""}${comments}\n`;
  }
}
