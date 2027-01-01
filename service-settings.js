import { builtInFalEndpoint, defaultFalEndpoint, falRouter, routedJevModel } from './fal-endpoints.js';

export const serviceNames = { gemini: 'Google Gemini', openai: 'OpenAI', openrouter: 'OpenRouter', fal: 'fal.ai', jev: 'Jev · TypeSafe' };
export const textProviders = ['openai', 'gemini', 'openrouter', 'fal'];
export const roleProviders = { voice: ['gemini', 'openai'], assistant: textProviders, asr: textProviders, jev: ['jev', 'fal', 'openrouter'] };
export const asrModels = { gemini: 'gemini-2.5-flash', openai: 'gpt-4o-mini-transcribe', openrouter: 'openai/whisper-large-v3', fal: defaultFalEndpoint.asr };
export const voiceModels = { gemini: ['gemini-3.5-live-translate-preview'], openai: ['gpt-4o-mini-tts', 'tts-1', 'tts-1-hd'] };
export const defaultJevModels = { jev: 'jev-latest', openrouter: routedJevModel };

// Stable ids make the existing voice and assistant assignments usable before
// the first edit, including installations with two different keys for one vendor.
export function serviceConfig(saved) {
  if (saved.services) {
    if (saved.services.jevModels) return saved.services;
    // Up to 2.6 the single Jev model and key belonged to TypeSafe.
    const { jevModel = '', selections, ...config } = saved.services;
    const jev = { ...selections.jev };
    for (const provider of ['fal', 'openrouter']) {
      const first = config.keys.find(key => key.provider === provider);
      if (first && !Object.hasOwn(jev, provider)) jev[provider] = first.id;
    }
    return { ...config, selections: { ...selections, jev }, jevProvider: 'jev', jevModels: { jev: jevModel } };
  }
  const config = { keys: [], selections: { voice: {}, assistant: {}, asr: {}, jev: {} },
    voiceProvider: saved.provider || 'gemini', assistantProvider: saved.assistantProvider || 'openai',
    asrProvider: 'auto', assistantModels: { ...saved.assistantModels }, asrModels: {}, voiceModels: {},
    jevProvider: 'jev', jevModels: {}, jevEnabled: false, jevSources: ['current'] };
  function migrate(role, provider, key, name) {
    if (!key) return;
    let profile = config.keys.find(item => item.provider === provider && item.key === key);
    if (!profile) {
      profile = { id: `${role}-${provider}`, provider, name, key };
      config.keys.push(profile);
    }
    config.selections[role][provider] = profile.id;
  }
  migrate('voice', 'gemini', saved.apiKey, 'Google · doppiaggio');
  migrate('voice', 'openai', saved.openaiKey, 'OpenAI · doppiaggio');
  for (const provider of textProviders) migrate('assistant', provider, saved.assistantKeys?.[provider], `${serviceNames[provider]} · assistente`);
  return config;
}

export function selectedProfile(config, role, provider) {
  return config.keys.find(item => item.provider === provider && item.id === config.selections[role][provider]);
}

export function selectedFalEndpoint(config, role) {
  if (config.falEndpoints?.[role]) return config.falEndpoints[role];
  const id = (role === 'asr' && config.asrModels.fal) || defaultFalEndpoint[role];
  return builtInFalEndpoint(role, id) || { id };
}

// Keep the old router model and remember custom overrides per endpoint.
export function modelSlot(provider, endpointId) {
  return provider === 'fal' && endpointId && endpointId !== falRouter ? `fal:${endpointId}` : provider;
}

