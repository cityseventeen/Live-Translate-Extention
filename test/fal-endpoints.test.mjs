import test from 'node:test';
import assert from 'node:assert/strict';
import { falEndpointId, falInnerModel, falResult, falRouter, falTextBody, readFalContract } from '../fal-endpoints.js';
import { initFalField } from '../fal-options.js';
import { chooseStudySource, generateText, listTaskModels, resolveFalEndpoint, transcribeStudy } from '../providers.js';
import { modelSlot, putProfile, serviceConfig, sessionServices } from '../service-settings.js';

const string = { type: 'string' };
const object = (properties, required = []) => ({ type: 'object', properties, required });
const ref = name => ({ $ref: `#/components/schemas/${name}` });
const messages = [{ role: 'user', content: 'Prima domanda' }, { role: 'assistant', content: 'Prima risposta' }, { role: 'user', content: 'Perché?' }];

// fal publishes the input on queue submission, but the *result* schema is
// on a different operation. Gallery aliases may use a different path here.
function schema(id, input, output, pathId = id) {
  const json = schema => ({ content: { 'application/json': { schema } } });
  return { info: { 'x-fal-metadata': { endpointId: id } },
    paths: { [`/${pathId}`]: { post: { requestBody: json(ref('Input')), responses: { 200: json(ref('QueueStatus')) } } },
      [`/${pathId}/requests/{request_id}`]: { get: { responses: { 200: json(ref('Output')) } } } },
    components: { schemas: { Input: input, Output: output, QueueStatus: object({ request_id: string }) } } };
}

test('gallery, docs, queue, sync and schema links all identify the same nested fal model', () => {
  const id = 'nvidia/nemotron-3-5-super/text';
  for (const value of [id, `https://fal.ai/models/${id}/`, `https://www.fal.ai/models/${id}/api?platform=js#schema`,
    `fal.ai/models/${id}/playground`, `https://fal.ai/models/${id}/llms.txt`, `https://queue.fal.run/${id}/`,
    `fal.run/${id}`, `https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=${encodeURIComponent(id)}`]) {
    assert.equal(falEndpointId(value), id);
  }
  for (const value of ['', 'just-a-model', 'http://fal.run/a/b', 'https://example.org/a/b', 'example.org/a/b',
    'https://fal.ai/docs', 'https://name@fal.run/a/b', 'https://fal.run:8888/a/b', `https://queue.fal.run/${id}/requests/123/status`]) {
    assert.throws(() => falEndpointId(value), /ID fal.ai/);
  }
});

test('custom text and ASR endpoints discover metadata without credentials, then use their own key, payload and output field', async t => {
  const assistant = 'nvidia/nemotron-3-5-super/text', asr = 'fal-ai/elevenlabs/speech-to-text';
  const specs = {
    [assistant]: schema(assistant, object({ prompt: string, system_prompt: { anyOf: [string, { type: 'null' }] } }, ['prompt']),
      object({ output: string, reasoning: string }), 'fal-ai/nemotron-3-5-super/text'),
    [asr]: schema(asr, object({ audio_url: string }, ['audio_url']), object({ text: string })),
  };
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ url, ...init });
    if (init.method === 'GET') {
      const parsed = new URL(url);
      assert.equal(parsed.origin + parsed.pathname, 'https://fal.ai/api/openapi/queue/openapi.json');
      assert.deepEqual(init.headers, {});
      assert.equal(init.body, undefined);
      assert.equal(init.credentials, 'omit');
      assert.equal(init.redirect, 'error');
      return Response.json(specs[parsed.searchParams.get('endpoint_id')]);
    }
    assert.equal(init.redirect, 'error');
    if (url.endsWith(asr)) return Response.json({ text: '  Trascrizione  ' });
    return Response.json({ output: ' Spiegazione. ', reasoning: 'campo separato' });
  });
  const config = serviceConfig({ assistantProvider: 'fal', assistantModels: { fal: 'saved/router-model' } });
  putProfile(config, { id: 'text', key: 'only-text', name: 'LLM', provider: 'fal' });
  putProfile(config, { id: 'audio', key: 'only-asr', name: 'ASR', provider: 'fal' });
  config.asrProvider = 'fal';
  config.selections.asr.fal = 'audio';
  config.asrModels.fal = 'fal-ai/wizper'; // a 2.5 selection
  assert.equal(sessionServices(config, 'original').falAsr.id, 'fal-ai/wizper');
  const legacy = sessionServices(config, 'original');
  config.falEndpoints = {
    assistant: await resolveFalEndpoint('assistant', `https://fal.ai/models/${assistant}/api`),
    asr: await resolveFalEndpoint('asr', `https://queue.fal.run/${asr}`),
  };
  const saved = sessionServices(structuredClone(config), 'original');
  assert.equal(saved.assistantModel, '');
  assert.equal(legacy.assistantModel, 'saved/router-model');
  assert.equal(legacy.falAssistant.id, falRouter);
  assert.equal(await generateText('fal', saved.assistantKey, saved.assistantModel, 'Spiega.', messages, undefined, saved.falAssistant), 'Spiegazione.');
  assert.equal(await transcribeStudy(saved, [new Int16Array(10)]), 'Trascrizione');
  assert.equal(calls.length, 4); // saved schemas work without any new discovery
  assert.equal(calls[2].url, 'https://fal.run/' + assistant);
  assert.equal(calls[2].headers.Authorization, 'Key only-text');
  const body = JSON.parse(calls[2].body);
  assert.deepEqual(Object.keys(body).sort(), ['prompt', 'system_prompt']);
  assert.equal(body.system_prompt, 'Spiega.');
  assert.match(body.prompt, /Prima risposta[\s\S]+Perché\?/);
  assert.equal(calls[3].url, 'https://fal.run/' + asr);
  assert.equal(calls[3].headers.Authorization, 'Key only-asr');
  const audio = JSON.parse(calls[3].body);
  assert.deepEqual(Object.keys(audio), ['audio_url']);
  assert.match(audio.audio_url, /^data:audio\/wav;base64,UklGR/);
  config.asrProvider = 'auto';
  assert.equal(sessionServices(config, 'original').asrModel, 'fal-ai/whisper');
  assert.equal(sessionServices(config, 'original').asrKey, 'only-text');
});

