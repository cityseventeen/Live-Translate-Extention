import test from 'node:test';
import assert from 'node:assert/strict';
import '../page-transcript.js';
import { INPUT_RATE, RecentAudio, VoicePlayback } from '../audio.js';
import { SessionInsights } from '../insights.js';
import { TranscriptVoice } from '../transcript-voice.js';
import { studyArchiveHtml } from '../study-export.js';
import { studyCandidates } from '../study-sources.js';

const settings = { mode: 'translation', provider: 'openai', targetLanguageCode: 'it', openaiKey: 'voice-key' };
const mark = time => ({ time, at: 20 + time, rate: 1, clock: 'media', epoch: 'e' });

test('reads only timed caption/subtitle tracks on the player and restores the original display mode', () => {
  const rows = [{ startTime: 12, endTime: 15, text: 'Second.' }, { startTime: NaN, text: 'Invalid' },
    { startTime: 3, endTime: 7, text: '<i>First.</i>', getCueAsHTML: () => ({ textContent: 'First.' }) }];
  const track = { kind: 'subtitles', language: 'en', mode: 'disabled', get cues() { return this.mode === 'disabled' ? null : rows; } };
  const metadata = { kind: 'metadata', mode: 'showing', language: 'it', cues: [{ text: 'private metadata' }] };
  const player = { textTracks: [metadata, track], duration: 14, closest: () => null,
    ownerDocument: { location: { hostname: 'example.test' }, querySelectorAll: () => [] } };
  const reader = new PageTranscriptReader();
  const result = reader.read(player, 'video', 'it');
  assert.deepEqual(result.cues, [{ start: 3, end: 7, text: 'First.' }, { start: 12, end: 14, text: 'Second.' }]);
  assert.equal(reader.read(player, 'video', 'it'), result);
  assert.equal(track.mode, 'hidden');
  reader.close();
  assert.equal(track.mode, 'disabled');
  reader.read(player, 'video', 'it');
  track.mode = 'showing'; // the viewer turned captions on while studying
  reader.close();
  assert.equal(track.mode, 'showing');
  player.textTracks = [metadata];
  assert.equal(reader.read(player, 'next-video', 'it'), null);
});

test('page dubbing translates foreign text without ASR, skips past cues, and releases speech at its timestamp only once', async t => {
  const calls = [], rendered = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const body = JSON.parse(init.body);
    assert.equal(init.headers.Authorization, 'Bearer voice-key');
    calls.push(url);
    if (url.endsWith('/audio/speech')) {
      assert.equal(body.input, 'Ciao.');
      return new Response(new Uint8Array(20));
    }
    assert.ok(url.endsWith('/chat/completions'));
    assert.equal(body.messages.at(-1).content, 'Hello.');
    return Response.json({ choices: [{ message: { content: 'Ciao.' } }] });
  });
  const sink = { fail: assert.fail, cue(anchor) {
    assert.equal(anchor.time, 50); assert.equal(anchor.at, 70);
    return { text: (...args) => rendered.push(args), voice: bytes => rendered.push(bytes.length) };
  } };
  const voice = new TranscriptVoice(settings, sink);
  const transcript = { language: 'en', cues: [{ start: 0, end: 3, text: 'Already past.' }, { start: 50, end: 55, text: 'Hello.' }] };
  voice.tick(transcript, mark(32));
  assert.deepEqual(calls, []);
  voice.tick(transcript, mark(47));
  await new Promise(resolve => setImmediate(resolve));
  voice.tick(transcript, mark(49));
  assert.deepEqual(rendered, []);
  voice.tick(transcript, mark(50));
  voice.tick(transcript, mark(51));
  assert.deepEqual(rendered, [['input', 'Hello.', 55], ['output', 'Ciao.'], 20]);
  assert.equal(calls.length, 2);
  voice.close();
});

test('an Italian caption goes straight to TTS and a source switch aborts it without releasing late speech', async t => {
  let signal;
  t.mock.method(globalThis, 'fetch', (url, init) => {
    assert.ok(url.endsWith('/audio/speech'));
    assert.equal(JSON.parse(init.body).input, 'Già italiano.');
    signal = init.signal;
    return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  });
  const voice = new TranscriptVoice(settings, { cue: assert.fail, fail: assert.fail });
  const transcript = { language: 'it-IT', cues: [{ start: 4, end: 8, text: 'Già italiano.' }] };
  voice.tick(transcript, mark(5));
  voice.close();
  assert.ok(signal.aborted);
  await new Promise(resolve => setImmediate(resolve));
  voice.tick(transcript, mark(6));
});

test('an empty preferred track times out, then becomes the source as soon as it has Italian captions', t => {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const it = { kind: 'captions', language: 'it', mode: 'disabled', cues: [] };
  const en = { kind: 'captions', language: 'en', mode: 'disabled', cues: [{ startTime: 1, endTime: 3, text: 'Welcome' }] };
  const player = { textTracks: [en, it], duration: 45, closest: () => null,
    ownerDocument: { location: { hostname: 'example.test' }, querySelectorAll: () => [] } };
  const reader = new PageTranscriptReader();
  assert.equal(reader.read(player, 'video', 'it').loading, true);
  now += 3000;
  assert.equal(reader.read(player, 'video', 'it').language, 'en');
  it.cues.push({ startTime: 1, endTime: 3, text: 'Benvenuti' });
  assert.equal(reader.read(player, 'video', 'it').cues[0].text, 'Benvenuti');
  reader.close();
  assert.equal(en.mode, 'disabled');
  assert.equal(it.mode, 'disabled');
});

