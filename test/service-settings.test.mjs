import test from 'node:test';
import assert from 'node:assert/strict';
import { editServices, modelSlot, putProfile, removeProfile, selectedProfile, serviceConfig, sessionServices } from '../service-settings.js';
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
  const match = () => chooseStudySource({ jevProvider: 'jev', jevKey: 'jev-key', jevModel: 'jev-pinned' }, 'Un passaggio', ['Perché?']);
  assert.equal(await match(), 0);
  answer.choice = 'none';
  assert.equal(await match(), -1);
  answer = { ...answer, choice: 'q0', confidence: 0.11 };
  assert.equal(await match(), -1);
  answer = {};
  await assert.rejects(match(), /illeggibile/);
});

test('a 2.6 Jev assignment stays on TypeSafe; switching suggestion services keeps each task’s key, endpoint and model', () => {
  const old = {
    keys: ['fal-text', 'fal-audio', 'fal-judge', 'direct', 'router'].map(id => ({
      id, name: id, key: `key:${id}`, provider: id.startsWith('fal-') ? 'fal' : id === 'direct' ? 'jev' : 'openrouter',
    })),
    selections: { voice: {}, assistant: { fal: 'fal-text' }, asr: { fal: 'fal-audio' }, jev: { jev: 'direct' } },
    voiceProvider: 'gemini', assistantProvider: 'fal', asrProvider: 'fal', voiceModels: {}, assistantModels: { fal: 'saved-chat' },
    asrModels: { fal: 'fal-ai/wizper' }, jevEnabled: true, jevModel: 'jev-pinned', jevSources: ['notebook:mio'],
  };
  const config = serviceConfig({ services: old });
  const active = () => sessionServices(config, 'original');
  assert.deepEqual([active().jevProvider, active().jevKey, active().jevModel, active().jevSources], ['jev', 'key:direct', 'jev-pinned', ['notebook:mio']]);
  config.jevProvider = 'fal';
  config.selections.jev.fal = 'fal-judge';
  assert.equal(active().jevModel, 'typesafe/jev-1.13');
  config.jevModels[modelSlot('fal', active().falJev.id)] = 'typesafe/another-version';
  let s = active();
  assert.deepEqual([s.falAssistant.id, s.falAsr.id, s.falJev.id], ['openrouter/router', 'fal-ai/wizper', 'openrouter/router/decisions']);
  assert.deepEqual([s.assistantKey, s.asrKey, s.jevKey], ['key:fal-text', 'key:fal-audio', 'key:fal-judge']);
  assert.deepEqual([s.assistantModel, s.jevModel], ['saved-chat', 'typesafe/another-version']);
  config.jevProvider = 'openrouter';
  s = active();
  assert.deepEqual([s.jevKey, s.jevModel, s.falJev], ['key:router', 'typesafe/jev-1.13', null]);
  config.jevProvider = 'jev';
  assert.equal(active().jevModel, 'jev-pinned');
  config.jevProvider = 'fal';
  removeProfile(config, 'fal-judge');
  assert.equal(active().jevKey, '');
  config.selections.jev.fal = 'direct';
  assert.equal(active().jevKey, '');
  assert.deepEqual(serviceConfig({ services: structuredClone(config) }), config);
});

test('fal and direct OpenRouter Decisions use only the selected host and key, with a bounded typed choice and no chat fallback', async t => {
  const fal = { jevProvider: 'fal', jevKey: 'fal-judge', falJev: 'https://fal.ai/models/openrouter/router/decisions' };
  const router = { jevProvider: 'openrouter', jevKey: 'router-judge', jevModel: 'typesafe/jev-pinned' };
  const auth = ['Key fal-judge', 'Bearer router-judge'];
  const urls = ['https://fal.run/openrouter/router/decisions', 'https://openrouter.ai/api/v1/decisions'];
  const sent = [];
  let answer = { type: 'choice', choice: 'q1', probabilities: { q1: 0.7 } };
  let status = 200;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    sent.push(url);
    const i = urls.indexOf(url);
    assert.notEqual(i, -1);
    assert.equal(init.method, 'POST');
    assert.equal(init.headers.Authorization, auth[i]);
    const body = JSON.parse(init.body);
    assert.equal(body.model, i === 0 ? 'typesafe/jev-1.13' : 'typesafe/jev-pinned');
    assert.deepEqual(Object.keys(body).sort(), ['model', 'questions', 'state']);
    assert.deepEqual(body.state, { passage: 'P'.repeat(3000) });
    assert.equal(body.questions.match.type, 'choice');
    const { none, ...criteria } = body.questions.match.criteria;
    assert.ok(none);
    assert.deepEqual(criteria, { q0: 'A'.repeat(600), q1: 'B', q2: 'C' });
    return Response.json({ answers: { match: answer } }, { status });
  });
  const match = (config, signal) => chooseStudySource(config, 'prefix' + 'P'.repeat(3000), ['A'.repeat(700), 'B', 'C', 'D'], signal);
  assert.equal(await match(fal), 1);
  assert.equal(await match(router), 1);
  answer = { type: 'choice', choice: 'q1', confidence: 0.69, probabilities: { q1: 0.69 } };
  assert.equal(await match(fal), -1);
  answer = { type: 'choice', choice: 'q0' }; // Decisions allows missing scores
  assert.equal(await match(router), -1);
  answer = { type: 'choice', choice: 'none' };
  assert.equal(await match(fal), -1);
  status = 401;
  await assert.rejects(match(fal), /fal.ai.*401/);
  await assert.rejects(match({ ...fal, jevKey: '' }), /chiave/);
  await assert.rejects(match({ ...fal, jevProvider: 'unknown' }), /supportato/);
  await assert.rejects(match(fal, AbortSignal.abort()), { name: 'AbortError' });
  assert.deepEqual(sent, [urls[0], urls[1], urls[0], urls[1], urls[0], urls[0]]);
});

test('the fal and OpenRouter Jev pickers read the public Decisions catalog without any service credential', async t => {
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/models?output_modalities=decisions&input_modalities=text');
    assert.equal(init.method, 'GET');
    assert.deepEqual(init.headers, {});
    return Response.json({ data: [{ id: 'typesafe/jev-1.13', architecture: { output_modalities: ['decisions'] } },
      { id: 'chat-only', architecture: { output_modalities: ['text'] } }] });
  });
  for (const provider of ['fal', 'openrouter']) {
    const models = await listTaskModels('jev', provider, provider + '-key');
    assert.deepEqual(models.map(row => row.id), ['typesafe/jev-1.13']);
  }
  await assert.rejects(listTaskModels('jev', 'unknown', 'unused'), /supportato/);
});
