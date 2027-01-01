import test from 'node:test';
import assert from 'node:assert/strict';
import { shortlist, studyCandidates } from '../study-sources.js';
import { StudySuggestions } from '../study-suggestions.js';
import { studyArchiveHtml } from '../study-export.js';

test('only pertinent excerpts are shortlisted; no answers, future questions, resolved topics or full documents', () => {
  const turn = { sessionId: 'now', clock: 'media', time: 8, index: 1, question: 'Come si usa Zotero?', answer: 'Risposta privata' };
  const sources = {
    questions: [turn, { ...turn, time: 20, index: 2 }, { ...turn, sessionId: 'resolved', resolved: true },
      { ...turn, sessionId: 'generic', question: 'Approfondisci' }, { ...turn, sessionId: 'other', question: 'Perché piove?' }],
    notes: [{ id: 'n', text: 'Bibliografia in Zotero', title: 'Taccuino', time: 5, clock: 'media' }],
    materials: [{ id: 'd', title: 'Appunti.md', text: 'Organizzare fonti con Zotero.\nNon condividere questo paragrafo.' }],
  };
  const candidates = studyCandidates(sources, 'now', 12, new Set());
  const picked = shortlist(candidates, 'Zotero consente di ordinare fonti bibliografiche.');
  assert.deepEqual(picked.map(c => c.kind).sort(), ['document', 'note', 'question']);
  assert.ok(picked.some(c => c.location === 'Estratto 1'));
  assert.doesNotMatch(JSON.stringify(picked), /Non condividere|Risposta privata|resolved|generic|question:now:2/);
  assert.deepEqual(shortlist(candidates, 'La tavola periodica.'), []);
});

test('Jev stays idle without opt-in or sources, waits for visibility, and forgets pending suggestions on seek', () => {
  const session = { voice: { currentTime: 0 }, media: { visible: 0, position: 10, paused: false },
    settings: { jevEnabled: false, jevKey: 'test', jevSources: ['current'] } };
  const suggestions = new StudySuggestions(session, () => {});
  assert.equal(suggestions.state(), null);
  suggestions.start([{ start: 11, end: 12, text: 'Prima' }]);
  assert.equal(suggestions.job, null);
  session.settings.jevEnabled = true;
  session.settings.jevSources = [];
  suggestions.start();
  assert.equal(suggestions.job, null);
  session.settings.jevSources = ['current'];
  suggestions.pending = { id: 'offer', time: 14, clock: 'media', source: { id: 'q1', question: 'Una domanda' } };
  suggestions.tick();
  assert.equal(suggestions.state().item, null);
  session.media.visible = 14;
  suggestions.tick();
  assert.equal(suggestions.state().item.id, 'offer');
  assert.equal(session.media.paused, false);
  suggestions.reset();
  assert.equal(suggestions.state().item, null);
  assert.throws(() => suggestions.getItem('offer'), /non è più disponibile/);
});

test('a written reflection carries its question, visible time and source into the escaped offline archive', () => {
  const html = studyArchiveHtml({ sessions: [], cues: [], insights: [], notes: [], materials: [{ title: 'Test.md', text: '<esempio>' }],
    questions: [{ sessionId: 's', index: 3, title: 'Video', kind: 'reflection', clock: 'media', time: 19,
      question: 'La domanda?', answer: 'Credo <questo>', sourceTitle: '<Dispensa>', sourceLocation: 'Estratto 2' }] });
  assert.match(html, /La domanda\?[\s\S]*Video 00:19 · La mia riflessione · Da: &lt;Dispensa&gt; · Estratto 2[\s\S]*Credo &lt;questo&gt;/);
  assert.match(html, /Test\.md[\s\S]*&lt;esempio&gt;/);
  assert.doesNotMatch(html, /<Dispensa>|undefined/);
});
