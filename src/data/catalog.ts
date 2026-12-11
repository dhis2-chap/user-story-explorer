import { isSeq, LineCounter, parseDocument } from "yaml";
import { z } from "zod";
import {
  SOURCE_FILES,
  STORY_FILES,
  type Catalog,
  type CatalogMetadata,
  type Domain,
  type SourceLocation,
  type StoryInput,
} from "./types.ts";

const text = z.string().refine((value) => value.trim().length > 0, "Must be non-empty text");
const identifier = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Must be kebab-case");
const repository = z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/, "Must be owner/repository");
const httpsUrl = z.url().refine((value) => value.startsWith("https://") && !/\s/.test(value), "Must be an HTTPS URL");
const startPoint = z.union([
  z.strictObject({ url: httpsUrl }),
  z.strictObject({ repo: repository, path: text.optional() }),
]);

const storyFields = {
  id: identifier,
  reader: identifier,
  goal: text.refine((value) => !/[.!?]\s+[A-Z]/.test(value.trim()), "Goal must be one sentence"),
  status: z.enum(["current", "planned", "proposed"]),
  need: z.enum(["observed", "plausible"]).default("plausible"),
  importance: z.enum(["primary", "secondary"]).default("secondary"),
  why: text.optional(),
  context: text.optional(),
  notes: text.optional(),
  starts_at: z.array(startPoint).default([]),
  done_when: z.array(text).default([]),
  jira: z.array(z.string().regex(/^[A-Z][A-Z0-9]+-\d+$/, "Must be a Jira issue key")).default([]),
};

function checkStanding(story: StoryInput, context: z.RefinementCtx) {
  if (story.status === "current" && story.importance === "primary") {
    for (const field of ["starts_at", "done_when"] as const) {
      if (story[field].length === 0) {
        context.addIssue({ code: "custom", path: [field], message: `A current, primary story needs ${field}` });
      }
    }
  }
  if ((story.status === "proposed" || story.need === "observed") && !story.notes) {
    context.addIssue({ code: "custom", path: ["notes"], message: "Proposed stories and observed needs require notes" });
  }
}

/** Validate source YAML or an authoring candidate, applying the upstream defaults. */
export const storyInputSchema = z.strictObject({
  ...storyFields,
  // Omission is allowed for secondary stories; an explicitly empty list is not.
  done_when: z.array(text).min(1).optional(),
}).transform((story) => ({ ...story, done_when: story.done_when ?? [] })).superRefine(checkStanding);

const readerFields = {
  key: identifier,
  name: text,
  description: text,
  typical: text.optional(),
  evidence: z.array(text).default([]),
  open: text.optional(),
};
const readerInputSchema = z.strictObject(readerFields);
const sourceSchema = z.strictObject({ file: text, line: z.number().int().positive(), url: httpsUrl });
const metadataSchema = z.strictObject({
  repository,
  ref: text,
  commit: z.string().regex(/^[a-f0-9]{40}$/, "Must be a full Git commit SHA"),
  fetchedAt: z.iso.datetime(),
});
const catalogSchema = z.strictObject({
  schemaVersion: z.literal(1),
  metadata: metadataSchema,
  readers: z.array(z.strictObject({ ...readerFields, source: sourceSchema })).min(1),
  stories: z.array(z.strictObject({
    ...storyFields,
    domain: z.enum(["modeling", "modeling-app", "climate-data", "cross-domain"]),
    source: sourceSchema,
  }).superRefine(checkStanding)).min(1),
});

function sourceLocation(metadata: CatalogMetadata, file: string, line: number): SourceLocation {
  return {
    file,
    line,
    url: `https://github.com/${metadata.repository}/blob/${metadata.commit}/${file}#L${line}`,
  };
}

/** Validate a serialized catalog, including references and provenance. Used by the viewer and synchronization script. */
export function parseCatalog(input: unknown): Catalog {
  const catalog = catalogSchema.parse(input);
  const readers = new Set<string>();
  for (const reader of catalog.readers) {
    if (readers.has(reader.key)) throw new Error(`Duplicate reader key: ${reader.key}`);
    readers.add(reader.key);
    if (reader.source.file !== "readers.yaml") throw new Error(`Invalid source file for reader ${reader.key}`);
  }
  const ids = new Set<string>();
  for (const story of catalog.stories) {
    if (ids.has(story.id)) throw new Error(`Duplicate story id: ${story.id}`);
    ids.add(story.id);
    if (!readers.has(story.reader)) throw new Error(`Story ${story.id} references missing reader: ${story.reader}`);
    if (story.source.file !== `${story.domain}.yaml`) throw new Error(`Source file does not match domain for ${story.id}`);
  }
  for (const entry of [...catalog.readers, ...catalog.stories]) {
    const expected = sourceLocation(catalog.metadata, entry.source.file, entry.source.line).url;
    if (entry.source.url !== expected) throw new Error(`Source URL does not match snapshot: ${entry.source.file}:${entry.source.line}`);
  }
  return catalog;
}

export function validateStory(input: unknown, readerKeys: readonly string[]): StoryInput {
  const story = storyInputSchema.parse(input);
  if (!readerKeys.includes(story.reader)) throw new Error(`Story ${story.id} references missing reader: ${story.reader}`);
  return story;
}

function yamlEntries(file: string, yaml: string): { data: unknown; line: number }[] {
  if (yaml.length > 2_000_000) throw new Error(`${file}: source exceeds 2 MB limit`);
  const lineCounter = new LineCounter();
  const document = parseDocument(yaml, { lineCounter, uniqueKeys: true, strict: true });
  if (document.errors.length) throw new Error(`${file}: ${document.errors.map((error) => error.message).join("; ")}`);
  if (document.warnings.length) throw new Error(`${file}: ${document.warnings.map((warning) => warning.message).join("; ")}`);
  if (!isSeq(document.contents)) throw new Error(`${file}: expected a YAML list`);
  // The source format does not use aliases. Reject them rather than accepting alias expansion.
  const values: unknown[] = document.toJS({ maxAliasCount: 0 });
  return values.map((data, index) => {
    const node = document.contents && isSeq(document.contents) ? document.contents.items[index] : null;
    const offset = node && typeof node === "object" && "range" in node && node.range ? node.range[0] : 0;
    return { data, line: lineCounter.linePos(offset).line };
  });
}

/** Build one coherent catalog from the five files fetched at the same immutable commit. */
export function buildCatalog(files: Record<string, string>, metadata: CatalogMetadata): Catalog {
  const checkedMetadata = metadataSchema.parse(metadata);
  for (const file of SOURCE_FILES) {
    if (typeof files[file] !== "string") throw new Error(`Missing source file: ${file}`);
  }
  const readers = yamlEntries("readers.yaml", files["readers.yaml"]).map(({ data, line }) => {
    try {
      return { ...readerInputSchema.parse(data), source: sourceLocation(checkedMetadata, "readers.yaml", line) };
    } catch (error) {
      throw new Error(`readers.yaml:${line}: ${String(error)}`);
    }
  });
  const readerKeys = readers.map((reader) => reader.key);
  const stories = STORY_FILES.flatMap((file) => yamlEntries(file, files[file]).map(({ data, line }) => {
    try {
      return {
        ...validateStory(data, readerKeys),
        domain: file.replace(/\.yaml$/, "") as Domain,
        source: sourceLocation(checkedMetadata, file, line),
      };
    } catch (error) {
      throw new Error(`${file}:${line}: ${String(error)}`);
    }
  }));
  return parseCatalog({ schemaVersion: 1, metadata: checkedMetadata, readers, stories });
}
