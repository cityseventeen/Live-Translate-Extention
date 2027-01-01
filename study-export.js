import { escapeHtml, exportPage, noteArticle, questionContext } from './study-notes.js';
import { passageInterval } from './settings.js';
import { cueText } from './transcripts.js';

function findingsArticle(row) {
  const source = row.pageTitle && row.pageTitle !== row.title ? ` · ${escapeHtml(row.pageTitle)}` : '';
  const parts = [`<article><p><strong>${passageInterval(row.clock, row.start, row.end)}</strong>${source}</p>`];
  if (row.topic) parts.push(`<p>${escapeHtml(row.topic)}</p>`);
  if (row.topics?.length) parts.push('<ul>', ...row.topics.map(t =>
    `<li>${passageInterval(row.clock, t.start, t.end)} · ${escapeHtml(t.text)}</li>`), '</ul>');
  for (const ref of row.references) {
    const kind = ref.kind === 'tool' ? 'Strumento' : 'Fonte';
    parts.push(`<p>${kind}: <strong>${escapeHtml(ref.name)}</strong> · ${passageInterval(row.clock, ref.start, ref.end)}</p>`,
      `<blockquote>«${escapeHtml(ref.quote)}»</blockquote>`);
  }
  parts.push('</article>');
  return parts.join('\n');
}

function sessionSection(session, number) {
  const parts = [`<section id="sessione-${number}"><h2>${escapeHtml(session.title)}</h2>`];
  const metadata = [session.startedAt != null && new Date(session.startedAt).toLocaleString('it-IT'),
    session.provider && `Servizio all’avvio: ${session.provider}`, session.language && `Lingua all’avvio: ${session.language}`];
  parts.push(`<p>${metadata.filter(Boolean).map(escapeHtml).join(' · ')}</p>`);
  if (session.questions.length) {
    parts.push('<h3>Domande e risposte</h3>');
    for (const turn of session.questions.sort((a, b) => a.index - b.index)) {
      parts.push(`<article><h4>${escapeHtml(turn.question)}</h4><small>${escapeHtml(questionContext(turn))}</small><p>${escapeHtml(turn.answer)}</p></article>`);
    }
  }
  if (session.insights.length) {
    const summaries = new Map();
    for (const row of session.insights.slice().sort((a, b) => a.batch - b.batch)) {
      if (row.summary) summaries.set(`${row.pageKey || ''}:${row.origin || 'live'}`, row);
    }
    if (summaries.size) {
      parts.push('<h3>Riepilogo del video</h3>');
      for (const row of summaries.values()) {
        const title = row.pageTitle && row.pageTitle !== session.title ? `${escapeHtml(row.pageTitle)} · ` : '';
        parts.push(`<p><strong>${title}${row.origin === 'page' ? 'Trascrizione della pagina' : 'Passaggi ascoltati'}</strong> · ${escapeHtml(row.summary)}</p>`);
      }
    }
    parts.push('<h3>Argomenti, strumenti e fonti citate</h3>');
    for (const row of session.insights.sort((a, b) => a.batch - b.batch)) parts.push(findingsArticle(row));
  }
  if (session.cues.length || session.provider) {
    parts.push('<h3>Trascrizione</h3>');
    for (const cue of session.cues.sort((a, b) => a.index - b.index)) parts.push(`<p>${escapeHtml(cueText(cue))}</p>`);
    if (!session.cues.length) parts.push('<p>Nessun passaggio trascritto.</p>');
  }
  parts.push('</section>');
  return parts.join('\n');
}

export function studyArchiveHtml(archive) {
  const sessions = new Map();
  function sessionFor(id, info) {
    if (!sessions.has(id)) sessions.set(id, { title: info.title || 'Sessione', startedAt: info.startedAt,
      provider: info.provider, language: info.language, questions: [], insights: [], cues: [] });
    return sessions.get(id);
  }
  for (const session of archive.sessions) sessionFor(session.id, session);
  // Original-language questions/findings, or ones kept after deleting a
  // transcript, carry their own session metadata.
  for (const type of ['questions', 'insights', 'cues']) {
    for (const row of archive[type]) sessionFor(row.sessionId, row)[type].push(row);
  }
  const ordered = [...sessions.values()].sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));
  const links = ordered.map((s, i) => `<li><a href="#sessione-${i}">${escapeHtml(s.title)}</a></li>`);
  const parts = ordered.map(sessionSection);
  if (archive.notes.length) {
    // Notes are grouped by video or live source, including marks made without capture.
    const sources = new Map();
    for (const note of archive.notes) {
      if (!sources.has(note.sourceKey)) sources.set(note.sourceKey, []);
      sources.get(note.sourceKey).push(note);
    }
    links.push('<li><a href="#taccuino">Taccuino</a></li>');
    parts.push('<section id="taccuino"><h2>Taccuino</h2>');
    for (const notes of sources.values()) {
      parts.push(`<h3>${escapeHtml(notes[0].title)}</h3>`);
      for (const note of notes.sort((a, b) => a.time - b.time || a.createdAt - b.createdAt)) parts.push(noteArticle(note, 'h4'));
    }
    parts.push('</section>');
  }
  if (archive.materials?.length) {
    links.push('<li><a href="#materiali">Materiali di studio</a></li>');
    parts.push('<section id="materiali"><h2>Materiali di studio</h2>');
    for (const doc of archive.materials) parts.push(`<article><h3>${escapeHtml(doc.title)}</h3><p>${escapeHtml(doc.text)}</p></article>`);
    parts.push('</section>');
  }
  if (links.length) parts.unshift(`<nav aria-label="Indice"><ul>${links.join('\n')}</ul></nav>`);
  else parts.push('<p>Nessun contenuto salvato.</p>');
  return exportPage('Archivio di studio', 'Esporta tutto', parts.join('\n'));
}
