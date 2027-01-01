import { deleteInsights, listInsights } from './transcripts.js';
import { passageInterval } from './settings.js';
import { sessionResults } from './session-results.js';

const field = id => document.getElementById(id);
const selector = field('insight-source');
const status = field('analysis-status');
function renderArchive(rows) {
  const latest = rows.findLast(row => row.topic);
  field('insight-topic').textContent = latest?.topic ?
    `Ultimo passaggio analizzato · ${passageInterval(latest.clock, latest.start, latest.end)} · ${latest.topic}` : 'Nessun argomento salvato.';
  const unique = new Map();
  for (const row of rows) {
    for (const ref of row.references) {
      const key = ref.name.toLowerCase();
      if (!unique.has(key)) unique.set(key, { ...ref, clock: row.clock });
    }
  }
  field('references').replaceChildren(...Array.from(unique.values(), ref => {
    const li = document.createElement('li');
    const name = document.createElement('strong');
    name.textContent = ref.name;
    const quote = document.createElement('blockquote');
    quote.textContent = `«${ref.quote}»`;
    li.append(name, ` · ${ref.kind === 'tool' ? 'Strumento' : 'Fonte'} · ${passageInterval(ref.clock, ref.start, ref.end)}`, quote);
    return li;
  }));
  field('delete-insights').disabled = !rows.length;
}

const archive = sessionResults(selector, listInsights, 'batch', 'Nessuna analisi salvata', renderArchive);
export const refreshInsights = archive.refresh;

export function renderInsights(state) {
  const info = state.insights;
  field('analyze').disabled = !info?.available || info.busy;
  field('auto-analysis').disabled = !info?.available && !info?.automatic;
  field('auto-analysis').checked = !!info?.automatic;
  field('live-topic').hidden = !info?.currentTopic;
  field('live-topic').textContent = info?.currentTopic ? `Nel passaggio che stai guardando: ${info.currentTopic}` : '';
  status.textContent = info?.message || (!state.id ? 'Avvia una sessione per analizzare il parlato.' :
    !info?.available ? 'Seleziona nelle Opzioni una chiave per le risposte e, in originale, una per trascrivere.' :
    info.automatic ? 'Analisi automatica attiva.' : 'Analisi automatica spenta.');
  archive.setSession(state).catch(error => { status.textContent = error.message; });
}

field('delete-insights').onclick = async () => {
  if (!confirm('Eliminare argomenti e riferimenti salvati per questa sessione?')) return;
  try {
    await deleteInsights(selector.value);
    await refreshInsights();
    chrome.runtime.sendMessage({ target: 'panel', type: 'insights' }).catch(() => {});
  } catch (error) { status.textContent = error.message; }
};
