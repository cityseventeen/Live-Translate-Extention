import { listSessions, readCues, deleteSession, cueText, readStudyArchive } from './transcripts.js';
import { initNotebook } from './notebook-panel.js';
import { downloadFile, noteTime } from './study-notes.js';
import { refreshInsights, renderInsights } from './insights-panel.js';
import { refreshQuestions, renderQuestions } from './questions-panel.js';
import { studyArchiveHtml } from './study-export.js';
import { delayChoices, delayValue, fillDelaySelect, loadDelays } from './settings.js';

const field = id => document.getElementById(id);
let active = {};
let selected = '';
let cues = new Map();
const rows = new Map();
let visibleCount = 80;
let selectionVersion = 0;
const errorMessage = error => { field('notice').textContent = error.message; };

async function background(message) {
  const reply = await chrome.runtime.sendMessage({ target: 'background', ...message });
  if (!reply?.ok) throw new Error(reply?.error || 'Sessione non disponibile.');
  return reply.value;
}

initNotebook(background);

function renderVoiceSource() {
  const prefer = field('preferPageTranscript').checked;
  let text = prefer ? 'Nel doppiaggio verrà preferito il testo con i tempi del video, quando disponibile.' : 'Il doppiaggio userà l’audio della scheda.';
  if (active.mode === 'translation') {
    if (!prefer) text = 'Doppiaggio dall’audio della scheda.';
    else if (active.loadingTranscript) text = 'Caricamento della trascrizione del player…';
    else if (active.voiceFromPage) text = `Doppiaggio dal testo · ${active.transcriptSource}.`;
    else if (!active.transcriptSource) text = 'Nessuna trascrizione leggibile: doppiaggio dall’audio. Su YouTube puoi aprire «Mostra trascrizione».';
  }
  field('voice-source').textContent = text;
}

async function initTranscriptChoices() {
  const keys = ['preferPageTranscript', 'videoOverview'];
  const saved = await chrome.storage.local.get(keys);
  for (const key of keys) {
    const input = field(key);
    input.checked = saved[key] === true;
    input.disabled = false;
    input.onchange = async () => {
      try {
        await chrome.storage.local.set({ [key]: input.checked });
        await background({ type: 'apply-settings' });
      } catch (error) {
        input.checked = (await chrome.storage.local.get(key))[key] === true;
        errorMessage(error);
      }
      renderVoiceSource();
    };
  }
  chrome.storage.local.onChanged.addListener(changes => {
    for (const key of keys) if (changes[key]) field(key).checked = changes[key].newValue === true;
    renderVoiceSource();
  });
  renderVoiceSource();
}

async function initDelays() {
  const delays = await loadDelays();
  for (const key of Object.keys(delayChoices)) {
    const select = field(key);
    fillDelaySelect(select);
    select.value = delays[key];
    select.disabled = false;
    select.onchange = async () => {
      try { await chrome.storage.local.set({ [key]: Number(select.value) }); }
      catch (error) {
        select.value = delays[key];
        errorMessage(error);
      }
    };
  }
  chrome.storage.local.onChanged.addListener(changes => {
    for (const key of Object.keys(delayChoices)) {
      if (!changes[key]) continue;
      delays[key] = delayValue(key, changes[key].newValue);
      field(key).value = delays[key];
    }
  });
}

