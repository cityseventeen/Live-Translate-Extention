import test from 'node:test';
import assert from 'node:assert/strict';
import { listAssistantModels } from '../providers.js';

test('OpenAI lists all account IDs, including unknown models and fine-tunes, with one authenticated GET', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/models');
    assert.deepEqual(options.headers, { Authorization: 'Bearer assistant-key' });
    assert.equal(options.method, 'GET');
    assert.equal(options.body, undefined);
    assert.equal(options.redirect, 'error');
    return Response.json({ data: [{ id: 'new-model' }, { id: 'ft:personal' }, { id: 'whisper-1' }, { id: 'new-model' }] });
  });
  const rows = await listAssistantModels('openai', 'assistant-key', new AbortController().signal);
  assert.deepEqual(rows.map(row => row.id), ['ft:personal', 'new-model', 'whisper-1']);
  assert.ok(rows.every(row => !row.unsupported));
  assert.equal(fetch.mock.callCount(), 1);
});

test('Gemini follows page tokens, strips resource prefixes and marks explicitly incompatible models', async t => {
  const pages = [];
  const token = '+page /2?';
  t.mock.method(globalThis, 'fetch', async (address, options) => {
    const url = new URL(address);
    assert.equal(url.origin + url.pathname, 'https://generativelanguage.googleapis.com/v1beta/models');
    assert.equal(url.searchParams.get('pageSize'), '1000');
    assert.deepEqual(options.headers, { 'x-goog-api-key': 'google-key' });
    assert.equal(options.method, 'GET');
    pages.push(url.searchParams.get('pageToken'));
    if (pages.length === 1) return Response.json({
      models: [{ name: 'models/alpha', supportedGenerationMethods: ['generateContent'] }], nextPageToken: token,
    });
    return Response.json({ models: [
      { name: 'models/alpha', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/embed', supportedGenerationMethods: ['embedContent'] },
      { name: 'models/unknown' },
    ] });
  });
  const rows = await listAssistantModels('gemini', 'google-key', new AbortController().signal);
  assert.deepEqual(pages, [null, token]);
  assert.deepEqual(rows, [
    { id: 'alpha', unsupported: false }, { id: 'embed', unsupported: true }, { id: 'unknown', unsupported: false },
  ]);
});

test('a failed page or repeated cursor never yields a partial catalog as a complete list', async t => {
  const first = { models: [{ name: 'models/alpha' }], nextPageToken: 'next' };
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(first));
  const list = () => listAssistantModels('gemini', 'secret', new AbortController().signal);
  await assert.rejects(list, /completare l’elenco/);
  assert.equal(fetch.mock.callCount(), 2);
  fetch.mock.mockImplementationOnce(async () => new Response(null, { status: 403 }), 3);
  await assert.rejects(list, /403.*chiave/);
  assert.equal(fetch.mock.callCount(), 4);
});
