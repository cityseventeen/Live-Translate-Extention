import { noteTime } from './study-notes.js';
import { passageInterval } from './settings.js';

export function sourceChoices({ questions, notes, materials, sessions = [], insights = [] }) {
  const choices = new Map([['current', 'Domande e appunti della sessione in corso']]);
  function sessionChoice(key, group, row) {
    if (choices.has(key)) return;
    const date = row.startedAt == null ? '' : ` · ${new Date(row.startedAt).toLocaleString('it-IT')}`;
    choices.set(key, `${group} · ${row.title || 'Sessione'}${date}`);
  }
  for (const q of questions) {
    if (!q.kind && !q.resolved) sessionChoice(`session:${q.sessionId}`, 'Domande e appunti', q);
    if (q.answer) sessionChoice(`answers:${q.sessionId}`, 'Risposte, esempi e riflessioni', q);
  }
  for (const session of sessions) sessionChoice(`transcript:${session.id}`, 'Trascrizione e traduzione', session);
  for (const row of insights) sessionChoice(`analysis:${row.sessionId}`, 'Argomenti e riferimenti', row);
  for (const note of notes) choices.set(`notebook:${note.sourceKey}`, `Taccuino · ${note.title}`);
  for (const doc of materials) choices.set(`document:${doc.id}`, `Documento · ${doc.title}`);
  return choices;
}

function* textExcerpts(text) {
  for (const [line] of (text || '').matchAll(/[^\r\n]+/gu)) {
    for (let start = 0; start < line.length;) {
      let end = Math.min(start + 600, line.length);
      if (end < line.length) {
        const space = line.slice(start, end + 1).search(/\s+\S*$/u);
        if (space > 0) end = start + space;
        else if (/[\uD800-\uDBFF]/.test(line[end - 1])) end--;
      }
      const excerpt = line.slice(start, end).trim();
      if (excerpt) yield excerpt;
      start = end;
    }
  }
}

function* excerpts(source, text) {
  let index = 0;
  for (const excerpt of textExcerpts(text)) {
    const isDocument = source.kind === 'document';
    const id = isDocument ? `${source.id}:${index}` : source.id;
    const location = isDocument ? `Estratto ${index + 1}` : source.location;
    const question = source.question || (source.kind === 'note' ? `In che modo il passaggio chiarisce il tuo appunto «${excerpt}»?` :
      `Come collegheresti il passaggio a questo estratto: «${excerpt}»?`);
    yield { ...source, id, location, excerpt, question };
    index++;
  }
}

