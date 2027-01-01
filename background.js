import { defaults, loadSettings, presentationDelay, sessionSettings, translationKey } from './settings.js';
import { addNote, deleteNote, editNote, getNote, readContext } from './transcripts.js';
import { makeStudyNote, noteTags, noteTime, youtubeTimestampUrl } from './study-notes.js';
import { initTabPanels } from './tab-panels.js';

const OFFSCREEN = chrome.runtime.getURL('offscreen.html');
const PANEL = chrome.runtime.getURL('panel.html');
const OPTIONS = chrome.runtime.getURL('options.html');
const MENU = {
  original: 'Studia in lingua originale', mark: 'Segna qui', panel: 'Apri taccuino e trascrizioni',
  toggle: 'Pausa / Riprendi', replay: 'Riascolta gli ultimi secondi', more: 'Doppiaggio e domande vocali',
  translation: 'Avvia il doppiaggio', clarify: 'Non ho capito', expand: 'Approfondisci',
};
chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
const openTabPanel = initTabPanels();
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    // Chrome shows at most six top-level items on an extension action.
    for (const [id, title] of Object.entries(MENU)) {
      const parentId = ['translation', 'clarify', 'expand'].includes(id) ? 'more' : undefined;
      chrome.contextMenus.create({ id, title, parentId, contexts: ['action'] });
    }
  });
});

const active = async () => (await chrome.storage.session.get('active')).active;
const hasOffscreen = async () => (await chrome.runtime.getContexts({
  contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [OFFSCREEN],
})).length > 0;
const panelEvent = message => chrome.runtime.sendMessage({ target: 'panel', ...message }).catch(() => {});
let lifecycle = Promise.resolve();
function serialize(operation) {
  const next = lifecycle.then(operation);
  lifecycle = next.catch(() => {});
  return next;
}

async function offscreen(type, id, fields = {}) {
  const reply = await chrome.runtime.sendMessage({ target: 'offscreen', type, id, ...fields });
  if (!reply?.ok) throw new Error(reply?.error || 'Documento audio non disponibile.');
  return reply.value;
}

async function tabMessage(item, message) {
  return chrome.tabs.sendMessage(item.tabId, { id: item.id, ...message }).catch(() => null);
}

async function badge(tabId, text, title) {
  const color = text === 'ON' ? '#16a34a' : '#b45309';
  await Promise.allSettled([
    chrome.action.setBadgeText({ tabId, text }), chrome.action.setBadgeBackgroundColor({ tabId, color }),
    chrome.action.setTitle({ tabId, title: title || chrome.runtime.getManifest().action.default_title }),
  ]);
}

async function problem(tabId, text, item) {
  await badge(tabId, '!', text);
  await panelEvent({ type: 'notice', text });
  if (item) await tabMessage(item, { type: 'notice', text });
}

async function requestFromPage(item, message) {
  const existing = await tabMessage(item, message);
  if (existing) return existing;
  try {
    const target = { tabId: item.tabId };
    await chrome.scripting.insertCSS({ target, files: ['content.css'] });
    await chrome.scripting.executeScript({ target, files: ['media.js', 'page-transcript.js', 'content.js'] });
    return await tabMessage(item, message);
  } catch {
    return null; // restricted document: tab audio and session-relative cues still work
  }
}

const attach = item => requestFromPage(item, { type: 'attach', mode: item.mode, delay: item.delaySeconds,
  transcriptLanguage: item.transcriptLanguage });

const transcriptLanguage = settings => settings.videoOverview || (settings.mode === 'translation' && settings.preferPageTranscript) ?
  settings.targetLanguageCode : '';

