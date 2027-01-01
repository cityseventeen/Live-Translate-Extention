import test from 'node:test';
import assert from 'node:assert/strict';
import { studyArchiveHtml } from '../study-export.js';

test('full HTML export includes each archive regardless of mode, transcript deletion, or note source', () => {
  const dub = { id: 'dub', title: 'Doppiaggio', startedAt: 1, provider: 'gemini', language: 'it' };
  const original = { sessionId: 'orig', title: 'Studio in originale', startedAt: 2, mode: 'original', clock: 'media', time: 12.3, seconds: 5 };
  const analysis = { sessionId: 'deleted-transcript', title: 'Analisi conservata', startedAt: 3, clock: 'session', batch: 1,
    start: 2, end: 8, topic: 'Gli archivi', references: [{ name: 'Zotero', kind: 'tool', quote: 'Usiamo Zotero & altro.', start: 4, end: 8 }] };
  const note = { sourceKey: 'video', clock: 'media', title: 'Video senza cattura', time: 4, onDemand: true,
    youtube: { videoId: 'abcDEFGh123' }, tag: 'Da ricordare', text: 'Rileggi <capitolo>', output: 'Estratto tradotto' };
  const cue = { sessionId: 'dub', clock: 'media', time: 7, input: 'Voce originale', output: 'Voce tradotta' };
  const html = studyArchiveHtml({ sessions: [dub], notes: [note], insights: [analysis],
    questions: [{ ...original, index: 2, question: 'Seconda domanda', answer: 'Dettaglio' },
      { ...original, index: 1, question: 'Prima domanda', answer: 'Risposta <completa>' }],
    cues: [{ ...cue, index: 2, input: 'Ultimo passaggio' }, { ...cue, index: 1 }],
  });
  for (const text of ['Doppiaggio', 'Studio in originale', 'Analisi conservata', 'Video senza cattura', 'Video 00:12',
    'Risposta &lt;completa&gt;', 'Usiamo Zotero &amp; altro.', 'Sessione 00:04–00:08', 'Gli archivi', 'Rileggi &lt;capitolo&gt;',
    'Estratto tradotto', 'Da ricordare', 't=4s', 'Voce originale', 'Voce tradotta', 'Ultimo passaggio']) {
    assert.ok(html.includes(text), text);
  }
  assert.ok(html.indexOf('Prima domanda') < html.indexOf('Seconda domanda'));
  assert.ok(html.indexOf('Voce originale') < html.indexOf('Ultimo passaggio'));
  assert.doesNotMatch(html, /<completa>|<capitolo>|undefined/);
});
