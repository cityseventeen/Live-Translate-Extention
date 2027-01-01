import { listSessions, readCues, deleteSession, cueText } from './transcripts.js';
import { initNotebook } from './notebook-panel.js';
import { downloadFile } from './study-notes.js';
import { refreshInsights, renderInsights } from './insights-panel.js';

const field = id => document.getElementById(id);
let active = {};
let selected = '';
let cues = new Map();
const rows = new Map();
let visibleCount = 80;
let conversationKey = '';
let selectionVersion = 0;
const errorMessage = error => { field('notice').textContent = error.message; };

async function background(message) {
  const reply = await chrome.runtime.sendMessage({ target: 'background', ...message });
  if (!reply?.ok) throw new Error(reply?.error || 'Sessione non disponibile.');
  return reply.value;
}

initNotebook(background);

function renderState(state = {}) {
  // An answer can reach the panel before the worker relays the command's reply.
  if (state.id && active.id === state.id && state.revision < active.revision) return;
  active = state;
  const original = state.mode === 'original';
  const mode = original ? 'Studio in originale' : 'Doppiaggio';
  const status = state.paused ? `${mode} · In pausa` : state.status !== 'running' ? `${mode} · Avvio…` : mode;
  field('status').textContent = state.id ? `${status} · ${state.title}` : 'Per le domande e il riascolto di una diretta: clic destro sull’icona → Studia in lingua originale.';
  let sync = 'Pausa e riascolto dal player sono disponibili se la scheda consente il controllo.';
  if (state.id && original) {
    sync = state.delay ? `Audio e video ritardati di ${state.delay} s per l’analisi. All’avvio il suono arriva dopo ${state.delay} s.` :
      'Audio originale senza ritardo.';
    if (state.requestedDelay && !state.delay) sync += ' Il ritardo IA non è disponibile per questo player.';
    if (!state.hasMedia) sync += ' Pausa ferma solo l’ascolto; la diretta può proseguire.';
  } else if (state.id) {
    sync = state.delay ? `Doppiaggio e immagine ritardati di ${state.delay} s${state.studyDelay ? ` (di cui ${state.studyDelay} s per l’analisi)` : ''}.` :
      !state.hasMedia ? 'Solo audio. I tempi sono relativi alla sessione; Pausa ferma la traduzione.' :
      state.requestedDelay ? 'Ritardo immagine non disponibile per questo player. Doppiaggio in diretta.' : 'Video originale, senza ritardo.';
  }
  field('sync').textContent = sync;
  field('toggle').textContent = !state.id ? 'Pausa / Riprendi' : state.paused ? 'Riprendi' : 'Pausa';
  field('replay').textContent = state.id ? `Riascolta ${state.replaySeconds} s` : 'Riascolta';
  field('toggle').disabled = field('replay').disabled = false;
  field('switch-mode').hidden = !state.id;
  field('switch-mode').textContent = original ? 'Passa al doppiaggio' : 'Ascolta l’originale';
  renderInsights(state);
  field('ask-hint').textContent = original ? `La domanda mette in pausa l’ascolto. L’assistente trascrive su richiesta gli ultimi ${state.replaySeconds} s di audio originale disponibili.` :
    state.id ? 'La domanda mette in pausa il player. La prima usa l’ultimo minuto visibile; le successive ampliano il contesto.' : 'Puoi chiedere spiegazioni anche nella lingua del video: serve soltanto la chiave dell’assistente.';
  field('submit').disabled = !state.id || state.busy;
  for (const btn of document.querySelectorAll('.quick')) btn.disabled = field('submit').disabled;
  field('notice').textContent = state.notice || (state.busy ? 'L’assistente sta rispondendo…' : '');
  field('delete').disabled = !selected || selected === active.id;
  const key = JSON.stringify(state.turns || []);
  if (key !== conversationKey) {
    conversationKey = key;
    field('conversation').replaceChildren(...(state.turns || []).map(turn => {
      const article = document.createElement('article');
      const question = document.createElement('strong');
      question.textContent = turn.question;
      const answer = document.createElement('p');
      answer.textContent = turn.answer;
      const context = document.createElement('small');
      context.textContent = original ? `Audio originale: ${Math.round(turn.seconds)} s` : `Contesto richiesto: ultimi ${turn.seconds / 60} min`;
      article.append(question, answer, context);
      return article;
    }));
  }
}

