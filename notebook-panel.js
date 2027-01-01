import { listNotes } from './transcripts.js';
import { downloadFile, notebookHtml, noteTags, noteTime, youtubeSource, youtubeTimestampUrl } from './study-notes.js';

export function initNotebook(background) {
  const field = id => document.getElementById(id);
  const source = field('note-source');
  const editor = field('note-editor');
  const status = field('note-status');
  let groups = new Map();
  let editing = '';
  let revision = 0;

  const currentTab = async () => (await chrome.tabs.query({ currentWindow: true, active: true }))[0];
  const handle = action => async event => {
    try { await action(event); } catch (error) { status.textContent = error.message; }
  };

  function button(label, action) {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = label;
    element.onclick = handle(action);
    return element;
  }

  function edit(note) {
    editing = note?.id || '';
    editor.hidden = !note;
    if (note) {
      field('note-label').textContent = `Modifica appunto · ${noteTime(note)}`;
      field('note-body').value = note.text;
      field('note-tag').value = note.tag;
      field('note-body').focus();
    }
    render();
  }

  function row(note) {
    const li = document.createElement('li');
    const heading = document.createElement('strong');
    heading.textContent = [noteTime(note), note.tag].filter(Boolean).join(' · ');
    li.append(heading);
    for (const [type, text] of [['p', note.text], ['blockquote', note.input && `Originale: ${note.input}`],
      ['blockquote', note.output && `Traduzione: ${note.output}`]]) {
      if (!text) continue;
      const element = document.createElement(type);
      element.textContent = text;
      li.append(element);
    }
    const actions = document.createElement('div');
    actions.className = 'buttons';
    if (note.seekable || youtubeTimestampUrl(note)) {
      actions.append(button('Torna al punto', () => background({ type: 'revisit-note', id: note.id })));
    }
    const change = button(note.text ? 'Modifica' : 'Scrivi una nota', () => edit(note));
    change.disabled = !!editing;
    actions.append(change, button('Elimina', async () => {
      if (!confirm(`Eliminare l’appunto a ${noteTime(note)}?`)) return;
      await background({ type: 'delete-note', id: note.id });
      status.textContent = 'Appunto eliminato.';
    }));
    li.append(actions);
    return li;
  }

  function render() {
    const notes = groups.get(source.value) || [];
    field('notes').replaceChildren(...notes.map(row));
    field('export-notes').disabled = !notes.length;
    source.disabled = !!editing || !groups.size;
  }

  async function sourceInTab(tab) {
    const point = await chrome.tabs.sendMessage(tab.id, { type: 'note-point' }).catch(() => null);
    if (point?.sessionId && point.visible == null) return `session:${point.sessionId}`;
    const youtube = youtubeSource(point?.href || tab.url);
    if (youtube) return `youtube:${youtube.videoId}`;
    return point?.playerKey || (point?.sessionId && `session:${point.sessionId}`);
  }

  async function refresh({ followTab = false, tabId, sourceKey } = {}) {
    const version = ++revision;
    const [saved, tab] = await Promise.all([listNotes(), (followTab || sourceKey) && currentTab()]);
    let preferred;
    if (sourceKey && tab?.id === tabId) preferred = sourceKey;
    if (followTab && tab && saved.length) preferred = await sourceInTab(tab);
    if (version !== revision) return;
    groups = new Map();
    for (const note of saved) {
      if (!groups.has(note.sourceKey)) groups.set(note.sourceKey, []);
      groups.get(note.sourceKey).push(note);
    }
    if (editing && !saved.some(note => note.id === editing)) {
      editing = '';
      editor.hidden = true;
    }
    const key = !editing && groups.has(preferred) ? preferred : source.value;
    const options = Array.from(groups, ([value, notes]) => {
      const first = notes[0];
      const label = first.youtube ? first.title : `${first.title} · ${new Date(first.createdAt).toLocaleString()}`;
      return new Option(`${label} (${notes.length})`, value);
    });
    source.replaceChildren(...(options.length ? options : [new Option('Nessun appunto salvato', '')]));
    if (groups.has(key)) source.value = key;
    render();
  }

  field('note-tag').replaceChildren(new Option('Nessuna', ''), ...noteTags.map(tag => new Option(tag, tag)));
  field('cancel-note').onclick = () => edit(null);
  source.onchange = render;
  field('mark').onclick = handle(async () => {
    const tab = await currentTab();
    if (tab?.id == null) throw new Error('Seleziona la scheda del video.');
    status.textContent = await background({ type: 'mark', tabId: tab.id });
  });
  editor.onsubmit = handle(async event => {
    event.preventDefault();
    await background({ type: 'edit-note', id: editing, text: field('note-body').value.trim(), tag: field('note-tag').value });
    edit(null);
    status.textContent = 'Modifiche salvate.';
  });
  field('export-notes').onclick = handle(() => {
    const notes = groups.get(source.value);
    const title = notes[0].title;
    const name = title.replace(/[^\p{L}\p{N} -]/gu, '').trim().slice(0, 60) || 'Taccuino';
    const chronological = [...notes].sort((a, b) => a.time - b.time);
    downloadFile(notebookHtml(title, chronological), 'text/html;charset=utf-8', `A margine - ${name}.html`);
  });
  chrome.runtime.onMessage.addListener((message, sender) => {
    if (sender.id === chrome.runtime.id && !sender.tab && message?.target === 'panel' && message.type === 'notes') {
      refresh(message).catch(error => { status.textContent = error.message; });
    }
  });
  const follow = handle(() => refresh({ followTab: true }));
  chrome.tabs.onActivated.addListener(follow);
  follow();
}