test('use the endpoint’s model enum and default, keep its override distinct from the router, and preserve instructions on a prompt-only API', async t => {
  const id = 'fal-ai/any-llm', other = 'anthropic/claude-haiku-5.5', fallback = 'google/gemini-3.1-flash-lite';
  const spec = schema(id, object({ prompt: string, model: { type: 'string', enum: [other, fallback], default: fallback } }, ['prompt']),
    object({ response: string }));
  const endpoint = readFalContract('assistant', id, spec);
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected catalog request'); });
  assert.deepEqual(await listTaskModels('assistant', 'fal', 'private', undefined, endpoint), [{ id: other }, { id: fallback }]);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(falInnerModel(endpoint, ''), fallback);
  assert.throws(() => falInnerModel(endpoint, 'not-listed'), /modelli interni/);
  const config = serviceConfig({ assistantProvider: 'fal', assistantModels: { fal: 'saved/router-model' } });
  config.falEndpoints = { assistant: endpoint };
  config.assistantModels[modelSlot('fal', id)] = other;
  assert.equal(sessionServices(config, 'original').assistantModel, other);
  const body = falTextBody(endpoint, other, 'In italiano.', messages);
  assert.equal(body.model, other);
  assert.match(body.prompt, /^In italiano\.[\s\S]*Prima risposta[\s\S]*Perché\?$/);
  assert.equal(falResult(endpoint, { response: ' Sì. ' }), 'Sì.');
  delete config.falEndpoints;
  assert.equal(sessionServices(config, 'original').assistantModel, 'saved/router-model');
});

test('structured chat maps messages and choices; OpenAI passthroughs use their documented Chat and Responses formats', async () => {
  const id = 'team/dialogue';
  const entry = object({ role: { type: 'string', enum: ['assistant', 'user'] }, content: string }, ['role', 'content']);
  const output = object({ choices: { type: 'array', items: object({ message: entry }) } });
  const spec = schema(id, object({ messages: { type: 'array', items: ref('ChatMessage') }, model: string }, ['messages', 'model']), output);
  spec.components.schemas.ChatMessage = entry;
  const endpoint = readFalContract('assistant', id, spec);
  assert.throws(() => falTextBody(endpoint, '', 'Istruzione', messages), /modello interno richiesto/);
  assert.deepEqual(falTextBody(endpoint, 'special', 'Istruzione', messages), {
    model: 'special', messages: [{ role: 'user', content: 'Istruzione\n\nPrima domanda' }, ...messages.slice(1)],
  });
  assert.equal(falResult(endpoint, { choices: [{ message: { content: 'Certo.' } }] }), 'Certo.');
  const passthrough = await resolveFalEndpoint('assistant', 'https://fal.run/openrouter/router/openai/v1/chat/completions');
  assert.deepEqual(falTextBody(passthrough, 'vendor/model', 'Istruzione', messages), {
    model: 'vendor/model', messages: [{ role: 'system', content: 'Istruzione' }, ...messages],
  });
  const responses = await resolveFalEndpoint('assistant', 'https://fal.ai/models/openrouter/router/openai/v1/responses/api');
  assert.deepEqual(falTextBody(responses, 'vendor/model', 'Istruzione', messages), {
    model: 'vendor/model', instructions: 'Istruzione', input: messages, store: false,
  });
  const data = { status: 'completed', output: [{ type: 'reasoning', summary: [] },
    { type: 'message', content: [{ type: 'output_text', text: 'Prima.' }, { type: 'output_text', text: 'Poi.' }] }] };
  assert.equal(falResult(responses, data), 'Prima.\nPoi.');
  assert.throws(() => falResult(responses, { ...data, status: 'incomplete' }), /risposta incompleta/);
});

