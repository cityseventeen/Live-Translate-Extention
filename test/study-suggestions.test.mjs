import test from 'node:test';
import assert from 'node:assert/strict';
import { shortlist, sourceChoices, studyCandidates } from '../study-sources.js';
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
  const candidates = [...studyCandidates(sources, 'now', 12, new Set())];
  const picked = shortlist(candidates, 'Zotero consente di ordinare fonti bibliografiche.');
  assert.deepEqual(picked.map(c => c.kind).sort(), ['document', 'note', 'question']);
  assert.ok(picked.some(c => c.location === 'Estratto 1'));
  assert.doesNotMatch(JSON.stringify(picked), /Non condividere|Risposta privata|resolved|generic|question:now:2/);
  assert.deepEqual(shortlist(candidates, 'La tavola periodica.'), []);
});

test('all study sources include saved answers and reflections, both transcript languages, topics, citations and attached note excerpts', () => {
  const turn = { sessionId: 'old', index: 1, title: 'Conversazione', createdAt: 1, clock: 'media', time: 5, question: 'Domanda risolta?', resolved: true, answer: 'Risposta conservata' };
  const reflection = { ...turn, index: 2, kind: 'reflection', answer: 'La mia riflessione' };
  const example = { ...turn, index: 3, kind: 'example', answer: 'Un esempio pratico' };
  const report = { sessionId: 'original', title: 'Lezione', epoch: 'e', batch: 1, topic: 'Argomento del giorno',
    start: 10, end: 14, clock: 'media', references: [{ kind: 'tool', name: 'Zotero', quote: 'Uso Zotero per la bibliografia', start: 11, end: 12 }] };
  const archive = { questions: [turn, reflection, example], answers: [turn, reflection, example], fullArchive: true,
    sessions: [{ id: 'dub', title: 'Video doppiato', startedAt: 12 }],
    notes: [{ id: 'n', sourceKey: 'independent', title: 'Il taccuino', text: 'Annotazione', input: 'Contesto originale', output: 'Contesto tradotto', time: 8 }],
    materials: [{ id: 'm', title: 'dispensa.md', text: 'Testo importato' }], insights: [report],
    cues: [{ sessionId: 'dub', index: 2, clock: 'media', time: 2, endTime: 8, input: 'Original wording', output: 'Parole tradotte' }] };
  const choices = sourceChoices(archive);
  for (const id of ['current', 'answers:old', 'analysis:original', 'notebook:independent', 'document:m', 'transcript:dub']) assert.ok(choices.has(id), id);
  assert.ok(!choices.has('session:old')); // resolved questions do not reopen
  const rows = [...studyCandidates(archive, 'now', 0, new Set())];
  assert.deepEqual(rows.map(row => row.kind).sort(), ['answer', 'reflection', 'example', 'note', 'note', 'note', 'document', 'topic', 'reference', 'transcript', 'translation'].sort());
  const cue = rows.find(row => row.kind === 'translation');
  assert.deepEqual([cue.title, cue.location, cue.excerpt], ['Video doppiato', 'Traduzione · Video 00:02–00:08', 'Parole tradotte']);
  assert.ok(rows.some(row => row.excerpt === 'Contesto tradotto'));
  const ref = rows.find(row => row.kind === 'reference');
  assert.equal(ref.location, 'Strumento · Video 00:11–00:12');
  assert.match(ref.excerpt, /Zotero.*bibliografia/);
  assert.ok(!rows.some(row => row.kind === 'question' || row.question === turn.question));
  const manual = [...studyCandidates({ questions: archive.questions, notes: archive.notes, materials: [] }, 'now', 0, new Set())];
  assert.deepEqual(manual.map(row => row.excerpt), ['Annotazione']);
});

test('current-session transcript and analysis must finish before the passage; later chunks are searchable without growing the Jev payload', () => {
  const cue = { sessionId: 'now', clock: 'media', time: 1, endTime: 10, input: 'Parlato precedente', index: 1 };
  const row = { sessionId: 'now', clock: 'media', epoch: 'e', batch: 1, start: 1, end: 20, topic: 'Argomento futuro',
    references: [{ kind: 'source', name: 'Libro', quote: 'Libro precedente', start: 4, end: 9 }] };
  const question = 'Q'.repeat(599) + '🙂 domanda bibliografia';
  const sources = { fullArchive: true, questions: [{ question, sessionId: 'old', index: 2, time: 2 }],
    answers: [{ sessionId: 'old', index: 3, time: 19, answer: 'N'.repeat(1400) + '\nCitazione bibliografia' }],
    notes: [], materials: [], insights: [row], cues: [cue, { ...cue, index: 2, endTime: 11, input: 'Si sovrappone' },
      { ...cue, index: 3, time: 10, input: 'Passaggio in esame' }, { ...cue, index: 4, time: 20, endTime: 25, input: 'Più avanti' }] };
  const rows = [...studyCandidates(sources, 'now', 10, new Set())];
  assert.doesNotMatch(JSON.stringify(rows), /sovrappone|Passaggio in esame|Più avanti|Argomento futuro/);
  assert.ok(rows.every(row => row.excerpt.length <= 600 && row.excerpt.isWellFormed()));
  assert.ok(rows.some(row => row.excerpt === 'Parlato precedente'));
  const matches = shortlist(rows, 'Libro citazione bibliografia domanda');
  assert.deepEqual(new Set(matches.map(row => row.kind)), new Set(['question', 'reference', 'answer']));
  assert.ok(matches.find(row => row.kind === 'question').excerpt.includes('domanda bibliografia'));
  const seen = new Set(matches.map(row => row.id));
  assert.deepEqual(shortlist(studyCandidates(sources, 'now', 10, seen), 'Libro citazione bibliografia domanda'), []);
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