async function markMoment(tabId) {
  const [page, item] = await Promise.all([requestFromPage({ tabId }, { type: 'note-point' }), active()]);
  if (page?.error) throw new Error(page.error);
  const sameTab = item && item.tabId === tabId;
  const clock = sameTab && page?.visible == null ? await offscreen('note-clock', item.id) : null;
  const note = makeStudyNote(tabId, page, clock);
  if (sameTab) note.sessionId = item.id;
  const epoch = note.clock === 'media' ? page.epoch : clock.epoch;
  if (sameTab && item.mode !== 'original' && epoch && (note.clock === 'session' || page.sessionId === item.id)) {
    const cues = await readContext(item.id, epoch, note.time, 30);
    const last = cues.at(-1);
    note.input = last?.input?.trim().slice(-1000) || '';
    note.output = last?.output?.trim().slice(-1000) || '';
  }
  await addNote(note);
  const text = `Segnato · ${noteTime(note)}`;
  await Promise.all([panelEvent({ type: 'notes', tabId, sourceKey: note.sourceKey }),
    tabMessage({ tabId }, { type: 'note-saved', text })]);
  return text;
}

async function revisitNote(id) {
  const note = await getNote(id);
  if (!note) throw new Error('Questo appunto è stato eliminato.');
  if (note.playerKey && note.clock === 'media') {
    const reply = await tabMessage(note, { type: 'seek-note', time: note.time, playerKey: note.playerKey });
    if (reply?.sought) {
      const tab = await chrome.tabs.update(note.tabId, { active: true });
      await chrome.windows.update(tab.windowId, { focused: true });
      return;
    }
  }
  const url = youtubeTimestampUrl(note);
  if (!url) throw new Error('Il punto non è più raggiungibile nel player originale. L’appunto resta nel taccuino.');
  await chrome.tabs.create({ url });
}

function initialMedia() {
  return { epoch: crypto.randomUUID(), sampledAt: 0, hasMedia: false, position: null,
    visible: null, rate: 1, paused: false, ended: false, delay: 0 };
}

async function start(tab, previous, mode) {
  const settings = sessionSettings(await loadSettings(), mode);
  if (previous) await stop(previous);
  // Stream IDs are short-lived. Obtain one after any previous transcript drain.
  const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
  const item = { id: crypto.randomUUID(), tabId: tab.id, title: tab.title || 'Scheda', mode: settings.mode,
    delaySeconds: presentationDelay(settings, settings.mode), replaySeconds: settings.replaySeconds,
    transcriptLanguage: transcriptLanguage(settings) };
  await chrome.storage.session.set({ active: item, lastNotice: '' });
  try {
    if (!(await hasOffscreen())) await chrome.offscreen.createDocument({
      url: 'offscreen.html', reasons: ['USER_MEDIA', 'AUDIO_PLAYBACK'],
      justification: 'Monitor and replay recent tab audio for study, with optional dubbing and spoken answers.',
    });
    const media = await attach(item) || initialMedia();
    await offscreen('start', item.id, { ...item, settings, streamId, media });
    await badge(tab.id, 'ON', settings.mode === 'original' ? 'A margine — studio in originale · clic per terminare' : 'A margine — doppiaggio · clic per terminare');
    await panelEvent({ type: 'sessions' });
    if (settings.mode === 'translation' && !translationKey(settings)) await chrome.runtime.openOptionsPage();
  } catch (error) {
    await stop(item, error.message);
  }
}

async function stop(item, error = '') {
  if ((await active())?.id !== item.id) return;
  await tabMessage(item, { type: 'status', state: error ? 'error' : 'stopped', message: error });
  if (await hasOffscreen()) {
    try {
      const warning = await offscreen('stop', item.id);
      error = error || warning || '';
    } catch { /* a failed start may already have released its capture */ }
    finally { await chrome.offscreen.closeDocument().catch(() => {}); }
  }
  await finalize(item, error);
}

async function finalize(item, error) {
  await chrome.storage.session.remove('active');
  await chrome.storage.session.set({ lastNotice: error });
  await badge(item.tabId, error ? 'ERR' : '', error);
  await tabMessage(item, { type: 'status', state: error ? 'error' : 'stopped', message: error });
  await panelEvent({ type: 'ended', id: item.id, text: error });
}

