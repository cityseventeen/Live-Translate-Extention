import { noteTime } from './study-notes.js';

export function sourceChoices({ questions, notes, materials }) {
  const choices = new Map([['current', 'Domande e appunti della sessione in corso']]);
  for (const q of questions) {
    if (q.kind || q.resolved) continue;
    choices.set(`session:${q.sessionId}`, `Sessione · ${q.title} · ${new Date(q.startedAt).toLocaleString('it-IT')}`);
  }
  for (const note of notes) choices.set(`notebook:${note.sourceKey}`, `Taccuino · ${note.title}`);
  for (const doc of materials) choices.set(`document:${doc.id}`, `Documento · ${doc.title}`);
  return choices;
}

export function studyCandidates({ questions, notes, materials }, currentId, through, seen) {
  const rows = new Map();
  function add(row) {
    if (!seen.has(row.id) && !(row.sessionId === currentId && row.time >= through)) rows.set(row.id, row);
  }
  for (const q of questions) {
    const text = q.question?.trim();
    if (!text || q.resolved || q.kind || ['Non ho capito', 'Approfondisci'].includes(text)) continue;
    add({ id: `question:${q.sessionId}:${q.index}`, kind: 'question', sessionId: q.sessionId, index: q.index, createdAt: q.createdAt,
      time: q.time, title: q.title, location: noteTime(q), question: text, excerpt: text.slice(0, 600) });
  }
  for (const note of notes) {
    const excerpt = (note.text || note.input || note.output || '').trim().slice(0, 600);
    if (excerpt) add({ id: `note:${note.id}`, kind: 'note', sessionId: note.sessionId, time: note.time, createdAt: note.createdAt,
      title: note.title, location: noteTime(note), question: `In che modo il passaggio chiarisce il tuo appunto «${excerpt}»?`, excerpt });
  }
  for (const doc of materials) {
    const excerpts = doc.text.match(/[^\r\n]{1,600}(?=\s|$)|[^\r\n]{1,600}/gu) || [];
    for (const [i, part] of excerpts.entries()) {
      const excerpt = part.trim();
      if (excerpt) add({ id: `document:${doc.id}:${i}`, kind: 'document', createdAt: doc.createdAt, title: doc.title,
        location: `Estratto ${i + 1}`, question: `Come collegheresti il passaggio a questo estratto: «${excerpt}»?`, excerpt });
    }
  }
  return [...rows.values()];
}

const stopWords = new Set('che con del della delle degli nel nella nelle come cosa quale quali questo questa questi quello sono per una the and that this with from have does what how which for you your into'.split(' '));
function terms(text) {
  return new Set((text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []).filter(word => !stopWords.has(word)));
}

export function shortlist(rows, passage) {
  const words = terms(passage);
  return rows.map(row => ({ row, overlap: [...terms(row.excerpt)].filter(word => words.has(word)).length }))
    .filter(entry => entry.overlap > 0)
    .sort((a, b) => b.overlap - a.overlap || b.row.createdAt - a.row.createdAt)
    .slice(0, 3).map(entry => entry.row);
}
