import { readFile } from 'node:fs/promises';
import { McpServer } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';
import { parseCatalog } from '../src/data/catalog.ts';
import { GitHubRepository } from './github.ts';
import { createSchema, searchSchema, StoryService } from './service.ts';

const snapshot = parseCatalog(JSON.parse(await readFile(new URL('../src/data/catalog.json', import.meta.url), 'utf8')));
const token = process.env.GITHUB_TOKEN;
const service = new StoryService(new GitHubRepository(token), snapshot, process.env.CHAP_STORIES_ALLOW_WRITES === 'true' && Boolean(token));
const server = new McpServer({ name: 'chap-user-stories', version: '0.1.0' });

const readAnnotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };
async function result(action: () => Promise<unknown>) {
  try {
    return { content: [{ type: 'text' as const, text: JSON.stringify(await action(), null, 2) }] };
  } catch (error) {
    return { isError: true, content: [{ type: 'text' as const, text: error instanceof Error ? error.message : 'The operation failed.' }] };
  }
}

server.registerTool('search_stories', {
  title: 'Search Chap user stories',
  description: 'Search the public YAML story catalog by words, reader, domain, status, need and importance. Words use AND matching across goal, reader, outcomes, notes and Jira keys. Returns source commit and a warning when using a bundled fallback. Plausible needs are assumptions; current means intended support, not verified coverage.',
  inputSchema: searchSchema,
  annotations: readAnnotations,
}, (input) => result(() => service.search(input)));

server.registerTool('get_story', {
  title: 'Read a Chap user story',
  description: 'Read one complete story and its reader by stable story id, including outcomes, starting points, evidence notes and source provenance.',
  inputSchema: z.object({ id: z.string().min(1).max(200) }),
  annotations: readAnnotations,
}, ({ id }) => result(() => service.get(id)));

server.registerTool('list_readers', {
  title: 'List story readers',
  description: 'List the reader keys, names, descriptions and story counts from the same catalog used by the explorer.',
  inputSchema: z.object({}),
  annotations: readAnnotations,
}, () => result(() => service.readers()));

server.registerTool('create_user_story', {
  title: 'Preview or propose a new user story',
  description: 'Default is a read-only YAML preview against fresh main. Show that exact preview to the user and obtain their go-ahead before createPullRequest=true. Publishing requires its unexpired previewToken, unchanged inputs and main commit, and server-side write opt-in. Creates a new branch and PR only; never edits main or overwrites stories. Keep need plausible and importance secondary unless the user requests otherwise; never assign primary on your own. Do not reuse deleted ids or publish private information.',
  inputSchema: createSchema,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
}, (input) => result(() => service.create(input)));

await server.connect(new StdioServerTransport());
