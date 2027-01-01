import { listSessions, readCues, deleteSession, cueText } from './transcripts.js';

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

function renderState(state = {}) {
  active = state;
  const status = state.paused ? 'In pausa' : state.status === 'running' ? 'In traduzione' : 'Connessione…';
  field('status').textContent = state.id ? `${status} · ${state.title}` : 'Clicca l’icona dell’estensione sulla scheda da tradurre.';
  field('sync').textContent = !state.id ? '' : state.delay ? `Immagine ritardata di ${state.delay} s.` :
    !state.hasMedia ? 'Solo audio. I tempi sono relativi alla sessione; Pausa ferma la traduzione.' :
    state.requestedDelay ? 'Ritardo immagine non disponibile per questo player. Doppiaggio in diretta.' : 'Video originale, senza ritardo.';
  field('toggle').textContent = state.paused ? 'Riprendi' : 'Pausa';
  field('replay').textContent = `Riascolta ${state.replaySeconds || 15} s`;
  field('toggle').disabled = field('replay').disabled = !state.id;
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
      context.textContent = `Contesto richiesto: ultimi ${turn.seconds / 60} min`;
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
    const state = await background({ type: 'control', id: active.id, action, question });
    renderState(state);
    if (action === 'ask') field('question').value = '';
  } catch (error) { errorMessage(error); }
}

field('options').onclick = () => chrome.runtime.openOptionsPage();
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
    const blob = new Blob([saved.map(cueText).join('\n\n')], { type: 'text/plain;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `trascrizione-${id}.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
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
  renderState(await background({ type: 'state' }));
  await refreshSessions();
} catch (error) {
  // The archive is independent of capture, including during startup or a crash.
  await refreshSessions();
  errorMessage(error);
}
