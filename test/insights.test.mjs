import test from 'node:test';
import assert from 'node:assert/strict';
import { INPUT_RATE, RecentAudio } from '../audio.js';
import { defaults, presentationDelay } from '../settings.js';
import { SessionInsights, readFindings } from '../insights.js';
import { openTranslator } from '../providers.js';

test('dubbing delay is isolated; study lead is opt-in and adds to either mode', () => {
  assert.equal(presentationDelay(defaults, 'original'), 0);
  assert.equal(presentationDelay(defaults, 'translation'), 5);
  const ahead = { ...defaults, studyDelaySeconds: 15 };
  assert.equal(presentationDelay(ahead, 'original'), 15);
  assert.equal(presentationDelay(ahead, 'translation'), 20);
});

test('replay and manual analysis exclude future samples and already examined audio, including at double speed', () => {
  const audio = new RecentAudio(3);
  for (let i = 0; i < 4; i++) audio.push(new Int16Array(INPUT_RATE).fill(i + 1), { time: 10 + 2 * i, rate: 2, clock: 'media' }, true);
  const part = audio.passage(15, 2);
  assert.equal(part.start, 12);
  assert.equal(part.end, 15);
  assert.deepEqual([...new Set(part.pcm)], [2, 3]);
  assert.equal(part.pcm.length, INPUT_RATE * 1.5);
  const next = audio.passage(16, 2, part.to);
  assert.equal(next.pcm.length, INPUT_RATE / 2);
  assert.equal(next.pcm[0], 3);
  const afterOptIn = audio.passage(15, 2, 0, 13.5);
  assert.equal(afterOptIn.start, 13.5);
  assert.equal(afterOptIn.pcm.length, INPUT_RATE * 0.75);
  assert.equal(audio.passage(16, 2, next.to), null);
  audio.clear();
  assert.equal(audio.passage(99, 30), null);
});

const text = 'Per il suono usiamo Audacity. Il libro citato è Piccole storie.';
const passages = [{ text, start: 12, end: 24 }];
const real = { name: 'Audacity', kind: 'tool', segment: 0, quote: 'Per il suono usiamo Audacity.' };
const model = refs => JSON.stringify({ topic: 'Registrare una lezione', references: refs });

test('reference evidence must contain the literal name and come from the selected source segment', () => {
  const raw = model([real, real, { ...real, name: 'city' }, { ...real, name: 'Zotero' },
    { ...real, segment: 1 }, { ...real, quote: 'Si dovrebbe provare Audacity.' },
    { name: 'Piccole storie', kind: 'source', segment: 0, quote: 'Il libro citato è Piccole storie.' }]);
  const { references } = readFindings(raw, passages);
  assert.deepEqual(references.map(({ name, start, end }) => [name, start, end]), [['Audacity', 12, 24], ['Piccole storie', 12, 24]]);
  assert.throws(() => readFindings('nessun JSON', passages), /riprovare/);
});

test('automatic analysis starts after consent, works ahead, never publishes a future passage and cancels on seek', async t => {
  const calls = [];
  const finished = Promise.withResolvers();
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer study');
    calls.push(url);
    if (url.endsWith('/transcriptions')) return Response.json({ text });
    return Response.json({ choices: [{ message: { content: model([real]) } }] });
  });
  const s = { id: 's', title: 'Lezione', settings: { assistantProvider: 'openai', assistantKey: 'study', targetLanguageCode: 'it' },
    voice: { currentTime: 0 }, media: { position: 0, visible: 0, epoch: 'e1', paused: false }, original: new RecentAudio(60) };
  const collected = new SessionInsights(s, () => { if (!collected.job && calls.length) finished.resolve(); }, () => {});
  for (let i = 0; i < 20; i++) s.original.push(new Int16Array(INPUT_RATE).fill(20), { time: i, rate: 1, clock: 'media' }, true);
  s.voice.currentTime = s.media.position = 20;
  collected.tick();
  assert.equal(calls.length, 0);
  collected.toggle(true);
  for (let i = 20; i < 35; i++) s.original.push(new Int16Array(INPUT_RATE).fill(30), { time: i, rate: 1, clock: 'media' }, true);
  s.voice.currentTime = s.media.position = 35;
  collected.tick();
  collected.tick();
  await finished.promise;
  assert.equal(calls.length, 2);
  assert.equal(collected.pending[0].start, 20);
  assert.equal(collected.pending[0].end, 35);
  assert.equal(collected.writing, undefined);
  collected.toggle(false);
  assert.equal(collected.state().currentTopic, '');
  s.media.visible = 24;
  collected.tick();
  assert.equal(collected.state().currentTopic, 'Registrare una lezione');
  assert.equal(collected.writing, undefined);
  collected.reset();
  assert.equal(collected.pending.length, 0);
  assert.equal(collected.audioCursor, 0);
  assert.equal(collected.automatic, false);
});

test('turning off automatic analysis aborts an in-flight transcription before extraction', async t => {
  let requestSignal;
  const started = Promise.withResolvers();
  t.mock.method(globalThis, 'fetch', (url, options) => {
    assert.ok(url.endsWith('/transcriptions'));
    requestSignal = options.signal;
    started.resolve();
    return new Promise((resolve, reject) => requestSignal.addEventListener('abort', () => reject(requestSignal.reason)));
  });
  const s = { settings: { assistantProvider: 'openai', assistantKey: 'study' }, voice: { currentTime: 0 },
    media: { position: 0, visible: 0, epoch: 'e' }, original: new RecentAudio(30) };
  const insights = new SessionInsights(s, () => {}, () => {});
  insights.toggle(true);
  s.original.push(new Int16Array(INPUT_RATE), { time: 0, rate: 1, clock: 'media' }, true);
  s.voice.currentTime = s.media.position = 16;
  insights.tick();
  await started.promise;
  insights.toggle(false);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requestSignal.aborted, true);
  assert.equal(insights.state().busy, false);
  assert.deepEqual(insights.pending, []);
});

test('OpenAI plays original PCM rather than leaving a same-language passage muted', async t => {
  const calls = [], voice = [];
  t.mock.method(globalThis, 'fetch', async url => {
    calls.push(url);
    if (url.endsWith('/transcriptions')) return Response.json({ text: 'Buongiorno.' });
    return Response.json({ choices: [{ message: { content: '[SAME_LANGUAGE]' } }] });
  });
  const played = Promise.withResolvers();
  const translator = openTranslator({ ...defaults, provider: 'openai', openaiKey: 'voice' }, {
    ready() {}, fail: error => played.reject(error),
    cue: () => ({ text() {}, voice(bytes, rate) { voice.push([bytes, rate]); played.resolve(); } }),
  });
  const samples = new Int16Array(INPUT_RATE / 2).fill(730);
  translator.push(samples, true, { time: 0, at: 0, rate: 1 });
  translator.flush();
  await played.promise;
  assert.deepEqual(voice[0][0], new Uint8Array(samples.buffer));
  assert.equal(voice[0][1], INPUT_RATE);
  assert.equal(calls.length, 2);
  translator.close();
});
