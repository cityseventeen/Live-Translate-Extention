import { deleteInsights, listInsights } from './transcripts.js';
import { formatTime } from './settings.js';

const field = id => document.getElementById(id);
const selector = field('insight-source');
const status = field('analysis-status');
let groups = new Map();
let active = {};
let revision = 0;

function interval(clock, start, end) {
  return `${clock === 'media' ? 'Video' : 'Sessione'} ${formatTime(start)}–${formatTime(end)}`;
}

function renderArchive() {
  const rows = groups.get(selector.value) || [];
  const latest = rows.findLast(row => row.topic);
  field('insight-topic').textContent = latest?.topic ?
    `Ultimo passaggio analizzato · ${interval(latest.clock, latest.start, latest.end)} · ${latest.topic}` : 'Nessun argomento salvato.';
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
    li.append(name, ` · ${ref.kind === 'tool' ? 'Strumento' : 'Fonte'} · ${interval(ref.clock, ref.start, ref.end)}`, quote);
    return li;
  }));
  field('delete-insights').disabled = !rows.length;
}

export async function refreshInsights(preferred) {
  const version = ++revision;
  const rows = await listInsights();
  if (version !== revision) return;
  rows.sort((a, b) => b.startedAt - a.startedAt || a.batch - b.batch);
  groups = new Map();
  if (active.id) groups.set(active.id, []);
  for (const row of rows) {
    if (!groups.has(row.sessionId)) groups.set(row.sessionId, []);
    groups.get(row.sessionId).push(row);
  }
  const key = preferred || selector.value;
  const options = Array.from(groups, ([id, items]) => new Option(id === active.id ?
    `In corso · ${active.title}` : `${new Date(items[0].startedAt).toLocaleString()} · ${items[0].title}`, id));
  selector.replaceChildren(...(options.length ? options : [new Option('Nessuna analisi salvata', '')]));
  if (groups.has(key)) selector.value = key;
  renderArchive();
}

export function renderInsights(state) {
  const changed = state.id !== active.id;
  active = state;
  const info = state.insights;
  field('analyze').disabled = !info?.available || info.busy;
  field('auto-analysis').disabled = !info?.available;
  field('auto-analysis').checked = !!info?.automatic;
  field('live-topic').hidden = !info?.currentTopic;
  field('live-topic').textContent = info?.currentTopic ? `Nel passaggio che stai guardando: ${info.currentTopic}` : '';
  status.textContent = info?.message || (!state.id ? 'Avvia una sessione per analizzare il parlato.' :
    !info?.available ? 'Serve la chiave dell’assistente. Impostala nelle opzioni e riavvia la sessione.' :
    info.automatic ? 'Analisi automatica attiva.' : 'Analisi automatica spenta.');
  if (changed) refreshInsights(state.id).catch(error => { status.textContent = error.message; });
}

selector.onchange = renderArchive;
field('delete-insights').onclick = async () => {
  if (!confirm('Eliminare argomenti e riferimenti salvati per questa sessione?')) return;
  try {
    await deleteInsights(selector.value);
    await refreshInsights();
    chrome.runtime.sendMessage({ target: 'panel', type: 'insights' }).catch(() => {});
  } catch (error) { status.textContent = error.message; }
};
