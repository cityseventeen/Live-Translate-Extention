import test from 'node:test';
import assert from 'node:assert/strict';
import { editServices, putProfile, removeProfile, selectedProfile, serviceConfig, sessionServices } from '../service-settings.js';
import { chooseStudySource, generateText, listTaskModels, transcribe } from '../providers.js';

test('legacy voice/assistant assignments survive migration, including a shared key and old model IDs', () => {
  const config = serviceConfig({ provider: 'openai', apiKey: 'g', openaiKey: 'voice', assistantProvider: 'openai',
    assistantKeys: { openai: 'study', gemini: 'g' }, assistantModels: { openai: 'ft:study', gemini: 'saved' } });
  assert.equal(config.keys.length, 3);
  const study = sessionServices(config, 'original'), dub = sessionServices(config, 'translation');
  assert.equal(study.assistantKey, 'study');
  assert.equal(study.assistantModel, 'ft:study');
  assert.equal(study.asrKey, 'study');
  assert.equal(dub.asrKey, 'voice');
  assert.equal(selectedProfile(config, 'voice', 'gemini').id, selectedProfile(config, 'assistant', 'gemini').id);
  assert.equal(study.jevEnabled, false);
  assert.ok(!JSON.stringify(dub).includes('"g"'));
});

test('same-vendor credentials can be independently assigned, rotated and removed without silent fallback', () => {
  const config = serviceConfig({});
  for (const id of ['one', 'two']) putProfile(config, { id, key: `key-${id}`, provider: 'fal', name: id });
  putProfile(config, { id: 'private', key: 'type-secret', provider: 'jev', name: 'TypeSafe' });
  Object.assign(config, { assistantProvider: 'fal', asrProvider: 'fal' });
  config.selections.asr.fal = 'two';
  assert.equal(sessionServices(config, 'original').jevKey, '');
  config.jevEnabled = true;
  let active = sessionServices(config, 'original');
  assert.deepEqual([active.assistantKey, active.asrKey, active.jevKey], ['key-one', 'key-two', 'type-secret']);
  putProfile(config, { id: 'two', key: 'rotated', provider: 'fal', name: 'Trascrivere' });
  assert.equal(sessionServices(config, 'translation').asrKey, 'rotated');
  removeProfile(config, 'one');
  active = sessionServices(config, 'original');
  assert.equal(active.asrKey, 'rotated');
  assert.equal(active.assistantKey, '');
  config.selections.assistant.fal = 'private';
  assert.equal(sessionServices(config, 'original').assistantKey, '');
});

test('the first profile edit clears legacy key copies atomically and later edits keep the other window’s profile', async t => {
  const saved = { apiKey: 'old', assistantKeys: { gemini: 'old' } };
  const writes = [];
  let lock = Promise.resolve();
  const local = { get: async () => structuredClone(saved), set: async values => { writes.push(values); Object.assign(saved, structuredClone(values)); } };
  const applied = [];
  globalThis.chrome = { storage: { local }, runtime: { sendMessage: async message => { applied.push(message); return { ok: true }; } } };
  Object.defineProperty(navigator, 'locks', { configurable: true, value: { request(name, edit) { lock = lock.then(edit); return lock; } } });
  t.after(() => { delete globalThis.chrome; delete navigator.locks; });
  const add = id => editServices(config => putProfile(config, { id, provider: 'jev', name: id, key: id }));
  await Promise.all([add('new-1'), add('new-2')]);
  assert.equal(writes[0].services.keys.length, 2);
  assert.deepEqual(writes[0].assistantKeys, {});
  assert.equal(saved.apiKey, '');
  assert.equal(saved.targetLanguageCode, 'vi');
  assert.equal(saved.services.keys.length, 3);
  const legacy = selectedProfile(saved.services, 'voice', 'gemini');
  await editServices(config => removeProfile(config, legacy.id));
  assert.ok(!JSON.stringify(saved).includes('"old"'));
  assert.ok(applied.length === 3 && applied.every(message => message.type === 'apply-settings'));
});