chrome.action.onClicked.addListener(tab => {
  serialize(async () => {
    const item = await active();
    if (item?.tabId === tab.id) await stop(item);
    else await start(tab, item);
  }).catch(error => problem(tab.id, error.message));
});

async function control(item, action, question, spoken, suggestionId) {
  if (!['toggle', 'resume', 'replay', 'ask'].includes(action)) throw new Error('Comando sconosciuto.');
  if (action === 'ask' && (!question?.trim() || question.length > 4000)) throw new Error('Scrivi una domanda (massimo 4000 caratteri).');
  if (item.mode === 'original' && action === 'replay') {
    const native = await tabMessage(item, { type: 'native-control', action, seconds: item.replaySeconds });
    if (native?.done) return offscreen('state', item.id);
  }
  const reply = await tabMessage(item, { type: 'control', action: ['replay', 'ask'].includes(action) ? 'pause' : action });
  if (reply?.error) throw new Error(reply.error);
  return offscreen('control', item.id, { action, media: reply?.media, question, spoken: !!spoken, suggestionId });
}

async function withoutCapture(tabId, action) {
  if (!['toggle', 'replay'].includes(action)) throw new Error('Per le domande scegli «Studia in lingua originale» o avvia il doppiaggio.');
  const { replaySeconds } = await loadSettings();
  const reply = await requestFromPage({ tabId }, { type: 'native-control', action, seconds: replaySeconds });
  if (reply?.error) throw new Error(reply.error);
  if (!reply?.done) throw new Error('Il player non consente questo comando. Per conservare i prossimi secondi scegli «Studia in lingua originale» dal menu dell’icona.');
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const key = info.menuItemId;
  if (key === 'mark') {
    markMoment(tab.id).catch(error => problem(tab.id, error.message));
    return;
  }
  if (key === 'panel') {
    if (tab?.id != null) openTabPanel(tab).catch(error => problem(tab.id, error.message));
    return;
  }
  if (key === 'original' || key === 'translation') {
    serialize(async () => {
      const item = await active();
      if (item?.tabId !== tab.id || item.mode !== key) await start(tab, item, key);
    }).catch(error => problem(tab.id, error.message));
    return;
  }
  (async () => {
    const item = await active();
    const ask = key === 'clarify' || key === 'expand';
    try {
      if (item?.tabId !== tab.id) await withoutCapture(tab.id, key);
      else await control(item, ask ? 'ask' : key, MENU[key], ask);
    } catch (error) { await problem(tab.id, error.message, item?.tabId === tab.id ? item : null); }
  })();
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'mark-moment' && tab?.id != null) markMoment(tab.id).catch(error => problem(tab.id, error.message));
});

chrome.tabs.onRemoved.addListener(tabId => {
  serialize(async () => {
    const item = await active();
    if (item?.tabId === tabId) await stop(item);
  });
});

async function configureActive() {
  const item = await active();
  if (!item) return;
  const settings = sessionSettings(await loadSettings(), item.mode);
  const delaySeconds = presentationDelay(settings, item.mode);
  const retime = delaySeconds !== item.delaySeconds;
  const updated = { ...item, delaySeconds, replaySeconds: settings.replaySeconds, transcriptLanguage: transcriptLanguage(settings) };
  const readChanged = updated.transcriptLanguage !== item.transcriptLanguage;
  const media = retime || readChanged ? await attach(updated) : undefined;
  await offscreen('configure', item.id, { settings, media, retime });
  if (retime || readChanged || item.replaySeconds !== settings.replaySeconds) await chrome.storage.session.set({ active: updated });
}

