import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCatalog } from '../src/data/catalog.ts';
import { GitHubRepository, REPOSITORY } from './github.ts';
import { searchCatalog, StoryService } from './service.ts';

const commit = 'a'.repeat(40);
const metadata = { repository: REPOSITORY, ref: 'main', commit, fetchedAt: '2026-12-11T12:00:00Z' };
const files: Record<string, string> = {
  'readers.yaml': '- key: analyst\n  name: Analyst\n  description: Reads reports\n',
  'modeling.yaml': '- id: read-report\n  reader: analyst\n  goal: read a report\n  status: current\n  need: observed\n  importance: primary\n  notes: Requested in a test\n  starts_at:\n    - url: https://example.org\n  done_when:\n    - I can find the report\n  jira: [TEST-12]\n',
  'modeling-app.yaml': '- id: compare-reports\n  reader: analyst\n  goal: compare reports\n  status: planned\n',
  'climate-data.yaml': '[]\n',
  'cross-domain.yaml': '[]\n',
};
const catalog = buildCatalog(files, metadata);
const snapshot = { catalog, files, blobs: Object.fromEntries(Object.keys(files).map((file) => [file, 'b'.repeat(40)])) };
const draft = { domain: 'modeling' as const, story: { id: 'new-story', reader: 'analyst', goal: 'find the next report', status: 'planned' as const } };
function fixture(writesEnabled = false, now = Date.now) {
  const writes: unknown[] = [];
  let current = snapshot;
  const repo = {
    load: async () => current,
    createProposal: async (input: unknown) => { writes.push(input); return { url: `https://github.com/${REPOSITORY}/pull/1`, number: 1, branch: 'test-branch' }; },
  };
  return { service: new StoryService(repo, catalog, writesEnabled, now), writes, setSnapshot: (next: typeof snapshot) => { current = next; } };
}

test('search combines all words and explicit filters; searches Jira and outcomes', () => {
  assert.equal(searchCatalog(catalog, { query: 'report TEST-12', status: 'current' }).total, 1);
  assert.equal(searchCatalog(catalog, { query: 'find report', need: 'plausible' }).total, 0);
  assert.equal(searchCatalog(catalog, { importance: 'secondary' }).stories[0].id, 'compare-reports');
  assert.equal(searchCatalog(catalog, { query: 'report', limit: 1 }).truncated, true);
});

test('preview validates and returns YAML without calling any write', async () => {
  const { service, writes } = fixture();
  const preview = await service.create(draft);
  assert.equal(preview.mode, 'preview');
  assert.match('yaml' in preview ? (preview.yaml ?? '') : '', /id: new-story/);
  assert.equal(writes.length, 0);
  await assert.rejects(service.create({ ...draft, createPullRequest: true }), /Writes are disabled/);
  assert.equal(writes.length, 0);
});

test('invalid, duplicate and unknown-reader proposals are rejected without writes', async () => {
  const { service, writes } = fixture(true);
  await assert.rejects(service.create({ ...draft, story: { ...draft.story, id: 'read-report' } }), /already exists/);
  await assert.rejects(service.create({ ...draft, story: { ...draft.story, reader: 'not-a-reader' } }));
  await assert.rejects(service.create({ ...draft, story: { ...draft.story, need: 'observed' } }));
  await assert.rejects(service.create({ ...draft, story: { ...draft.story, status: 'current', importance: 'primary' } }));
  assert.equal(writes.length, 0);
});

test('publishing requires preview, rejects changed input, then consumes approved preview', async () => {
  const { service, writes } = fixture(true);
  await assert.rejects(service.create({ ...draft, createPullRequest: true }), /preview is required/);
  const preview = await service.create(draft);
  assert.ok('previewToken' in preview);
  await assert.rejects(service.create({ ...draft, story: { ...draft.story, goal: 'changed goal' }, createPullRequest: true, previewToken: preview.previewToken }), /preview is required/);
  const result = await service.create({ ...draft, createPullRequest: true, previewToken: preview.previewToken });
  assert.equal(result.mode, 'pull-request');
  assert.equal(writes.length, 1);
  const write = writes[0] as { content: string; baseCommit: string; blob: string; branch: string };
  assert.ok(write.content.startsWith(files['modeling.yaml'].trimEnd()));
  assert.equal(write.baseCommit, commit);
  assert.equal(write.blob, 'b'.repeat(40));
  assert.ok(write.branch.startsWith('story-explorer/new-story-'));
  await assert.rejects(service.create({ ...draft, createPullRequest: true, previewToken: preview.previewToken }), /preview is required/);
  assert.equal(writes.length, 1);
});

test('source changes invalidate an earlier preview and never write', async () => {
  const { service, writes, setSnapshot } = fixture(true);
  const preview = await service.create(draft);
  assert.ok('previewToken' in preview);
  setSnapshot({ ...snapshot, catalog: { ...catalog, metadata: { ...metadata, commit: 'c'.repeat(40) } } });
  await assert.rejects(service.create({ ...draft, createPullRequest: true, previewToken: preview.previewToken }), /main must be unchanged/);
  assert.equal(writes.length, 0);
});

