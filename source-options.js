import { addMaterial, deleteMaterial, listInsights, listMaterials, listNotes, listQuestions, listSessions } from './transcripts.js';
import { editServices } from './service-settings.js';
import { sourceChoices } from './study-sources.js';

export function initSourceOptions(isSelected, setSelected) {
  const sources = document.getElementById('jevSources');
  const allSources = document.getElementById('jevAllSources');
  const input = document.getElementById('studyFile');
  const status = document.getElementById('materialStatus');
  let choices = new Map();
  let version = 0;

  function render() {
    const all = isSelected('all');
    allSources.checked = all;
    sources.replaceChildren(...Array.from(choices, ([value, text]) => {
      const row = document.createElement('div'), label = document.createElement('label');
      label.className = 'checkbox';
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.value = value;
      check.checked = all || isSelected(value);
      check.disabled = all;
      check.onchange = () => setSelected(value, check.checked);
      label.append(check, text);
      row.append(label);
      if (value.startsWith('document:')) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'btn-secondary';
        remove.textContent = 'Elimina';
        remove.setAttribute('aria-label', `Elimina ${text}`);
        remove.onclick = async () => {
          if (!confirm(`Eliminare dal browser «${text}»?`)) return;
          try {
            await editServices(config => { config.jevSources = config.jevSources.filter(id => id !== value); });
            setSelected(value, false);
            await deleteMaterial(value.slice('document:'.length));
            await refresh();
            status.textContent = 'Documento eliminato.';
          } catch (error) { status.textContent = error.message; }
        };
        row.append(remove);
      }
      return row;
    }));
  }
  allSources.onchange = () => {
    // Keep the individual choices so switching back restores the previous scope.
    setSelected('all', allSources.checked);
    render();
  };
  async function refresh() {
    const current = ++version;
    try {
      const [questions, notes, materials, sessions, insights] = await Promise.all([
        listQuestions(), listNotes(), listMaterials(), listSessions(), listInsights(),
      ]);
      if (version === current) { choices = sourceChoices({ questions, notes, materials, sessions, insights }); render(); }
    } catch (error) { status.textContent = error.message; }
  }
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      if (!/\.(txt|md)$/i.test(file.name) || file.size > 150000) throw new Error('Scegli un file .txt o .md fino a 150 KB.');
      const text = (await file.text()).trim();
      if (!text || text.includes('\0')) throw new Error('Il file non contiene testo leggibile.');
      await addMaterial({ id: crypto.randomUUID(), title: file.name, createdAt: Date.now(), text });
      await refresh();
      status.textContent = isSelected('all') ? 'Documento aggiunto. È incluso in «Tutte le fonti».' :
        'Documento aggiunto. Selezionalo tra le fonti e salva le opzioni per usarlo.';
    } catch (error) { status.textContent = error.message; }
    finally { input.value = ''; }
  };
  window.addEventListener('focus', refresh);
  chrome.runtime.onMessage.addListener(message => {
    if (message?.target === 'panel' && ['notes', 'questions', 'insights', 'sessions'].includes(message.type)) void refresh();
  });
  void refresh();
  return render;
}
