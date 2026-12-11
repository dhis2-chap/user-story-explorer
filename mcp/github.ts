import { buildCatalog } from '../src/data/catalog.ts';
import type { Catalog } from '../src/data/types.ts';

export const REPOSITORY = 'dhis2-chap/user-stories';
export const SOURCE_FILES = ['readers.yaml', 'modeling.yaml', 'modeling-app.yaml', 'climate-data.yaml', 'cross-domain.yaml'] as const;
export type SourceSnapshot = { catalog: Catalog; files: Record<string, string>; blobs: Record<string, string> };
export type Fetcher = typeof fetch;

/** GitHub is deliberately fixed: tokens and writes cannot be redirected by a tool argument. */
export class GitHubRepository {
  constructor(private readonly token?: string, private readonly fetcher: Fetcher = fetch) {}

  async request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
    const response = await this.fetcher(`https://api.github.com/repos/${REPOSITORY}/${path}`, {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(20_000),
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'chap-user-story-explorer',
        ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) {
      // Never return response bodies, request headers, or credentials through MCP errors.
      throw new Error(`GitHub ${method} failed (${response.status}) for ${path.split('?')[0]}. No automatic retry was attempted.`);
    }
    return response.json() as Promise<T>;
  }

  async load(): Promise<SourceSnapshot> {
    const commit = await this.request<{ sha: string }>('commits/main');
    if (!/^[0-9a-f]{40}$/.test(commit.sha)) throw new Error('GitHub returned an invalid source commit.');
    const entries = await Promise.all(SOURCE_FILES.map(async (file) => {
      const blob = await this.request<{ content: string; encoding: string; sha: string }>(`contents/${file}?ref=${commit.sha}`);
      if (blob.encoding !== 'base64' || typeof blob.content !== 'string' || !/^[0-9a-f]{40}$/.test(blob.sha)) {
        throw new Error(`GitHub returned invalid content for ${file}.`);
      }
      return { file, text: Buffer.from(blob.content, 'base64').toString('utf8'), sha: blob.sha };
    }));
    const files = Object.fromEntries(entries.map((entry) => [entry.file, entry.text]));
    const blobs = Object.fromEntries(entries.map((entry) => [entry.file, entry.sha]));
    const catalog = buildCatalog(files, { repository: REPOSITORY, ref: 'main', commit: commit.sha, fetchedAt: new Date().toISOString() });
    return { catalog, files, blobs };
  }

  async createProposal(input: { branch: string; baseCommit: string; file: string; blob: string; content: string; id: string; yaml: string }) {
    let stage = 'creating the branch';
    try {
      await this.request('git/refs', 'POST', { ref: `refs/heads/${input.branch}`, sha: input.baseCommit });
      stage = 'committing the story';
      await this.request(`contents/${input.file}`, 'PUT', {
        message: `docs: add user story ${input.id}`,
        branch: input.branch,
        sha: input.blob,
        content: Buffer.from(input.content).toString('base64'),
      });
      stage = 'opening the pull request';
      const pull = await this.request<{ html_url: string; number: number }>('pulls', 'POST', {
        title: `Add user story: ${input.id}`,
        head: input.branch,
        base: 'main',
        body: `Adds a user story to \`${input.file}\`.\n\nThe YAML was previewed through the user-story MCP against source commit \`${input.baseCommit}\`. The upstream story checks should run before merge.\n\n\`\`\`yaml\n${input.yaml}\`\`\`\n`,
      });
      if (typeof pull.html_url !== 'string' || !pull.html_url.startsWith(`https://github.com/${REPOSITORY}/pull/`)) throw new Error('Invalid pull-request response.');
      return { url: pull.html_url, number: pull.number, branch: input.branch };
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Unknown error';
      throw new Error(`Stopped while ${stage}. Branch ${input.branch} may exist; inspect it before retrying. ${reason}`);
    }
  }
}
