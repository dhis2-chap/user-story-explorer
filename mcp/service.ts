import { createHash, randomUUID } from 'node:crypto';
import { isSeq, parseDocument, stringify } from 'yaml';
import { z } from 'zod';
import { buildCatalog, storyInputSchema, validateStory } from '../src/data/catalog.ts';
import type { Catalog } from '../src/data/types.ts';
import type { SourceSnapshot } from './github.ts';

export const searchSchema = z.object({
  query: z.string().max(300).default(''),
  reader: z.string().optional(),
  domain: z.enum(['modeling', 'modeling-app', 'climate-data', 'cross-domain']).optional(),
  status: z.enum(['current', 'planned', 'proposed']).optional(),
  need: z.enum(['observed', 'plausible']).optional(),
  importance: z.enum(['primary', 'secondary']).optional(),
  limit: z.number().int().min(1).max(100).default(20),
});
export type SearchInput = z.input<typeof searchSchema>;

export const createSchema = z.object({
  domain: z.enum(['modeling', 'modeling-app', 'climate-data', 'cross-domain']),
  story: storyInputSchema,
  createPullRequest: z.boolean().default(false),
  previewToken: z.string().optional(),
});
export type CreateInput = z.input<typeof createSchema>;

type Repository = {
  load(): Promise<SourceSnapshot>;
  createProposal(input: { branch: string; baseCommit: string; file: string; blob: string; content: string; id: string; yaml: string }): Promise<{ url: string; number: number; branch: string }>;
};

const INTERPRETATION = 'Current means intended support, not verified software or documentation coverage. Plausible needs are assumptions. Proposed stories may be wrong. Cite each story id and source URL.';

export function searchCatalog(catalog: Catalog, input: SearchInput) {
  const filters = searchSchema.parse(input);
  const terms = filters.query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const readers = new Map(catalog.readers.map((reader) => [reader.key, reader.name]));
  const matches = catalog.stories.filter((story) => {
    if (filters.reader && story.reader !== filters.reader) return false;
    if (filters.domain && story.domain !== filters.domain) return false;
    if (filters.status && story.status !== filters.status) return false;
    if (filters.need && story.need !== filters.need) return false;
    if (filters.importance && story.importance !== filters.importance) return false;
    const text = [story.id, story.goal, story.reader, readers.get(story.reader), story.why, story.context, story.notes, ...story.done_when, ...story.jira].join(' ').toLocaleLowerCase();
    return terms.every((term) => text.includes(term));
  });
  return { total: matches.length, stories: matches.slice(0, filters.limit), truncated: matches.length > filters.limit };
}

export class StoryService {
  private cache?: { catalog: Catalog; checkedAt: number; mode: 'upstream' | 'bundled-fallback' };
  private previews = new Map<string, { digest: string; commit: string; expires: number }>();

  constructor(
    private readonly repository: Repository,
    private readonly fallback: Catalog,
    private readonly writesEnabled = false,
    private readonly now: () => number = Date.now,
  ) {}

  private async read() {
    if (!this.cache || this.now() - this.cache.checkedAt > 60_000) {
      try {
        const { catalog } = await this.repository.load();
        this.cache = { catalog, checkedAt: this.now(), mode: 'upstream' };
      } catch {
        this.cache = { catalog: this.fallback, checkedAt: this.now(), mode: 'bundled-fallback' };
      }
    }
    return {
      catalog: this.cache.catalog,
      provenance: {
        ...this.cache.catalog.metadata,
        mode: this.cache.mode,
        ...(this.cache.mode === 'bundled-fallback' ? { warning: 'Could not refresh GitHub. Results use the bundled snapshot; check its commit and fetchedAt before relying on freshness.' } : {}),
      },
    };
  }

  async search(input: SearchInput) {
    const { catalog, provenance } = await this.read();
    return { ...searchCatalog(catalog, input), provenance, interpretation: INTERPRETATION };
  }

  async get(id: string) {
    const { catalog, provenance } = await this.read();
    const story = catalog.stories.find((item) => item.id === id);
    if (!story) throw new Error(`No story with id ${id} in source commit ${catalog.metadata.commit}.`);
    return { story, reader: catalog.readers.find((reader) => reader.key === story.reader), provenance, interpretation: INTERPRETATION };
  }