export function sessionServices(config, mode) {
  const { voiceProvider: provider, assistantProvider, jevEnabled, jevProvider, jevSources } = config;
  const voiceKey = selectedProfile(config, 'voice', provider)?.key || '';
  const assistantKey = selectedProfile(config, 'assistant', assistantProvider)?.key || '';
  const auto = config.asrProvider === 'auto';
  const asrProvider = auto ? (mode === 'original' ? assistantProvider : provider) : config.asrProvider;
  const asrKey = auto ? (mode === 'original' ? assistantKey : voiceKey) : selectedProfile(config, 'asr', asrProvider)?.key || '';
  const falAssistant = assistantProvider === 'fal' ? selectedFalEndpoint(config, 'assistant') : null;
  const falAsr = asrProvider !== 'fal' ? null : auto ? builtInFalEndpoint('asr', defaultFalEndpoint.asr) : selectedFalEndpoint(config, 'asr');
  const falJev = jevProvider === 'fal' ? selectedFalEndpoint(config, 'jev') : null;
  const jevModel = config.jevModels[modelSlot(jevProvider, falJev?.id)] || (falJev ? falJev.model?.fallback : defaultJevModels[jevProvider]) || '';
  return { provider, apiKey: provider === 'gemini' ? voiceKey : '', openaiKey: provider === 'openai' ? voiceKey : '',
    voiceModel: config.voiceModels[provider] || voiceModels[provider][0],
    assistantProvider, assistantKey, assistantModel: config.assistantModels[modelSlot(assistantProvider, falAssistant?.id)] || '', falAssistant,
    asrProvider, asrKey, asrModel: falAsr?.id || (!auto && config.asrModels[asrProvider]) || asrModels[asrProvider], falAsr,
    jevEnabled, jevProvider, jevSources, jevModel, falJev,
    jevKey: (jevEnabled && selectedProfile(config, 'jev', jevProvider)?.key) || '' };
}

export function putProfile(config, profile) {
  if (!Object.hasOwn(serviceNames, profile.provider) || !profile.key.trim() || !profile.name.trim()) throw new Error('Inserisci nome e chiave.');
  const existing = config.keys.find(item => item.id === profile.id);
  if (existing) {
    if (existing.provider !== profile.provider) throw new Error('Il servizio di una chiave salvata non può cambiare.');
    Object.assign(existing, profile);
  } else {
    const first = !config.keys.some(item => item.provider === profile.provider);
    config.keys.push(profile);
    for (const [role, providers] of Object.entries(roleProviders)) {
      if (first && providers.includes(profile.provider) && config.selections[role][profile.provider] === undefined) {
        config.selections[role][profile.provider] = profile.id;
      }
    }
  }
}

export function removeProfile(config, id) {
  config.keys = config.keys.filter(item => item.id !== id);
  for (const selections of Object.values(config.selections)) {
    for (const provider of Object.keys(selections)) if (selections[provider] === id) selections[provider] = '';
  }
}

export async function editServices(edit, preferences = {}) {
  // Options can be open in multiple windows. Patch the latest vault under
  // one origin-wide lock rather than writing back a stale copy of every key.
  await navigator.locks.request('a-margine-services', async () => {
    const saved = await chrome.storage.local.get(['services', 'apiKey', 'openaiKey', 'assistantKeys', 'assistantModels',
      'provider', 'assistantProvider', 'targetLanguageCode']);
    const config = serviceConfig(saved);
    edit(config);
    const update = { services: config, ...preferences };
    if (!saved.services) {
      Object.assign(update, { apiKey: '', openaiKey: '', assistantKeys: {} });
      if (!saved.targetLanguageCode && saved.apiKey && !update.targetLanguageCode) update.targetLanguageCode = 'vi';
    }
    await chrome.storage.local.set(update);
  });
  // Await the live capture as well as persistence. An immediate next click on
  // Ask must not race the storage change notification or use the previous key.
  const reply = await chrome.runtime.sendMessage({ target: 'background', type: 'apply-settings' });
  if (!reply?.ok) throw new Error(`Scelte salvate, ma sessione non aggiornata: ${reply?.error || 'servizio non disponibile'}.`);
  return (await chrome.storage.local.get('services')).services;
}