test('timed TTS fits a short playback slot and drops a queued tail that would overrun the next caption', () => {
  const clock = { currentTime: 0,
    createBuffer: (_, length, hz) => ({ duration: length / hz, getChannelData: () => new Float32Array(length) }),
    createBufferSource: () => ({ playbackRate: {}, connect() {}, start() {}, stop() {}, disconnect() {} }) };
  const voice = new VoicePlayback(clock, {}, { replaySeconds: 15 });
  voice.schedule(new Uint8Array(160), 0, 10, 2); // eight seconds of speech for a two-second slot
  assert.equal(voice.history[0].rate, 2);
  clock.currentTime = 1;
  voice.schedule(new Uint8Array(16), 1, 10, 2);
  const [heard, current] = voice.history;
  assert.ok(heard.start + heard.duration / heard.rate <= 1);
  assert.ok(current.start < 1.1);
  assert.ok(voice.next <= 2);
});

test('page overview starts in pause with only the assistant key, sends page text, and cancels on opt-out', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', (url, init) => {
    assert.ok(url.endsWith('/chat/completions'));
    assert.equal(init.headers.Authorization, 'Bearer assistant');
    calls.push({ signal: init.signal, input: JSON.parse(JSON.parse(init.body).messages.at(-1).content) });
    return new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));
  });
  const s = { settings: { assistantProvider: 'openai', assistantKey: 'assistant', asrKey: '', targetLanguageCode: 'it' },
    voice: { currentTime: 0 }, original: new RecentAudio(3), media: { pageKey: 'v', visible: 1, position: 1, paused: true },
    pageTranscript: { key: 'v:track', cues: [{ start: 0, end: 2, text: 'Intro' }, { start: 80, end: 83, text: 'Later' }] } };
  const insights = new SessionInsights(s, () => {}, () => {});
  insights.sourceChanged();
  insights.tick();
  assert.equal(calls.length, 0);
  s.settings.videoOverview = true;
  insights.reconfigure();
  insights.tick();
  assert.deepEqual(calls[0].input, { previousSummary: '', passages: ['Intro', 'Later'] });
  s.settings.videoOverview = false;
  insights.reconfigure();
  await insights.pageWork;
  assert.ok(calls[0].signal.aborted);
  assert.equal(insights.state().overviewStatus, '');
  assert.notEqual(insights.pageDone, s.pageTranscript);
});

test('without a page transcript the overview grows from new audio, and a seek discards unheard summary material', async t => {
  const inputs = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url.endsWith('/audio/transcriptions')) return Response.json({ text: 'Voce originale.' });
    const input = JSON.parse(JSON.parse(init.body).messages.at(-1).content);
    inputs.push(input);
    const findings = { topic: 'Audio', summary: `Sintesi ${inputs.length}`, topics: [{ segment: 0, topic: 'Registrazione' }], references: [] };
    return Response.json({ choices: [{ message: { content: JSON.stringify(findings) } }] });
  });
  const s = { settings: { videoOverview: true, assistantProvider: 'openai', assistantKey: 'assistant', asrKey: 'asr', targetLanguageCode: 'it' },
    voice: { currentTime: 0 }, original: new RecentAudio(40), media: { pageKey: 'video', epoch: 'e', visible: 0, position: 0 } };
  const insights = new SessionInsights(s, () => {}, () => {});
  insights.sourceChanged();
  async function passage() {
    s.original.push(new Int16Array(INPUT_RATE), { time: s.media.position, rate: 1, clock: 'media' }, true);
    s.media.position += 16;
    s.voice.currentTime += 16;
    insights.tick();
    await new Promise(resolve => setImmediate(resolve));
  }
  await passage();
  await passage();
  assert.deepEqual(inputs.map(input => input.previousSummary), ['', 'Sintesi 1']);
  assert.deepEqual(insights.pending.at(-1).topics, [{ text: 'Registrazione', start: 16, end: 17 }]);
  s.original.clear();
  insights.reset();
  await passage();
  assert.equal(inputs.at(-1).previousSummary, '');
});

test('export includes the page synthesis; Jev cannot use a cumulative summary containing a future passage', () => {
  const insight = { sessionId: 's', pageKey: 'video', epoch: 'page', batch: 2, clock: 'media', start: 2, end: 4,
    origin: 'page', summary: 'Zotero <in futuro>', summaryEnd: 95, topic: 'Introduzione', references: [] };
  const archive = { questions: [], notes: [], cues: [], sessions: [], materials: [], insights: [insight] };
  const html = studyArchiveHtml(archive);
  assert.ok(html.includes('Zotero &lt;in futuro&gt;'));
  assert.ok(html.includes('Trascrizione della pagina'));
  assert.deepEqual([...studyCandidates(archive, 's', 5, new Set())].map(row => row.kind), ['topic']);
  assert.ok([...studyCandidates(archive, 's', 96, new Set())].some(row => row.kind === 'summary'));
});
