import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanServers } from './mcp.ts';

test('cleanServers keeps only the chosen transport fields', () => {
  const both = { name: ' docs ', url: ' https://a.test/mcp ', command: ' npx ', args: ['-y', ''] };
  const [http, stdio] = cleanServers([
    { ...both, transport: 'http' },
    { ...both, transport: 'stdio' },
  ]);
  assert.deepEqual(http, {
    name: 'docs',
    transport: 'http',
    url: 'https://a.test/mcp',
    command: '',
    args: [],
  });
  assert.deepEqual(stdio, {
    name: 'docs',
    transport: 'stdio',
    url: '',
    command: 'npx',
    args: ['-y'],
  });
});