function* sourceRows({ questions, notes, materials, answers = [], sessions = [], cues = [], insights = [], fullArchive }) {
  for (const q of questions) {
    const text = q.question?.trim();
    if (!text || q.resolved || q.kind || ['Non ho capito', 'Approfondisci'].includes(text)) continue;
    yield* excerpts({ id: `question:${q.sessionId}:${q.index}`, kind: 'question', sessionId: q.sessionId, index: q.index, createdAt: q.createdAt,
      time: q.time, title: q.title, location: noteTime(q), question: text }, fullArchive ? text : text.slice(0, 600));
  }
  for (const q of answers) {
    const kind = q.kind || 'answer';
    const label = kind === 'reflection' ? 'Riflessione' : kind === 'example' ? 'Esempio' : 'Risposta';
    yield* excerpts({ id: `${kind}:${q.sessionId}:${q.index}`, kind, sessionId: q.sessionId, createdAt: q.createdAt,
      time: q.time, title: q.title, location: `${label} · ${noteTime(q)}` }, q.answer);
  }
  for (const note of notes) {
    const source = { id: `note:${note.id}`, kind: 'note', sessionId: note.sessionId, time: note.time, createdAt: note.createdAt,
      title: note.title, location: noteTime(note) };
    const primary = note.text || note.input || note.output || '';
    yield* excerpts(source, fullArchive ? primary : primary.slice(0, 600));
    if (fullArchive) {
      if (note.input !== primary) yield* excerpts({ ...source, id: `${source.id}:input`, location: `Originale · ${source.location}` }, note.input);
      if (note.output !== primary && note.output !== note.input) {
        yield* excerpts({ ...source, id: `${source.id}:output`, location: `Traduzione · ${source.location}` }, note.output);
      }
    }
  }
  const bySession = new Map(sessions.map(session => [session.id, session]));
  for (const cue of cues) {
    const info = bySession.get(cue.sessionId);
    const source = { sessionId: cue.sessionId, time: cue.time, end: cue.endTime ?? cue.time,
      title: info?.title || 'Trascrizione salvata', createdAt: info?.startedAt };
    const id = `cue:${cue.sessionId}:${cue.index}`;
    const time = passageInterval(cue.clock, cue.time, source.end);
    yield* excerpts({ ...source, id: `${id}:input`, kind: 'transcript', location: `Originale · ${time}` }, cue.input);
    if (cue.output !== cue.input) yield* excerpts({ ...source, id: `${id}:output`, kind: 'translation', location: `Traduzione · ${time}` }, cue.output);
  }
  for (const row of insights) {
    const source = { sessionId: row.sessionId, title: row.title, createdAt: row.startedAt, time: row.start, end: row.end };
    const id = `analysis:${row.sessionId}:${row.epoch}:${row.batch}`;
    if (row.summary) yield* excerpts({ ...source, id: `${id}:summary`, kind: 'summary', end: row.summaryEnd ?? row.end,
      location: `Sintesi · ${passageInterval(row.clock, row.start, row.summaryEnd ?? row.end)}` }, row.summary);
    yield* excerpts({ ...source, id: `${id}:topic`, kind: 'topic', location: `Argomento · ${passageInterval(row.clock, row.start, row.end)}` }, row.topic);
    for (const [i, t] of (row.topics || []).entries()) {
      // A topic label is inferred from the batch; only a literal quotation
      // below can safely be used before the whole batch has been watched.
      yield* excerpts({ ...source, id: `${id}:topic:${i}`, kind: 'topic', time: t.start, end: row.end,
        location: `Argomento · ${passageInterval(row.clock, t.start, t.end)}` }, t.text);
    }
    for (const [i, ref] of (row.references || []).entries()) {
      const time = ref.start ?? row.start, end = ref.end ?? row.end;
      const label = ref.kind === 'tool' ? 'Strumento' : 'Fonte';
      yield* excerpts({ ...source, id: `${id}:ref:${i}`, kind: 'reference', time, end, location: `${label} · ${passageInterval(row.clock, time, end)}` },
        [ref.name, ref.quote].filter(Boolean).join(' — '));
    }
  }
  for (const doc of materials) {
    yield* excerpts({ id: `document:${doc.id}`, kind: 'document', createdAt: doc.createdAt, title: doc.title }, doc.text);
  }
}

export function* studyCandidates(sources, currentId, before, seen) {
  for (const row of sourceRows(sources)) {
    if (seen.has(row.id)) continue;
    if (row.sessionId === currentId && !(row.time < before && (row.end ?? row.time) <= before)) continue;
    yield row;
  }
}

const stopWords = new Set('che con del della delle degli nel nella nelle come cosa quale quali questo questa questi quello sono per una the and that this with from have does what how which for you your into'.split(' '));
function terms(text) {
  return new Set((text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []).filter(word => !stopWords.has(word)));
}

export function shortlist(rows, passage) {
  const words = terms(passage);
  if (!words.size) return [];
  let best = [];
  const rank = (a, b) => b.overlap - a.overlap || (b.row.createdAt || 0) - (a.row.createdAt || 0);
  for (const row of rows) {
    const overlap = [...terms(row.excerpt)].filter(word => words.has(word)).length;
    if (!overlap) continue;
    const entry = { row, overlap };
    if (best.length === 3 && rank(entry, best[2]) >= 0) continue;
    const same = other => other.row.id === row.id || other.row.excerpt === row.excerpt;
    if (best.some(other => same(other) && rank(entry, other) >= 0)) continue;
    best = best.filter(other => !same(other));
    best.push(entry);
    best.sort(rank);
    if (best.length > 3) best.pop();
  }
  return best.map(entry => entry.row);
}
