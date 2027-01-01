// Video metadata, timestamp links and standalone note export adapted from
// aclox/YouTube-Notes (MIT, Akshit Goel). See LICENSE-YouTube-Notes.txt.
import { formatTime } from './settings.js';

export const noteTags = ['Da rivedere', 'Da approfondire', 'Da ricordare'];
const videoIdPattern = /^[\w-]{11}$/;
const playlistPattern = /^[\w-]{1,128}$/;

export function youtubeSource(href) {
  let url;
  try { url = new URL(href); } catch { return null; }
  if (!['https:', 'http:'].includes(url.protocol)) return null;
  const [, route, pathId] = url.pathname.split('/');
  let videoId;
  if (url.hostname === 'youtu.be') {
    videoId = route;
  } else if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'www.youtube-nocookie.com'].includes(url.hostname)) {
    if (route === 'watch') videoId = url.searchParams.get('v');
    if (['shorts', 'live', 'embed'].includes(route)) videoId = pathId;
  }
  if (!videoId || !videoIdPattern.test(videoId)) return null;
  const list = url.searchParams.get('list');
  return { videoId, playlistId: list && playlistPattern.test(list) ? list : null };
}

export function makeStudyNote(tabId, page, sessionClock) {
  const hasPlayerTime = Number.isFinite(page?.visible) && page.visible >= 0;
  const time = hasPlayerTime ? page.visible : sessionClock?.time;
  if (!Number.isFinite(time) || time < 0) {
    throw new Error('Nessun player accessibile. Sul video usa il clic destro sull’icona → Segna qui. Per il solo audio avvia prima una sessione di studio.');
  }
  const youtube = hasPlayerTime ? youtubeSource(page.href) : null;
  const sourceKey = youtube ? `youtube:${youtube.videoId}` : page?.playerKey;
  return {
    id: crypto.randomUUID(), createdAt: Date.now(), tabId,
    title: page?.title || sessionClock?.title || 'Senza titolo',
    sourceKey: hasPlayerTime ? sourceKey : `session:${sessionClock.sessionId}`,
    playerKey: hasPlayerTime ? page.playerKey : null, youtube,
    time, clock: hasPlayerTime ? 'media' : 'session',
    seekable: hasPlayerTime && !!page.seekable,
    onDemand: hasPlayerTime && !!page.seekable && !!page.onDemand,
    text: '', tag: '', input: '', output: '',
  };
}

export function youtubeTimestampUrl(note) {
  const videoId = note.youtube?.videoId;
  if (!videoId || !videoIdPattern.test(videoId) || !note.onDemand || note.clock !== 'media' ||
      !Number.isFinite(note.time) || note.time < 0) return null;
  const url = new URL('https://www.youtube.com/watch');
  url.searchParams.set('v', videoId);
  const list = note.youtube.playlistId;
  if (list && playlistPattern.test(list)) url.searchParams.set('list', list);
  url.searchParams.set('t', `${Math.floor(note.time)}s`);
  return url.href;
}

export function noteTime(note) {
  return `${note.clock === 'media' ? 'Video' : 'Sessione'} ${formatTime(note.time)}`;
}

export function questionContext(turn) {
  if (turn.kind === 'reflection' || turn.kind === 'example') {
    const label = turn.kind === 'reflection' ? 'La mia riflessione' : 'Esempio dell’assistente';
    return `${noteTime(turn)} · ${label} · Da: ${turn.sourceTitle} · ${turn.sourceLocation}`;
  }
  const length = turn.mode === 'original' ? `Audio originale: ${Math.round(turn.seconds)} s` : `Contesto richiesto: ultimi ${turn.seconds / 60} min`;
  return `${noteTime(turn)} · ${length}`;
}

export function escapeHtml(text) {
  return (text || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function noteArticle(note, heading = 'h2') {
  const link = youtubeTimestampUrl(note);
  const time = noteTime(note);
  const label = link ? `<a href="${escapeHtml(link)}">${time}</a>` : time;
  const lines = [`<${heading}>${label}${note.tag ? ' · ' + escapeHtml(note.tag) : ''}</${heading}>`];
  if (note.text) lines.push(`<p>${escapeHtml(note.text)}</p>`);
  if (note.input) lines.push(`<blockquote>Originale: ${escapeHtml(note.input)}</blockquote>`);
  if (note.output) lines.push(`<blockquote>Traduzione: ${escapeHtml(note.output)}</blockquote>`);
  return `<article>${lines.join('\n')}</article>`;
}

export function exportPage(title, label, body) {
  return `<!doctype html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} — A margine</title>
<style>body{font:1rem/1.6 system-ui;max-width:48rem;margin:2rem auto;padding:0 1rem;color:#193b3d;overflow-wrap:anywhere}
p,blockquote{white-space:pre-wrap}article{border-top:1px solid #aac7bf}a{color:#176455}</style>
</head><body><header>A margine · ${escapeHtml(label)}<h1>${escapeHtml(title)}</h1></header>
${body}</body></html>`;
}

export function notebookHtml(title, notes) {
  return exportPage(title, 'Taccuino', notes.map(note => noteArticle(note)).join('\n'));
}

export function downloadFile(content, type, filename) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
