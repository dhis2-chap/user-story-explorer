import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

test('stdio MCP negotiates and exposes searchable stories and preview-first creation', async () => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['--import', 'tsx', 'mcp/server.ts'],
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { PATH: process.env.PATH ?? '', CHAP_STORIES_ALLOW_WRITES: 'false' },
    stderr: 'pipe',
  });
  const client = new Client({ name: 'story-explorer-test', version: '1.0.0' });
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((tool) => tool.name).sort(), ['create_user_story', 'get_story', 'list_readers', 'search_stories']);
    const create = tools.find((tool) => tool.name === 'create_user_story')!;
    assert.equal(create.annotations?.readOnlyHint, false);
    assert.match(create.description!, /preview/i);
    const rejected = await client.callTool({ name: 'create_user_story', arguments: {
      domain: 'modeling',
      story: { id: 'protocol-test-only', reader: 'analyst', goal: 'exercise the protocol', status: 'planned' },
      createPullRequest: true,
    } });
    assert.equal(rejected.isError, true);
    assert.match(JSON.stringify(rejected.content), /Writes are disabled/);
  } finally {
    await client.close();
  }
});