chrome.storage.local.onChanged.addListener(changes => {
  if (!Object.keys(changes).some(key => key !== 'startMode' && Object.hasOwn(defaults, key))) return;
  serialize(configureActive).catch(error => panelEvent({ type: 'notice', text: `Impossibile aggiornare la sessione: ${error.message}` }));
});

chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (!change.status) return;
  serialize(async () => {
    const item = await active();
    if (item?.tabId !== tabId) return;
    if (change.status === 'loading') await offscreen('detached', item.id);
    if (change.status === 'complete' && await attach(item)) {
      await tabMessage(item, { type: 'status', state: 'running' });
    }
  });
});

async function receive(message, sender) {
  if ((sender.url === OPTIONS || sender.url === PANEL) && message.type === 'apply-settings') return serialize(configureActive);
  if (sender.url === PANEL) {
    switch (message.type) {
      case 'state': return serialize(panelState);
      case 'switch-mode': return serialize(async () => {
        const item = await active();
        if (!item || item.id !== message.id) throw new Error('La sessione è terminata.');
        const mode = item.mode === 'original' ? 'translation' : 'original';
        await start(await chrome.tabs.get(item.tabId), item, mode);
        return panelState();
      });
      case 'mark': return markMoment(message.tabId);
      case 'revisit-note': return revisitNote(message.id);
      case 'edit-note':
        if (typeof message.text !== 'string' || message.text.length > 4000 || (message.tag !== '' && !noteTags.includes(message.tag))) {
          throw new Error('Controlla il testo (massimo 4000 caratteri) e l’etichetta.');
        }
        await editNote(message.id, message.text, message.tag);
        return panelEvent({ type: 'notes' });
      case 'delete-note':
        await deleteNote(message.id);
        return panelEvent({ type: 'notes' });
    }
    const item = await active();
    if (!item && !message.id && message.type === 'control') {
      await withoutCapture(message.tabId, message.action);
      return {};
    }
    if (!item || item.id !== message.id) throw new Error('Avvia una sessione di studio sulla scheda.');
    if (message.type === 'retry-voice') return offscreen('retry-voice', item.id);
    if (message.type === 'suggestion') return offscreen('suggestion', item.id, { action: message.action, suggestionId: message.suggestionId, text: message.text });
    if (message.type === 'analyze' || message.type === 'automatic-analysis') {
      const media = await tabMessage(item, { type: 'snapshot' });
      return offscreen(message.type, item.id, { enabled: message.enabled === true, media });
    }
    return control(item, message.action, message.question, false, message.suggestionId);
  }
  const item = await active();
  if (sender.url !== OFFSCREEN || !item || item.id !== message.id || item.tabId !== message.tabId) return;
  switch (message.type) {
    case 'ended': case 'error':
      return serialize(() => stop(item, message.type === 'error' ? message.text : ''));
    case 'caption':
      return tabMessage(item, { type: 'caption', input: message.input, output: message.output });
    case 'suggestion-ready':
      return tabMessage(item, { type: 'suggestion-ready' });
    case 'status':
      if (message.state === 'running') await badge(item.tabId, 'ON', `A margine — ${item.mode === 'original' ? 'studio in originale' : 'doppiaggio'} · clic per terminare`);
      return tabMessage(item, { type: 'status', state: message.state });
    case 'notice':
      return problem(item.tabId, message.text, item);
  }
}

async function panelState() {
  const item = await active();
  if (!item) return { notice: (await chrome.storage.session.get('lastNotice')).lastNotice };
  if (await hasOffscreen()) return offscreen('state', item.id);
  const notice = item.mode === 'original' ? 'La cattura si è interrotta. Riavvia lo studio per riprendere il riascolto.' :
    'La cattura si è interrotta. La trascrizione salvata è disponibile.';
  await finalize(item, notice);
  return { notice };
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.target !== 'background' || sender.id !== chrome.runtime.id) return;
  receive(message, sender).then(value => respond({ ok: true, value }), error => respond({ ok: false, error: error.message }));
  return true;
});