function renderState(state = {}) {
  // An answer can reach the panel before the worker relays the command's reply.
  if (state.id && active.id === state.id && state.revision < active.revision) return;
  active = state;
  const original = state.mode === 'original';
  const mode = original ? 'Studio in originale' : 'Doppiaggio';
  const status = state.paused ? `${mode} · In pausa` : state.status === 'configuration' ? `${mode} · Verifica le Opzioni` :
    state.status !== 'running' ? `${mode} · Avvio…` : mode;
  field('status').textContent = state.id ? `${status} · ${state.title}` : 'Per le domande e il riascolto di una diretta: clic destro sull’icona → Studia in lingua originale.';
  let sync = 'Pausa e riascolto dal player sono disponibili se la scheda consente il controllo.';
  if (state.id && original) {
    sync = state.delay ? `Audio e video ritardati di ${state.delay} s per l’analisi. Aumentando il ritardo, l’immagine attende insieme all’audio.` :
      'Audio originale senza ritardo.';
    if (state.requestedDelay && !state.delay) sync += ' Il ritardo IA non è disponibile per questo player.';
    if (!state.hasMedia) sync += ' Pausa ferma solo l’ascolto; la diretta può proseguire.';
  } else if (state.id) {
    sync = state.delay ? `Doppiaggio e immagine ritardati di ${state.delay} s${state.studyDelay ? ` (di cui ${state.studyDelay} s per l’analisi)` : ''}.` :
      !state.hasMedia ? 'Solo audio. I tempi sono relativi alla sessione; Pausa ferma la traduzione.' :
      state.requestedDelay ? 'Ritardo immagine non disponibile per questo player. Doppiaggio in diretta.' : 'Video originale, senza ritardo.';
  }
  field('sync').textContent = sync;
  renderVoiceSource();
  field('dubbing-delay').hidden = state.mode !== 'translation';
  const total = state.id ? `Ritardo effettivo: ${state.delay} s. ` : '';
  field('delay-status').textContent = total + (state.requestedDelay && !state.delay ? 'Il player non supporta il ritardo. ' : '') +
    'La scelta vale anche per le prossime sessioni. Il ritardo non attiva l’analisi.';
  field('toggle').textContent = !state.id ? 'Pausa / Riprendi' : state.paused ? 'Riprendi' : 'Pausa';
  field('replay').textContent = state.id ? `Riascolta ${state.replaySeconds} s` : 'Riascolta';
  field('toggle').disabled = field('replay').disabled = false;
  field('switch-mode').hidden = !state.id;
  field('retry-voice').hidden = state.status !== 'configuration';
  field('switch-mode').textContent = original ? 'Passa al doppiaggio' : 'Ascolta l’originale';
  renderInsights(state);
  renderQuestions(state);
  renderSuggestion(state.suggestions);
  field('suggestion-example').disabled = !state.hasAssistant || state.busy;
  field('suggestion-example').title = state.hasAssistant ? 'Mette in pausa e chiede un esempio all’assistente' : 'Scegli una chiave per le risposte nelle Opzioni';
  field('ask-hint').textContent = state.id && !state.insights?.available ? 'Per fare domande scegli nelle Opzioni la chiave per le risposte e, in originale, quella per trascrivere. Sono utilizzabili appena salvi.' :
    original ? `La domanda mette in pausa l’ascolto. Il servizio scelto trascrive su richiesta gli ultimi ${state.replaySeconds} s di audio originale disponibili.` :
    state.id ? 'La domanda mette in pausa il player. La prima usa l’ultimo minuto visibile; le successive ampliano il contesto.' : 'Puoi scegliere i servizi per le risposte e la trascrizione nelle Opzioni.';
  field('submit').disabled = !state.insights?.available || state.busy;
  field('resume-study').disabled = !state.id || !state.paused;
  for (const btn of document.querySelectorAll('.quick')) btn.disabled = field('submit').disabled;
  field('notice').textContent = state.notice || (state.busy ? 'L’assistente sta rispondendo…' : '');
  field('delete').disabled = !selected || selected === active.id;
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

async function control(action, question, suggestionId) {
  field('notice').textContent = '';
  try {
    const id = active.id;
    if (action === 'ask' && id) {
      if (field('question-source').value !== id) refreshQuestions(id).catch(errorMessage);
      field('conversation').scrollTop = 0;
    }
    const tabId = active.tabId ?? (await chrome.tabs.query({ currentWindow: true, active: true }))[0]?.id;
    const state = await background({ type: 'control', id, tabId, action, question, suggestionId });
    if (id !== active.id) return;
    renderState(state);
    if (action === 'ask' && !suggestionId) field('question').value = '';
  } catch (error) { errorMessage(error); }
}

let displayedSuggestion;
function renderSuggestion(suggestions) {
  const item = suggestions?.item;
  field('suggestions').hidden = !suggestions;
  field('suggestion-status').textContent = item ? 'Questo passaggio potrebbe aiutarti. Puoi continuare ad ascoltare mentre scrivi.' : suggestions?.message || '';
  field('suggestion-retry').hidden = !suggestions?.retry;
  field('suggestion-item').hidden = !item;
  if (displayedSuggestion === item?.id) return;
  displayedSuggestion = item?.id;
  field('reflection').hidden = true;
  field('reflection-text').value = '';
  field('suggestion-question').textContent = item?.question || '';
  field('suggestion-source').textContent = item ? `${noteTime(item)} · Da: ${item.title} · ${item.location}` : '';
}
function respondToSuggestion(action, text) {
  return sessionCommand('suggestion', { action, suggestionId: displayedSuggestion, text });
}
field('try-reflection').onclick = () => { field('reflection').hidden = false; field('reflection-text').focus(); };
field('reflection').onsubmit = event => { event.preventDefault(); void respondToSuggestion('write', field('reflection-text').value); };
field('suggestion-example').onclick = () => {
  const item = active.suggestions?.item;
  if (item) void control('ask', `Fammi un esempio concreto per rispondere: ${item.question}`.slice(0, 4000), item.id);
};
field('suggestion-clear').onclick = () => respondToSuggestion('clear');
field('suggestion-dismiss').onclick = () => respondToSuggestion('dismiss');
field('suggestion-retry').onclick = () => respondToSuggestion('retry');

field('options').onclick = () => chrome.runtime.openOptionsPage();
async function sessionCommand(type, fields = {}) {
  const id = active.id;
  try {
    const result = await background({ type, id, ...fields });
    if (type === 'switch-mode' || active.id === id) renderState(result);
  } catch (error) {
    renderState(active);
    if (type === 'suggestion') field('suggestion-status').textContent = error.message;
    else errorMessage(error);
  }
}
field('switch-mode').onclick = async event => {
  const button = event.currentTarget;
  button.disabled = true;
  try { await sessionCommand('switch-mode'); } finally { button.disabled = false; }
};
field('analyze').onclick = () => sessionCommand('analyze');
field('retry-voice').onclick = () => sessionCommand('retry-voice');
field('auto-analysis').onchange = event => sessionCommand('automatic-analysis', { enabled: event.target.checked });
field('sessions').onchange = event => select(event.target.value).catch(errorMessage);
field('toggle').onclick = () => control('toggle');
field('resume-study').onclick = () => control('resume');
field('replay').onclick = () => control('replay');
field('ask').onsubmit = event => { event.preventDefault(); control('ask', field('question').value.trim()); };
for (const button of document.querySelectorAll('.quick')) button.onclick = () => control('ask', button.textContent);
field('more').onclick = () => { visibleCount += 80; renderCues(); };
field('export-all').onclick = async event => {
  const button = event.currentTarget;
  const status = field('export-status');
  button.disabled = true;
  try {
    const archive = await readStudyArchive();
    if (Object.values(archive).some(items => items.length)) {
      downloadFile(studyArchiveHtml(archive), 'text/html;charset=utf-8', `A margine - Archivio ${new Date().toISOString().slice(0, 10)}.html`);
      status.textContent = 'Download dell’archivio HTML avviato.';
    } else {
      status.textContent = 'Nessun materiale salvato da esportare.';
    }
  } catch (error) { status.textContent = error.message; }
  finally { button.disabled = false; }
};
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
    chrome.runtime.sendMessage({ target: 'panel', type: 'sessions' }).catch(() => {});
  } catch (error) { errorMessage(error); }
};

chrome.runtime.onMessage.addListener((message, sender) => {
  if (sender.id !== chrome.runtime.id || message?.target !== 'panel' || sender.tab) return;
  switch (message.type) {
    case 'state': renderState(message.state); break;
    case 'sessions': refreshSessions(true).catch(errorMessage); break;
    case 'insights': refreshInsights().catch(errorMessage); break;
    case 'questions': refreshQuestions().catch(errorMessage); break;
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

initDelays().catch(errorMessage);
initTranscriptChoices().catch(errorMessage);
Promise.all([refreshInsights(), refreshQuestions()]).catch(errorMessage);
try {
  renderState(await background({ type: 'state' }));
  await refreshSessions();
} catch (error) {
  // The archive is independent of capture, including during startup or a crash.
  await refreshSessions();
  errorMessage(error);
}
