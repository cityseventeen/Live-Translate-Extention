import test from 'node:test';
import assert from 'node:assert/strict';
import { InputPackets, VoicePlayback, heardSlices, wavFile } from '../audio.js';
import { openTranslator, generateText, synthesize } from '../providers.js';
import { defaults, loadSettings } from '../settings.js';

test('replay clips the two boundaries at playback speed and excludes queued speech', () => {
  const buffer = { duration: 10 };
  const history = [
    { buffer, start: 0, rate: 1 }, { buffer, start: 40, rate: 1.25 }, { buffer, start: 48, rate: 1 },
  ];
  assert.deepEqual(heardSlices(history, 44, 7), [
    { buffer, rate: 1, offset: 7, duration: 3 },
    { buffer, rate: 1.25, offset: 0, duration: 5 },
  ]);
  assert.deepEqual(heardSlices(history, 0, 15), []);
});

test('retiming an active dubbed phrase holds or skips only the unheard tail and keeps an accurate replay', () => {
  const node = () => ({ playbackRate: {}, connect() {}, start() {}, stop() {}, disconnect() {} });
  const clock = { currentTime: 4, createBufferSource: node };
  const playback = new VoicePlayback(clock, {}, defaults);
  const first = { duration: 10 }, second = { duration: 4 };
  playback.history = [first, second].map((buffer, i) => ({
    buffer, start: i * 10, rate: 1, duration: buffer.duration, offset: 0, node: node(),
  }));
  const schedule = () => playback.history.map(({ start, offset, duration }) => [start, offset, duration]);
  playback.changeDelay(5, true);
  assert.deepEqual(schedule(), [[0, 0, 4], [9, 4, 6], [15, 0, 4]]);
  clock.currentTime = 10;
  playback.changeDelay(-3, true);
  assert.deepEqual(schedule(), [[0, 0, 4], [9, 4, 1], [10, 8, 2], [12, 0, 4]]);
  assert.equal(playback.next, 16);
  assert.deepEqual(heardSlices(playback.history, 12, 15).map(({ offset, duration }) => [offset, duration]), [[0, 4], [4, 1], [8, 2]]);
});

test('native worklet blocks produce mono 16 kHz WAV, including a short tail on pause', async () => {
  const input = new InputPackets(48000);
  const packets = [];
  input.push(new Float32Array(7200).fill(0.5), (pcm, voiced) => {
    assert.equal(voiced, true);
    packets.push(pcm);
  });
  input.flush(pcm => packets.push(pcm));
  assert.deepEqual(packets.map(p => p.length), [1600, 800]);
  const wav = new DataView(await wavFile(packets).arrayBuffer());
  assert.equal(wav.getUint32(24, true), 16000);
  assert.equal(wav.getUint32(40, true), 4800);
  assert.equal(wav.getInt16(44, true), 16384);
});

const mark = index => ({ epoch: 'test', clock: 'media', time: 90 + index, at: index, rate: 1 });
function sink() {
  const cues = [], spoken = [];
  return {
    cues, spoken, anchor: () => mark(50),
    ready() {}, reconnecting() {}, fail(error) { assert.fail(error); },
    cue(anchor) {
      const item = { anchor };
      cues.push(item);
      return {
        anchor,
        text(role, fragment, end) { item[role] = (item[role] || '') + fragment; if (end) item.end = end; },
        voice(bytes, rate, offset) { spoken.push({ anchor, bytes: bytes.length, rate, offset }); },
      };
    },
  };
}

test('Gemini times text and PCM against captured speech, including audio held during setup', t => {
  let ws;
  class Socket {
    static OPEN = 1;
    constructor() { this.sent = []; this.readyState = 1; ws = this; }
    send(data) { this.sent.push(JSON.parse(data)); }
    close() {}
    message(data) { this.onmessage({ data: JSON.stringify(data) }); }
  }
  const original = globalThis.WebSocket;
  globalThis.WebSocket = Socket;
  t.after(() => { globalThis.WebSocket = original; });
  const output = sink();
  const translator = openTranslator({ ...defaults, apiKey: 'google-test-key' }, output);
  const first = mark(2);
  translator.push(new Int16Array(1600), false, mark(1));
  translator.push(new Int16Array(1600), true, first);
  ws.onopen();
  ws.message({ setupComplete: {} });
  assert.equal(ws.sent[0].setup.generationConfig.translationConfig.targetLanguageCode, defaults.targetLanguageCode);
  assert.equal(ws.sent.length, 3);
  ws.message({ serverContent: { inputTranscription: { text: 'Source' }, outputTranscription: { text: 'Voce' },
    modelTurn: { parts: [{ inlineData: { data: 'AAAAAA==', mimeType: 'audio/pcm;rate=24000' } }] } } });
  translator.push(new Int16Array(1600), true, mark(10));
  ws.message({ serverContent: { inputTranscription: { text: 'More' } } });
  const drained = translator.finishInput();
  assert.equal(ws.sent.at(-1).realtimeInput.audioStreamEnd, true);
  ws.message({ serverContent: { turnComplete: true } });
  assert.deepEqual(output.cues, [{ anchor: first, input: 'Source', output: 'Voce' }, { anchor: mark(10), input: 'More', end: 100 }]);
  assert.deepEqual(output.spoken, [{ anchor: first, bytes: 4, rate: 24000, offset: 0 }]);
  return drained;
});