test('an incompatible endpoint, missing schema or invalid result cannot silently fall back to router or expose a key', async t => {
  const id = 'team/vision', docs = schema(id, object({ prompt: string, image_url: string }, ['prompt', 'image_url']), object({ answer: string }));
  let response = Response.json(docs);
  const fetch = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(new URL(url).hostname, 'fal.ai');
    assert.deepEqual(init.headers, {});
    return response.clone();
  });
  const ask = value => generateText('fal', 'private', '', 'Spiega.', messages, undefined, value);
  await assert.rejects(ask('https://example.com/models/team/vision'), /ID fal.ai/);
  assert.equal(fetch.mock.callCount(), 0);
  await assert.rejects(ask(id), /image_url/);
  await assert.rejects(resolveFalEndpoint('asr', id), /ingresso audio/);
  response = new Response('', { status: 404 });
  await assert.rejects(ask(id), /Schema pubblico.*404/);
  response = Response.json({ paths: {} });
  await assert.rejects(ask(id), /schema pubblico/);
  assert.throws(() => readFalContract('assistant', 'other/model', docs), /altro endpoint/);
  const endpoint = { id, output: 'answer' };
  for (const malformed of [{ answer: {} }, { partial: true, answer: 'unfinished' }, { error: 'failed', answer: '' }]) {
    assert.throws(() => falResult(endpoint, malformed), /risposta incompleta/);
  }
});

test('a delayed schema result cannot replace a newer paste, and checking the same edit for Save shares the lookup', async t => {
  const id = 'team/slow';
  const docs = schema(id, object({ prompt: string }, ['prompt']), object({ text: string }));
  let release;
  const fetch = t.mock.method(globalThis, 'fetch', () => new Promise(resolve => { release = resolve; }));
  const input = new EventTarget(), status = {};
  let selection;
  const widget = initFalField('assistant', input, status, value => { selection = value; }, () => {});
  widget.show(await resolveFalEndpoint('assistant', falRouter));
  input.value = id;
  input.dispatchEvent(new Event('input'));
  const pasted = widget.check(selection), saving = widget.check(selection);
  assert.equal(fetch.mock.callCount(), 1);
  input.value = `https://fal.ai/models/${falRouter}/api`;
  input.dispatchEvent(new Event('input'));
  await widget.check(selection);
  release(Response.json(docs));
  await Promise.all([pasted, saving]);
  assert.equal(input.value, falRouter);
  assert.equal(selection.id, falRouter);
  assert.ok(status.textContent.includes(falRouter));
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(generateText('fal', 'key', '', 'Spiega.', messages, controller.signal, selection), { name: 'AbortError' });
  assert.equal(fetch.mock.callCount(), 1);
});

test('a custom fal Decisions endpoint uses its own state shape and model contract; chat endpoints are rejected before inference', async t => {
  const id = 'team/study-decisions', inner = 'my-jev';
  const spec = schema(id, object({ state: string, questions: object({}), model: { type: 'string', enum: [inner] } }, ['state', 'questions', 'model']),
    object({ answers: object({}) }));
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push(url);
    if (init.method === 'GET') {
      assert.equal(new URL(url).searchParams.get('endpoint_id'), id);
      assert.deepEqual(init.headers, {});
      return Response.json(spec);
    }
    assert.equal(url, `https://fal.run/${id}`);
    assert.equal(init.headers.Authorization, 'Key decisions-only');
    const body = JSON.parse(init.body);
    assert.equal(body.state, 'Passaggio');
    assert.equal(body.model, inner);
    assert.equal(body.questions.match.criteria.q0, 'Domanda');
    return Response.json({ answers: { match: { type: 'choice', choice: 'q0', confidence: 0.95 } } });
  });
  const endpoint = await resolveFalEndpoint('jev', `https://fal.ai/models/${id}/api`);
  assert.deepEqual(await listTaskModels('jev', 'fal', 'unused', undefined, endpoint), [{ id: inner }]);
  const match = model => chooseStudySource({ jevProvider: 'fal', jevKey: 'decisions-only', jevModel: model, falJev: endpoint }, 'Passaggio', ['Domanda']);
  await assert.rejects(match(''), /modello interno richiesto/);
  await assert.rejects(match('chat-model'), /modelli interni ammessi/);
  assert.equal(await match(inner), 0);
  assert.equal(calls.length, 2);
  const chat = schema(id, object({ prompt: string }, ['prompt']), object({ output: string }));
  assert.throws(() => readFalContract('jev', id, chat), /Decisions/);
  const extra = schema(id, object({ state: string, questions: object({}), image_url: string }, ['state', 'questions', 'image_url']), object({ answers: object({}) }));
  assert.throws(() => readFalContract('jev', id, extra), /image_url/);
  assert.throws(() => readFalContract('assistant', id, spec), /per le risposte/);
});