function renderCues() {
  const sorted = [...cues.values()].sort((a, b) => a.index - b.index);
  rows.clear();
  field('cues').replaceChildren(...sorted.slice(-visibleCount).map(cue => {
    const row = document.createElement('li');
    row.textContent = cueText(cue);
    rows.set(cue.index, row);
    return row;
  }));
  field('more').hidden = sorted.length <= visibleCount;
  field('count').textContent = sorted.length ? `${sorted.length} passaggi · orari di inizio approssimativi` : 'Nessun passaggio trascritto.';
  field('export').disabled = !sorted.length;
  field('delete').disabled = !selected || selected === active.id;
}

async function select(id) {
  const version = ++selectionVersion;
  selected = id;
  visibleCount = 80;
  cues = new Map();
  renderCues();
  const saved = id ? await readCues(id) : [];
  if (version !== selectionVersion) return;
  // A live update can arrive while the archive read is in flight.
  for (const cue of saved) if (!cues.has(cue.index)) cues.set(cue.index, cue);
  renderCues();
}

async function refreshSessions(preferActive = false) {
  const items = await listSessions();
  const selector = field('sessions');
  selector.replaceChildren(...items.map(item =>
    new Option(`${new Date(item.startedAt).toLocaleString()} · ${item.title}`, item.id)));
  const desired = (preferActive && active.id) || selected || active.id;
  selector.value = items.some(item => item.id === desired) ? desired : items[0]?.id || '';
  if (selector.value !== selected || !selected) await select(selector.value);
}

async function control(action, question) {
  field('notice').textContent = '';
  try {
    const tabId = active.tabId ?? (await chrome.tabs.query({ currentWindow: true, active: true }))[0]?.id;
    const state = await background({ type: 'control', id: active.id, tabId, action, question });
    renderState(state);
    if (action === 'ask') field('question').value = '';
  } catch (error) { errorMessage(error); }
}

field('options').onclick = () => chrome.runtime.openOptionsPage();
async function sessionCommand(type, fields = {}) {
  try { renderState(await background({ type, id: active.id, ...fields })); }
  catch (error) { renderState(active); errorMessage(error); }
}
field('switch-mode').onclick = async event => {
  const button = event.currentTarget;
  button.disabled = true;
  try { await sessionCommand('switch-mode'); } finally { button.disabled = false; }
};
field('analyze').onclick = () => sessionCommand('analyze');
field('auto-analysis').onchange = event => sessionCommand('automatic-analysis', { enabled: event.target.checked });
field('sessions').onchange = event => select(event.target.value).catch(errorMessage);
field('toggle').onclick = () => control('toggle');
field('replay').onclick = () => control('replay');
field('ask').onsubmit = event => { event.preventDefault(); control('ask', field('question').value.trim()); };
for (const button of document.querySelectorAll('.quick')) button.onclick = () => control('ask', button.textContent);
field('more').onclick = () => { visibleCount += 80; renderCues(); };
field('export').onclick = async () => {
  try {
    const id = selected;
    const saved = await readCues(id);
    downloadFile(saved.map(cueText).join('\n\n'), 'text/plain;charset=utf-8', `trascrizione-${id}.txt`);
  } catch (error) { errorMessage(error); }
};
field('delete').onclick = async () => {
  if (!selected || selected === active.id || !confirm('Eliminare questa trascrizione dal browser?')) return;
  try {
    await deleteSession(selected);
    selected = '';
    await refreshSessions();
  } catch (error) { errorMessage(error); }
};

chrome.runtime.onMessage.addListener((message, sender) => {
  if (sender.id !== chrome.runtime.id || message?.target !== 'panel' || sender.tab) return;
  switch (message.type) {
    case 'state': renderState(message.state); break;
    case 'sessions': refreshSessions(true).catch(errorMessage); break;
    case 'insights': refreshInsights().catch(errorMessage); break;
    case 'ended':
      renderState({ notice: message.text });
      refreshSessions().catch(errorMessage);
      break;
    case 'notice': field('notice').textContent = message.text; break;
    case 'cue':
      if (message.cue.sessionId === selected) {
        cues.set(message.cue.index, message.cue);
        const row = rows.get(message.cue.index);
        if (row) row.textContent = cueText(message.cue);
        else renderCues();
      }
      break;
  }
});

try {
  await refreshInsights();
  renderState(await background({ type: 'state' }));
  await refreshSessions();
} catch (error) {
  // The archive is independent of capture, including during startup or a crash.
  await refreshSessions();
  errorMessage(error);
}