test('new settings default to Italian and existing Google-only settings retain their language', async t => {
  const previous = globalThis.chrome;
  t.after(() => {
    if (previous) globalThis.chrome = previous;
    else delete globalThis.chrome;
  });
  let saved = {};
  globalThis.chrome = { storage: { local: { get: async fallback => ({ ...fallback, ...saved }) } } };
  assert.equal((await loadSettings()).targetLanguageCode, 'it');
  saved = { apiKey: 'legacy' };
  assert.equal((await loadSettings()).targetLanguageCode, 'vi');
  saved.targetLanguageCode = 'pt-BR';
  assert.equal((await loadSettings()).targetLanguageCode, 'pt-BR');
});

test('OpenAI releases parallel chunks in source order and never sends a silent chunk', async t => {
  const transcriptions = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer voice-key');
    if (url.endsWith('/transcriptions')) {
      assert.equal(options.body.get('file').type, 'audio/wav');
      return new Promise(resolve => transcriptions.push(content => resolve(Response.json({ text: content }))));
    }
    const body = JSON.parse(options.body);
    if (url.endsWith('/completions')) return Response.json({ choices: [{ message: { content: 'Translated: ' + body.messages[1].content } }] });
    assert.equal(body.response_format, 'pcm');
    return new Response(new Uint8Array(16));
  });
  const output = sink();
  const translator = openTranslator({ ...defaults, provider: 'openai', openaiKey: 'voice-key' }, output);
  const packet = new Int16Array(1600);
  translator.push(packet, false, mark(0));
  translator.flush();
  for (const start of [1, 6]) {
    translator.push(packet, true, mark(start));
    translator.flush();
  }
  assert.equal(transcriptions.length, 2);
  transcriptions[1]('second');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(output.spoken, []);
  transcriptions[0]('first');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(output.cues.map(cue => [cue.anchor.time, cue.input, cue.end]), [[91, 'first', 91.1], [96, 'second', 96.1]]);
  assert.deepEqual(output.spoken.map(voice => voice.anchor.time), [91, 96]);
  translator.close();
});

test('Gemini assistant uses its own key; voice uses the translation key and PCM rate', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, key: options.headers['x-goog-api-key'], data: JSON.parse(options.body) });
    const part = url.includes('tts') ? { inlineData: { data: 'AAAAAA==', mimeType: 'audio/L16;rate=22050' } } : { text: 'Una spiegazione.' };
    return Response.json({ candidates: [{ content: { parts: [part] } }] });
  });
  const signal = new AbortController().signal;
  const answer = await generateText('gemini', 'study-key', 'my-model', 'Explain.', [{ role: 'user', content: 'Why?' }], signal);
  const voice = await synthesize({ ...defaults, apiKey: 'voice-key' }, answer, signal);
  assert.deepEqual(calls.map(call => call.key), ['study-key', 'voice-key']);
  assert.ok(calls[0].url.endsWith('my-model:generateContent'));
  assert.equal(calls[0].data.contents[0].parts[0].text, 'Why?');
  assert.equal(voice.rate, 22050);
  assert.equal(voice.bytes.length, 4);
});

test('stopping flushes a short unfinished passage to text without ordering another TTS', async t => {
  const paths = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    paths.push(new URL(url).pathname);
    if (url.endsWith('/transcriptions')) {
      assert.equal(options.body.get('file').size, 44 + 4000 * 2);
      return Response.json({ text: 'Final word.' });
    }
    return Response.json({ choices: [{ message: { content: 'Ultima parola.' } }] });
  });
  const output = sink();
  const translator = openTranslator({ ...defaults, provider: 'openai', openaiKey: 'test' }, output);
  translator.push(new Int16Array(960), true, mark(5));
  await translator.finishInput();
  assert.deepEqual(paths, ['/v1/audio/transcriptions', '/v1/chat/completions']);
  assert.equal(output.cues[0].output, 'Ultima parola.');
  assert.equal(output.spoken.length, 0);
  translator.close();
});