  async readers() {
    const { catalog, provenance } = await this.read();
    return {
      readers: catalog.readers.map((reader) => ({ ...reader, storyCount: catalog.stories.filter((story) => story.reader === reader.key).length })),
      provenance,
    };
  }

  async create(input: CreateInput) {
    // MCP schema validation already normalizes omitted outcomes to []. Treat that
    // normalized form as omission when validating a second time.
    const { done_when: inputOutcomes, ...inputRest } = input.story;
    const args = createSchema.parse({ ...input, story: inputOutcomes?.length ? input.story : inputRest });
    if (args.createPullRequest && !this.writesEnabled) {
      throw new Error('Writes are disabled. A maintainer must configure CHAP_STORIES_ALLOW_WRITES=true and a scoped GITHUB_TOKEN. Previewing needs no token.');
    }
    // No fallback: proposals always validate against the complete, fresh source.
    const snapshot = await this.repository.load();
    const { done_when: outcomes, ...rest } = args.story;
    const story = validateStory(outcomes.length ? args.story : rest, snapshot.catalog.readers.map((reader) => reader.key));
    if (snapshot.catalog.stories.some((item) => item.id === story.id)) throw new Error(`Story id ${story.id} already exists. Create never overwrites an existing story.`);
    const file = `${args.domain}.yaml`;
    const { done_when: serializedOutcomes, ...serializedRest } = story;
    const candidate = serializedOutcomes.length ? story : serializedRest;
    const yaml = stringify([candidate], { lineWidth: 100 });
    const source = snapshot.files[file];
    const document = parseDocument(source);
    if (!isSeq(document.contents)) throw new Error(`${file} must contain a YAML sequence.`);
    let content: string;
    if (document.contents.flow || document.contents.items.length === 0) {
      // Concatenating a block item after [] or [ ... ] creates invalid YAML.
      // The YAML document editor retains existing comments and sequence values.
      document.add(candidate);
      content = document.toString({ lineWidth: 100 });
    } else {
      // Preserve the established block-style source byte-for-byte before the append.
      content = `${source.trimEnd()}\n\n${yaml}`;
    }
    // Validate the full proposed catalog before producing a preview or touching GitHub.
    buildCatalog({ ...snapshot.files, [file]: content }, snapshot.catalog.metadata);
    const digest = createHash('sha256').update(file).update('\n').update(yaml).digest('hex');
    const commit = snapshot.catalog.metadata.commit;
    for (const [token, preview] of this.previews) if (preview.expires < this.now()) this.previews.delete(token);

    if (!args.createPullRequest) {
      const previewToken = randomUUID();
      this.previews.set(previewToken, { digest, commit, expires: this.now() + 15 * 60_000 });
      return {
        mode: 'preview', file, yaml, sourceCommit: commit, previewToken,
        expiresInMinutes: 15,
        writesEnabled: this.writesEnabled,
        nextStep: 'Show this exact YAML to the user and obtain their go-ahead before calling again with the same story, previewToken and createPullRequest=true. Confirm this id has never been used for a deleted story. Keep private information out of this public repository. Primary importance must be explicitly requested by the user.',
      };
    }
    const preview = args.previewToken ? this.previews.get(args.previewToken) : undefined;
    if (!preview || preview.digest !== digest || preview.commit !== commit) {
      throw new Error('A matching, unexpired preview is required, and main must be unchanged. Preview this story again and show the new YAML before requesting a pull request.');
    }
    // Consume before writing: a partial network failure must be inspected, never replayed blindly.
    this.previews.delete(args.previewToken!);
    const branch = `story-explorer/${story.id}-${digest.slice(0, 10)}`;
    const result = await this.repository.createProposal({ branch, baseCommit: commit, file, blob: snapshot.blobs[file], content, id: story.id, yaml });
    this.cache = undefined;
    return { mode: 'pull-request', ...result, sourceCommit: commit, message: 'A proposal branch and pull request were created. Main is unchanged; review the upstream checks before merging.' };
  }
}
