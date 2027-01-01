import test from 'node:test';
import assert from 'node:assert/strict';
import { RecentAudio, INPUT_RATE } from '../audio.js';
import { loadSettings } from '../settings.js';
import { transcribe, synthesize } from '../providers.js';
import { makeStudyNote, notebookHtml, youtubeSource, youtubeTimestampUrl } from '../study-notes.js';

test('the rolling original audio keeps exactly the last 15 seconds, including silence, across wraparound', () => {
  const history = new RecentAudio(15);
  for (let second = 1; second <= 18; second++) history.push(new Int16Array(INPUT_RATE).fill(second));
  history.push(Int16Array.of(0, 0));
  const audio = history.snapshot();
  assert.equal(audio.length, 15 * INPUT_RATE);
  assert.equal(audio[0], 4);
  assert.deepEqual([...audio.slice(-4)], [18, 18, 0, 0]);
  history.clear();
  assert.equal(history.snapshot().length, 0);
  history.push(Int16Array.of(31));
  assert.deepEqual([...history.snapshot()], [31]);
  assert.equal(audio[0], 4);
});

test('changing the study delay preserves the retained original samples and their absolute analysis cursors', () => {
  const audio = new RecentAudio(2);
  const record = i => audio.push(new Int16Array(INPUT_RATE).fill(i), { time: i, clock: 'media', rate: 1 }, true);
  for (let i = 1; i <= 3; i++) record(i);
  audio.resize(5);
  assert.equal(audio.total, 3 * INPUT_RATE);
  assert.deepEqual([...new Set(audio.snapshot())], [2, 3]);
  record(4);
  const next = audio.passage(4.5, 5, 3 * INPUT_RATE);
  assert.equal(next.start, 4);
  assert.equal(next.end, 4.5);
  assert.deepEqual([...new Set(next.pcm)], [4]);
  audio.resize(1);
  record(5);
  assert.equal(audio.passage(4.5, 5), null);
  assert.deepEqual([...new Set(audio.passage(6, 5).pcm)], [5]);
});

test('storing a provider key never opts into dubbing; an explicitly chosen mode is kept', async t => {
  let saved = {};
  t.after(() => { delete globalThis.chrome; });
  globalThis.chrome = { storage: { local: { get: async defaults => ({ ...defaults, ...saved }) } } };
  assert.equal((await loadSettings()).startMode, 'original');
  saved = { provider: 'openai', openaiKey: 'configured' };
  assert.equal((await loadSettings()).startMode, 'original');
  saved.startMode = 'translation';
  assert.equal((await loadSettings()).startMode, 'translation');
});

test('the original-language assistant transcribes WAV and speaks using its own provider and key', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, { headers, body }) => {
    calls.push(url);
    if (url.includes('googleapis')) {
      assert.equal(headers['x-goog-api-key'], 'assistant');
      const part = JSON.parse(body).contents[0].parts[0].inlineData;
      assert.equal(part.mimeType, 'audio/wav');
      assert.equal(Buffer.from(part.data, 'base64').byteLength, 44 + 2 * INPUT_RATE * 15);
      return Response.json({ candidates: [{ content: { parts: [{ text: 'Buongiorno.' }] } }] });
    }
    assert.equal(headers.Authorization, 'Bearer assistant');
    if (url.endsWith('/transcriptions')) {
      assert.equal(body.get('file').type, 'audio/wav');
      return Response.json({ text: 'Buongiorno.' });
    }
    assert.ok(url.endsWith('/audio/speech'));
    return new Response(new Uint8Array(10));
  });
  const pcm = new Int16Array(INPUT_RATE * 15);
  const signal = new AbortController().signal;
  for (const provider of ['gemini', 'openai']) {
    assert.equal(await transcribe(provider, 'assistant', [pcm], signal), 'Buongiorno.');
  }
  await synthesize({ mode: 'original', provider: 'gemini', assistantProvider: 'openai', assistantKey: 'assistant' }, 'Risposta', signal);
  assert.equal(calls.length, 3);
});

const watch = 'https://www.youtube.com/watch?v=abcDEFGh123&list=PL_course&t=999&extra=unrelated';

test('a recorded YouTube note uses displayed time, groups repeat visits and preserves the playlist in the link', () => {
  const page = { title: 'Una lezione', href: watch, playerKey: 'first', visible: 728.9, seekable: true, onDemand: true };
  const note = makeStudyNote(4, page, { time: 736, sessionId: 'session' });
  assert.equal(note.time, 728.9);
  assert.equal(note.clock, 'media');
  assert.equal(youtubeTimestampUrl(note), 'https://www.youtube.com/watch?v=abcDEFGh123&list=PL_course&t=728s');
  const again = makeStudyNote(7, { ...page, href: 'https://youtu.be/abcDEFGh123', playerKey: 'another' });
  assert.equal(again.sourceKey, note.sourceKey);
  assert.notEqual(again.id, note.id);
  assert.equal(youtubeSource('https://youtube.com.example.org/watch?v=abcDEFGh123'), null);
});

test('a live or session-relative marker remains a note without claiming to reopen a recording', () => {
  const page = { title: 'Diretta', href: watch, playerKey: 'live', visible: 30.4, seekable: false, onDemand: false };
  assert.equal(youtubeTimestampUrl(makeStudyNote(3, page)), null);
  assert.equal(youtubeTimestampUrl(makeStudyNote(3, { ...page, onDemand: true })), null);
  const clock = { time: 12.2, sessionId: 'local', title: 'Solo audio' };
  const note = makeStudyNote(3, null, clock);
  assert.equal(note.clock, 'session');
  assert.equal(note.sourceKey, 'session:local');
  assert.equal(youtubeTimestampUrl(note), null);
  assert.throws(() => makeStudyNote(4, null, null), /Nessun player/);
});

test('HTML export preserves literal notes and original quotes without turning them into markup', () => {
  const note = makeStudyNote(3, { visible: 62, playerKey: 'live', title: 'A & B' });
  Object.assign(note, { tag: 'Da ricordare', text: 'Capitolo <2>', input: '“A & B”' });
  const html = notebookHtml(note.title, [note]);
  assert.match(html, /A &amp; B/);
  assert.match(html, /Video 01:02 · Da ricordare/);
  assert.match(html, /Capitolo &lt;2&gt;/);
  assert.match(html, /Originale: “A &amp; B”/);
  assert.doesNotMatch(html, /href=/);
});
