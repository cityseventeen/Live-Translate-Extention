import { editServices, putProfile, removeProfile, serviceNames } from './service-settings.js';

const field = id => document.getElementById(id);
const keyPages = { gemini: 'https://aistudio.google.com/apikey', openai: 'https://platform.openai.com/api-keys',
  openrouter: 'https://openrouter.ai/settings/keys', fal: 'https://fal.ai/dashboard/keys', jev: 'https://console.typesafe.ai/keys' };

export function initProfiles() {
  const selector = field('profileId'), provider = field('profileProvider');
  const name = field('profileName'), secret = field('profileSecret');
  const status = field('profileStatus'), testResult = field('testResult');
  let profiles = [], original;
  provider.replaceChildren(...Object.entries(serviceNames).map(([id, label]) => new Option(label, id)));

  function showProvider() {
    field('testKey').hidden = provider.value !== 'gemini';
    field('createKey').href = keyPages[provider.value];
    field('createKey').textContent = `Ottieni una chiave · ${serviceNames[provider.value]}`;
    testResult.textContent = '';
  }
  function select() {
    original = profiles.find(profile => profile.id === selector.value);
    provider.disabled = !!original;
    provider.value = original?.provider || 'gemini';
    name.value = original?.name || '';
    secret.value = original?.key || '';
    secret.type = 'password';
    field('toggleKey').textContent = 'Mostra';
    showProvider();
    field('deleteProfile').disabled = !original;
    status.textContent = testResult.textContent = '';
  }
  function refresh(config, selectId = selector.value) {
    profiles = config.keys;
    selector.replaceChildren(new Option('＋ Nuova chiave', ''), ...profiles.map(p => new Option(`${serviceNames[p.provider]} · ${p.name}`, p.id)));
    selector.value = profiles.some(p => p.id === selectId) ? selectId : '';
    const found = profiles.find(p => p.id === selector.value);
    const dirty = original && (name.value !== original.name || secret.value !== original.key);
    if (original?.id !== found?.id || (found && !dirty)) select();
  }
  function ensureCurrent(config, before) {
    if (before && !config.keys.some(p => p.id === before.id && p.key === before.key && p.name === before.name)) {
      throw new Error('Questa chiave è cambiata in un’altra finestra. Riselezionala prima di modificarla.');
    }
  }
  selector.onchange = select;
  provider.onchange = showProvider;
  field('toggleKey').onclick = () => {
    secret.type = secret.type === 'password' ? 'text' : 'password';
    field('toggleKey').textContent = secret.type === 'password' ? 'Mostra' : 'Nascondi';
  };
  field('profiles').onsubmit = async event => {
    event.preventDefault();
    const before = original;
    const profile = { id: before?.id || crypto.randomUUID(), provider: provider.value, name: name.value.trim(), key: secret.value.trim() };
    const button = event.submitter || field('profiles').querySelector('button.btn-primary');
    button.disabled = true;
    try {
      const config = await editServices(config => { ensureCurrent(config, before); putProfile(config, profile); });
      refresh(config, profile.id);
      select();
      status.textContent = 'Chiave salvata. Puoi sceglierla qui sotto. Se era già in uso, la sessione usa ora la chiave aggiornata.';
    } catch (error) { status.textContent = error.message; }
    finally { button.disabled = false; }
  };
  field('deleteProfile').onclick = async () => {
    const before = original;
    if (!before || !confirm(`Eliminare la chiave «${before.name}» e rimuoverla dalle attività che la usano?`)) return;
    try {
      refresh(await editServices(config => { ensureCurrent(config, before); removeProfile(config, before.id); }), '');
      status.textContent = 'Chiave eliminata.';
    } catch (error) { status.textContent = error.message; }
  };
  field('testKey').onclick = async event => {
    const key = secret.value.trim();
    if (!key) { testResult.textContent = 'Inserisci prima la chiave Google.'; return; }
    const button = event.currentTarget;
    button.disabled = true;
    testResult.textContent = 'Verifica…';
    try {
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', {
        signal: AbortSignal.timeout(8000), headers: { 'x-goog-api-key': key }, redirect: 'error', credentials: 'omit',
      });
      if (provider.value === 'gemini' && secret.value.trim() === key) testResult.textContent = res.ok ? 'Google accetta la chiave.' : `Google: HTTP ${res.status}.`;
    } catch { testResult.textContent = 'Impossibile contattare Google.'; }
    finally { button.disabled = false; }
  };
  select();
  return refresh;
}
