import { deleteInsights, listInsights } from './transcripts.js';
import { passageInterval } from './settings.js';
import { sessionResults } from './session-results.js';

const field = id => document.getElementById(id);
const selector = field('insight-source');
const videoSelector = field('insight-video');
const status = field('analysis-status');
let current = {};
let previousSession, previousPage;
function renderArchive(allRows, id) {
  const pages = new Map(allRows.map(row => [row.pageKey || '', row.pageTitle || row.title]));
  const activePage = id && id === current.id ? current.pageKey || '' : undefined;
  if (activePage != null) pages.set(activePage, current.pageTitle || current.title);
  const previous = videoSelector.value;
  const keep = previousSession === id && previousPage === activePage && pages.has(previous);
  const page = keep ? previous : activePage ?? Array.from(pages.keys()).at(-1);
  previousSession = id;
  previousPage = activePage;
  videoSelector.replaceChildren(...Array.from(pages, ([key, title], i) => new Option(`${i + 1}. ${title || 'Senza player'}`, key)));
  videoSelector.value = page ?? '';
  field('insight-video-choice').hidden = pages.size < 2;
  const rows = allRows.filter(row => (row.pageKey || '') === page);
  const usePage = id !== current.id || current.insights?.fromPage;
  const overview = rows.findLast(row => row.summary && (row.origin === 'page') === !!usePage) || rows.findLast(row => row.summary);
  field('overview-summary').textContent = overview ? `${overview.origin === 'page' ? 'Trascrizione della pagina' : 'Passaggi ascoltati'} · ${overview.summary}` : 'Nessuna sintesi salvata.';
  const topics = rows.flatMap(row => row.topics?.length ? row.topics.map(t => ({ ...t, clock: row.clock, topic: t.text })) :
    row.topic ? [row] : []).sort((a, b) => a.start - b.start);
  const uniqueTopics = new Set();
  field('overview-topics').replaceChildren(...topics.flatMap(row => {
    if (uniqueTopics.has(row.topic)) return [];
    uniqueTopics.add(row.topic);
    const li = document.createElement('li');
    li.textContent = `${passageInterval(row.clock, row.start, row.end)} · ${row.topic}`;
    return [li];
  }));
  const latest = rows.findLast(row => row.topic && row.origin !== 'page');
  field('insight-topic').hidden = !latest && !!topics.length;
  field('insight-topic').textContent = latest?.topic ?
    `Ultimo passaggio analizzato · ${passageInterval(latest.clock, latest.start, latest.end)} · ${latest.topic}` : 'Nessun argomento salvato.';
  const unique = new Map();
  for (const row of rows) {
    for (const ref of row.references) {
      const key = ref.name.toLowerCase();
      if (!unique.has(key)) unique.set(key, { ...ref, clock: row.clock });
    }
  }
  const tools = [], sources = [];
  for (const ref of unique.values()) {
    const li = document.createElement('li');
    const name = document.createElement('strong');
    name.textContent = ref.name;
    const quote = document.createElement('blockquote');
    quote.textContent = `«${ref.quote}»`;
    li.append(name, ` · ${passageInterval(ref.clock, ref.start, ref.end)}`, quote);
    (ref.kind === 'tool' ? tools : sources).push(li);
  }
  field('cited-tools').replaceChildren(...tools);
  field('cited-sources').replaceChildren(...sources);
  field('no-tools').hidden = !!tools.length;
  field('no-sources').hidden = !!sources.length;
  field('delete-insights').disabled = !allRows.length;
}

const archive = sessionResults(selector, listInsights, 'batch', 'Nessuna analisi salvata', renderArchive);
videoSelector.onchange = archive.show;
export const refreshInsights = archive.refresh;

export function renderInsights(state) {
  const pageChanged = current.pageKey !== state.pageKey || current.insights?.fromPage !== state.insights?.fromPage;
  current = state;
  const info = state.insights;
  field('overview-status').textContent = info?.overviewStatus || '';
  field('analyze').disabled = !info?.available || info.busy;
  field('auto-analysis').disabled = !info?.available && !info?.automatic;
  field('auto-analysis').checked = !!info?.automatic;
  field('live-topic').hidden = !info?.currentTopic;
  field('live-topic').textContent = info?.currentTopic ? `Nel passaggio che stai guardando: ${info.currentTopic}` : '';
  status.textContent = info?.message || (!state.id ? 'Avvia una sessione per analizzare il parlato.' :
    !info?.available ? 'Per analizzare il passaggio ascoltato servono una chiave per le risposte e, in originale, una per trascrivere.' :
    info.automatic ? 'Analisi del solo ascolto attiva.' : info.overviewStatus ? '' : 'Analisi automatica spenta.');
  archive.setSession(state).catch(error => { status.textContent = error.message; });
  if (pageChanged) archive.show();
}

field('delete-insights').onclick = async () => {
  if (!confirm('Eliminare sintesi, argomenti e riferimenti salvati per questa sessione?')) return;
  try {
    await deleteInsights(selector.value);
    await refreshInsights();
    chrome.runtime.sendMessage({ target: 'panel', type: 'insights' }).catch(() => {});
  } catch (error) { status.textContent = error.message; }
};