test('legacy fal settings keep the default router and its public inner-model catalog; OpenRouter receives only its own key', async t => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests.push({ url, ...init });
    if (url.endsWith('/models')) return Response.json({ data: [{ id: 'anthropic/claude-opus-5.5' },
      { id: 'image-only', architecture: { output_modalities: ['image'] } }] });
    if (url === 'https://fal.run/openrouter/router') return Response.json({ output: 'Da fal' });
    return Response.json({ choices: [{ message: { content: 'Da OpenRouter' } }] });
  });
  const model = 'anthropic/claude-opus-5.5';
  assert.deepEqual((await listTaskModels('assistant', 'fal', 'fal-key')).map(m => m.id), [model]);
  const conversation = [{ role: 'user', content: 'Prima?' }, { role: 'assistant', content: 'Un esempio' }, { role: 'user', content: 'Perché?' }];
  assert.equal(await generateText('fal', 'fal-key', model, 'Spiega.', conversation), 'Da fal');
  assert.equal(await generateText('openrouter', 'router-key', model, 'Spiega.', conversation), 'Da OpenRouter');
  assert.equal(requests[0].url, 'https://openrouter.ai/api/v1/models');
  assert.deepEqual(requests[0].headers, {});
  assert.equal(requests[1].headers.Authorization, 'Key fal-key');
  const fal = JSON.parse(requests[1].body);
  assert.equal(fal.model, model);
  assert.equal(fal.system_prompt, 'Spiega.');
  assert.match(fal.prompt, /Un esempio[\s\S]*Perché\?/);
  assert.equal(requests[2].url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(requests[2].headers.Authorization, 'Bearer router-key');
  assert.deepEqual(JSON.parse(requests[2].body).messages.slice(1), conversation);
});

test('transcription uses its own model catalog and preserves the selected service, key and WAV format', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ url, ...init });
    return Response.json(init.method === 'GET' ? { data: [{ id: 'vendor/asr' }] } : { text: 'Testo' });
  });
  assert.deepEqual(await listTaskModels('asr', 'openrouter', 'asr-key'), [{ id: 'vendor/asr' }]);
  assert.equal(calls[0].url, 'https://openrouter.ai/api/v1/audio/transcriptions/models');
  const pcm = [new Int16Array(8000)];
  assert.equal(await transcribe('openrouter', 'asr-key', pcm, undefined, 'vendor/asr'), 'Testo');
  assert.equal(calls[1].url, 'https://openrouter.ai/api/v1/audio/transcriptions');
  assert.equal(calls[1].headers.Authorization, 'Bearer asr-key');
  assert.equal(calls[1].body.get('model'), 'vendor/asr');
  assert.equal(calls[1].body.get('file').type, 'audio/wav');
  assert.equal(await transcribe('fal', 'fal-asr', pcm, undefined, 'fal-ai/wizper'), 'Testo');
  assert.equal(calls[2].url, 'https://fal.run/fal-ai/wizper');
  assert.equal(calls[2].headers.Authorization, 'Key fal-asr');
  assert.match(JSON.parse(calls[2].body).audio_url, /^data:audio\/wav;base64,UklGR/);
  await assert.rejects(transcribe('fal', 'fal-asr', pcm, undefined, 'invalid'), /ID fal.ai/);
  assert.equal(calls.length, 3);
});

test('Jev uses the selected System One model, accepts no-match/uncertainty and rejects a malformed response', async t => {
  let answer = { type: 'choice', choice: 'q0', confidence: 0.92 };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(init.headers.Authorization, 'Bearer jev-key');
    if (url.endsWith('/models')) return Response.json({ models: [{ name: 'jev-pinned' }] });
    assert.equal(url, 'https://api.typesafe.ai/v1/systemone');
    const body = JSON.parse(init.body);
    assert.equal(body.model, 'jev-pinned');
    assert.deepEqual(body.state, { passage: 'Un passaggio' });
    assert.deepEqual(Object.keys(body.questions.match.criteria), ['none', 'q0']);
    return Response.json({ answers: { match: answer } });
  });
  assert.deepEqual(await listTaskModels('jev', 'jev', 'jev-key'), [{ id: 'jev-pinned' }]);
  const match = () => chooseStudySource('jev-key', 'Un passaggio', ['Perché?'], undefined, 'jev-pinned');
  assert.equal(await match(), 0);
  answer.choice = 'none';
  assert.equal(await match(), -1);
  answer = { ...answer, choice: 'q0', confidence: 0.11 };
  assert.equal(await match(), -1);
  answer = {};
  await assert.rejects(match(), /illeggibile/);
});
