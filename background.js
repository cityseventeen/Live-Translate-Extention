import { loadSettings, translationKey } from './settings.js';

const OFFSCREEN = chrome.runtime.getURL('offscreen.html');
const PANEL = chrome.runtime.getURL('panel.html');
const MENU = {
  panel: 'Apri pannello e trascrizioni', toggle: 'Pausa / Riprendi',
  replay: 'Riascolta gli ultimi secondi', clarify: 'Non ho capito', expand: 'Approfondisci',
};
chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    for (const [id, title] of Object.entries(MENU)) chrome.contextMenus.create({ id, title, contexts: ['action'] });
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
    chrome.action.setTitle({ tabId, title: title || 'Avvia / ferma la traduzione' }),
  ]);
}

async function problem(tabId, text, item) {
  await badge(tabId, '!', text);
  await panelEvent({ type: 'notice', text });
  if (item) await tabMessage(item, { type: 'notice', text });
}

async function attach(item) {
  try {
    const target = { tabId: item.tabId };
    await chrome.scripting.insertCSS({ target, files: ['content.css'] });
    await chrome.scripting.executeScript({ target, files: ['media.js', 'content.js'] });
    return await tabMessage(item, { type: 'attach', delay: item.delaySeconds });
  } catch {
    return null; // restricted document: tab audio and session-relative cues still work
  }
}

function initialMedia() {
  return { epoch: crypto.randomUUID(), sampledAt: 0, hasMedia: false, position: null,
    visible: null, rate: 1, paused: false, ended: false, delay: 0 };
}

async function start(tab, previous) {
  const settings = await loadSettings();
  if (!translationKey(settings)) {
    await chrome.runtime.openOptionsPage();
    return;
  }
  settings.assistantKey = settings.assistantKeys[settings.assistantProvider] || '';
  settings.assistantModel = settings.assistantModels[settings.assistantProvider] || '';
  delete settings.assistantKeys;
  delete settings.assistantModels;
  if (previous) await stop(previous);
  // Stream IDs are short-lived. Obtain one after any previous transcript drain.
  const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
  const item = { id: crypto.randomUUID(), tabId: tab.id, title: tab.title || 'Scheda', delaySeconds: settings.delaySeconds };
  await chrome.storage.session.set({ active: item, lastNotice: '' });
  try {
    if (!(await hasOffscreen())) await chrome.offscreen.createDocument({
      url: 'offscreen.html', reasons: ['USER_MEDIA', 'AUDIO_PLAYBACK'],
      justification: 'Capture the selected tab, translate its audio and play dubbing, replay and spoken answers.',
    });
    const media = await attach(item) || initialMedia();
    await offscreen('start', item.id, { ...item, settings, streamId, media });
    await badge(tab.id, 'ON');
    await panelEvent({ type: 'sessions' });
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

async function control(item, action, question, spoken) {
  if (!['toggle', 'replay', 'ask'].includes(action)) throw new Error('Comando sconosciuto.');
  if (action === 'ask' && (!question?.trim() || question.length > 4000)) throw new Error('Scrivi una domanda (massimo 4000 caratteri).');
  const reply = await tabMessage(item, { type: 'control', action: action === 'toggle' ? 'toggle' : 'pause' });
  if (reply?.error) throw new Error(reply.error);
  return offscreen('control', item.id, { action, media: reply?.media, question, spoken: !!spoken });
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const key = info.menuItemId;
  if (key === 'panel') {
    // open() needs the menu's user gesture (before any await).
    chrome.sidePanel.open({ windowId: tab.windowId }).catch(error => problem(tab.id, error.message));
    return;
  }
  (async () => {
    const item = await active();
    if (item?.tabId !== tab.id) return problem(tab.id, 'Avvia la traduzione su questa scheda con un clic sull’icona.');
    const ask = key === 'clarify' || key === 'expand';
    try { await control(item, ask ? 'ask' : key, MENU[key], ask); }
    catch (error) { await problem(tab.id, error.message, item); }
  })();
});

chrome.tabs.onRemoved.addListener(tabId => {
  serialize(async () => {
    const item = await active();
    if (item?.tabId === tabId) await stop(item);
  });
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
  if (sender.url === PANEL && message.type === 'state') return serialize(panelState);
  const item = await active();
  if (sender.url === PANEL) {
    if (!item || item.id !== message.id) throw new Error('Avvia la traduzione su una scheda.');
    return control(item, message.action, message.question, false);
  }
  if (sender.url !== OFFSCREEN || !item || item.id !== message.id || item.tabId !== message.tabId) return;
  switch (message.type) {
    case 'ended': case 'error':
      return serialize(() => stop(item, message.type === 'error' ? message.text : ''));
    case 'caption':
      return tabMessage(item, { type: 'caption', input: message.input, output: message.output });
    case 'status':
      return tabMessage(item, { type: 'status', state: message.state });
    case 'notice':
      return problem(item.tabId, message.text, item);
  }
}

async function panelState() {
  const item = await active();
  if (!item) return { notice: (await chrome.storage.session.get('lastNotice')).lastNotice };
  if (await hasOffscreen()) return offscreen('state', item.id);
  const notice = 'La cattura si è interrotta. La trascrizione salvata è disponibile.';
  await finalize(item, notice);
  return { notice };
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.target !== 'background' || sender.id !== chrome.runtime.id) return;
  receive(message, sender).then(value => respond({ ok: true, value }), error => respond({ ok: false, error: error.message }));
  return true;
});