test('expired previews cannot authorize a GitHub write', async () => {
  let time = 0;
  const { service, writes } = fixture(true, () => time);
  const preview = await service.create(draft);
  assert.ok('previewToken' in preview);
  time = 15 * 60_000 + 1;
  await assert.rejects(service.create({ ...draft, createPullRequest: true, previewToken: preview.previewToken }), /unexpired preview/);
  assert.equal(writes.length, 0);
});

test('read failure reports bundled provenance; creation never uses fallback', async () => {
  const service = new StoryService({ load: async () => { throw new Error('network unavailable'); }, createProposal: async () => { throw new Error('unexpected write'); } }, catalog, true);
  const read = await service.get('read-report');
  assert.equal(read.provenance.mode, 'bundled-fallback');
  assert.match(read.provenance.warning!, /Could not refresh GitHub/);
  await assert.rejects(service.create(draft), /network unavailable/);
});

test('GitHub reads all content at one SHA and writes only to a proposal branch with blob SHA', async () => {
  const requests: { path: string; method: string; body: Record<string, unknown> }[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const path = url.pathname.split(`/repos/${REPOSITORY}/`)[1];
    requests.push({ path, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : {} });
    if (path === 'commits/main') return Response.json({ sha: commit });
    if (path.startsWith('contents/') && init?.method === 'GET') {
      assert.equal(url.searchParams.get('ref'), commit);
      return Response.json({ content: Buffer.from(files[path.slice(9)]).toString('base64'), encoding: 'base64', sha: 'b'.repeat(40) });
    }
    if (path === 'pulls') return Response.json({ html_url: `https://github.com/${REPOSITORY}/pull/2`, number: 2 });
    return Response.json({});
  };
  const repo = new GitHubRepository('test-token', fetcher);
  const fresh = await repo.load();
  assert.equal(fresh.catalog.stories.length, 2);
  await repo.createProposal({ branch: 'story-explorer/new', baseCommit: commit, file: 'modeling.yaml', blob: 'b'.repeat(40), content: 'example', id: 'new', yaml: 'example' });
  const mutations = requests.filter((request) => request.method !== 'GET');
  assert.deepEqual(mutations.map((request) => request.method), ['POST', 'PUT', 'POST']);
  assert.equal(mutations[0].body.ref, 'refs/heads/story-explorer/new');
  assert.equal(mutations[1].body.branch, 'story-explorer/new');
  assert.equal(mutations[1].body.sha, 'b'.repeat(40));
  assert.equal(mutations[2].body.base, 'main');
});

test('GitHub conflict stops without retry or PR; error never includes response secrets', async () => {
  const methods: string[] = [];
  const fetcher: typeof fetch = async (_input, init) => {
    methods.push(init?.method ?? 'GET');
    return init?.method === 'PUT' ? new Response('secret from response body', { status: 409 }) : Response.json({});
  };
  const repo = new GitHubRepository('secret-token', fetcher);
  await assert.rejects(repo.createProposal({ branch: 'story-explorer/new', baseCommit: commit, file: 'modeling.yaml', blob: 'b'.repeat(40), content: 'example', id: 'new', yaml: 'example' }), (error: Error) => {
    assert.match(error.message, /committing the story/);
    assert.match(error.message, /409/);
    assert.ok(!error.message.includes('secret'));
    return true;
  });
  assert.deepEqual(methods, ['POST', 'PUT']);
});

for (const [label, source] of [
  ['empty', '# Empty domain heading\n[] # Keep inline comment\n# Domain footer\n'],
  ['flow-style', '# Flow domain heading\n[\n  # Existing story comment\n  { id: existing-flow-story, reader: analyst, goal: read a flow report, status: planned }\n] # Keep inline comment\n# Domain footer\n'],
] as const) {
  test(`creation appends to an ${label} domain list and preserves comments and stories`, async () => {
    const { service, writes, setSnapshot } = fixture(true);
    const sourceFiles = { ...files, 'climate-data.yaml': source };
    const sourceCatalog = buildCatalog(sourceFiles, metadata);
    setSnapshot({ ...snapshot, files: sourceFiles, catalog: sourceCatalog });
    const candidate = { ...draft, domain: 'climate-data' as const };
    const preview = await service.create(candidate);
    assert.equal(preview.mode, 'preview');
    assert.equal(writes.length, 0);
    assert.ok('previewToken' in preview);
    await service.create({ ...candidate, createPullRequest: true, previewToken: preview.previewToken });
    const write = writes[0] as { content: string };
    assert.match(write.content, /# Keep inline comment/);
    assert.match(write.content, /# Domain footer/);
    assert.match(write.content, label === 'empty' ? /# Empty domain heading/ : /# Flow domain heading/);
    const updated = buildCatalog({ ...sourceFiles, 'climate-data.yaml': write.content }, metadata);
    assert.equal(updated.stories.length, sourceCatalog.stories.length + 1);
    assert.equal(updated.stories.find((story) => story.id === 'new-story')?.domain, 'climate-data');
    if (label === 'flow-style') {
      assert.match(write.content, /# Existing story comment/);
      assert.equal(updated.stories.find((story) => story.id === 'existing-flow-story')?.goal, 'read a flow report');
    }
  });
}
