import { delayChoices, fillDelaySelect, loadSettings } from './settings.js';
import { asrModels, assistantModelSlot, defaultJevModel, editServices, roleProviders, selectedFalEndpoint, selectedProfile, serviceNames, voiceModels } from './service-settings.js';
import { falInnerModel } from './fal-endpoints.js';
import { initFalField } from './fal-options.js';
import { TEXT_MODELS } from './providers.js';
import { initModelPicker } from './model-picker.js';
import { initProfiles } from './profile-options.js';
import { initSourceOptions } from './source-options.js';

// BCP-47 codes supported by the Live Translate model.
const LANGUAGES = [
  ['vi', 'Vietnamese'],
  ['en', 'English'],
  ['af', 'Afrikaans'], ['ak', 'Akan'], ['sq', 'Albanian'], ['am', 'Amharic'],
  ['ar', 'Arabic'], ['hy', 'Armenian'], ['az', 'Azerbaijani'], ['eu', 'Basque'],
  ['be', 'Belarusian'], ['bn', 'Bengali'], ['bg', 'Bulgarian'], ['my', 'Burmese (Myanmar)'],
  ['ca', 'Catalan'], ['zh-Hans', 'Chinese (Simplified)'], ['zh-Hant', 'Chinese (Traditional)'],
  ['hr', 'Croatian'], ['cs', 'Czech'], ['da', 'Danish'], ['nl', 'Dutch'],
  ['et', 'Estonian'], ['fil', 'Filipino'], ['fi', 'Finnish'], ['fr', 'French'],
  ['gl', 'Galician'], ['ka', 'Georgian'], ['de', 'German'], ['el', 'Greek'],
  ['gu', 'Gujarati'], ['ha', 'Hausa'], ['he', 'Hebrew'], ['hi', 'Hindi'],
  ['hu', 'Hungarian'], ['is', 'Icelandic'], ['id', 'Indonesian'], ['it', 'Italian'],
  ['ja', 'Japanese'], ['jv', 'Javanese'], ['kn', 'Kannada'], ['kk', 'Kazakh'],
  ['km', 'Khmer'], ['rw', 'Kinyarwanda'], ['ko', 'Korean'], ['lo', 'Lao'],
  ['lv', 'Latvian'], ['lt', 'Lithuanian'], ['mk', 'Macedonian'], ['ms', 'Malay'],
  ['ml', 'Malayalam'], ['mr', 'Marathi'], ['mn', 'Mongolian'], ['ne', 'Nepali'],
  ['no', 'Norwegian'], ['fa', 'Persian'], ['pl', 'Polish'], ['pt-BR', 'Portuguese (Brazil)'],
  ['pt-PT', 'Portuguese (Portugal)'], ['pa', 'Punjabi'], ['ro', 'Romanian'], ['ru', 'Russian'],
  ['sr', 'Serbian'], ['sd', 'Sindhi'], ['si', 'Sinhala'], ['sk', 'Slovak'],
  ['sl', 'Slovenian'], ['es', 'Spanish'], ['su', 'Sundanese'], ['sw', 'Swahili'],
  ['sv', 'Swedish'], ['ta', 'Tamil'], ['te', 'Telugu'], ['th', 'Thai'],
  ['tr', 'Turkish'], ['uk', 'Ukrainian'], ['ur', 'Urdu'], ['uz', 'Uzbek'],
  ['zu', 'Zulu'],
];

const field = id => document.getElementById(id);
const settings = await loadSettings();
const refreshProfiles = initProfiles();
let draft = structuredClone(settings.services);
const pending = new Map();
const owners = { assistant: 'assistantProvider', asr: 'asrProvider', voice: 'provider' };
const providerFor = role => role === 'jev' ? 'jev' : draft[`${role}Provider`];
const pickers = {};
for (const [role, id] of Object.entries({ assistant: 'modelPicker', asr: 'asrPicker', jev: 'jevPicker' })) {
  pickers[role] = initModelPicker(field(id), role);
}
for (const role of ['assistant', 'asr']) {
  const options = roleProviders[role].map(id => new Option(serviceNames[id], id));
  if (role === 'asr') options.unshift(new Option('Automatico · segue la modalità', 'auto'));
  field(owners[role]).replaceChildren(...options);
}
field('targetLanguage').replaceChildren(...LANGUAGES.map(([code, name]) => new Option(`${name} (${code})`, code)));
for (const key of Object.keys(delayChoices)) fillDelaySelect(field(key));
const general = ['startMode', 'targetLanguageCode', 'echoTargetLanguage', 'bufferMode', 'delaySeconds', 'studyDelaySeconds', 'replaySeconds'];
const control = key => field(key === 'targetLanguageCode' ? 'targetLanguage' : key);
function valueOf(key) {
  const input = control(key);
  if (input.type === 'checkbox') return input.checked;
  return typeof settings[key] === 'number' ? Number(input.value) : input.value;
}
function showValue(key, value) {
  const input = control(key);
  if (input.type === 'checkbox') input.checked = value;
  else input.value = value;
}
for (const key of general) showValue(key, settings[key]);

function stage(id, edit) {
  pending.set(id, edit);
  edit(draft);
  field('savedNote').textContent = 'Modifiche da salvare.';
}
const renderSources = initSourceOptions(value => draft.jevSources.includes(value), (value, checked) => {
  stage(`source:${value}`, config => {
    const selected = new Set(config.jevSources);
    if (checked) selected.add(value); else selected.delete(value);
    config.jevSources = [...selected];
  });
});

const falFields = {};
for (const [role, id, status] of [['assistant', 'falEndpoint', 'falEndpointStatus'], ['asr', 'asrModel', 'falAsrStatus']]) {
  falFields[role] = initFalField(role, field(id), field(status), selection => {
    stage(`fal:${role}`, config => { (config.falEndpoints ??= {})[role] = selection; });
  }, () => { if (role === 'assistant') renderAssistantModel(); });
}

const defaultModelHint = field('modelHint').textContent;
function renderAssistantModel() {
  const provider = draft.assistantProvider;
  const endpoint = provider === 'fal' ? selectedFalEndpoint(draft, 'assistant') : null;
  const model = endpoint?.model;
  const router = model?.catalog === 'openrouter';
  const catalog = !endpoint || router || !!model?.choices?.length;
  field('modelPicker').hidden = !!endpoint && !model;
  field('showModels').hidden = !catalog;
  field('falRouter').hidden = !router;
  field('assistantModelLabel').textContent = endpoint ? 'Modello interno dell’endpoint' : 'Modello di testo (facoltativo)';
  field('modelHint').textContent = !endpoint ? defaultModelHint : model?.required && !model.fallback ?
    'Questo endpoint richiede un ID di modello.' : 'Lascia vuoto per usare il modello predefinito dell’endpoint.';
  field('assistantModel').value = draft.assistantModels[assistantModelSlot(provider, endpoint?.id)] || '';
  pickers.assistant(catalog ? provider : null, selectedProfile(draft, 'assistant', provider)?.key || '',
    endpoint ? model?.fallback : TEXT_MODELS[provider], endpoint);
}

function renderServices() {
  for (const [role, id] of Object.entries(owners)) field(id).value = providerFor(role);
  field('jevEnabled').checked = draft.jevEnabled;
  field('asrSettings').hidden = draft.asrProvider === 'auto';
  field('falEndpointSettings').hidden = draft.assistantProvider !== 'fal';
  field('falAsrHelp').hidden = draft.asrProvider !== 'fal';
  field('asrPicker').querySelector('button').textContent = draft.asrProvider === 'fal' ? 'Esempi' : 'Mostra tutti';
  field('asrModelLabel').textContent = draft.asrProvider === 'fal' ? 'Endpoint fal.ai di trascrizione' : 'Modello di trascrizione';
  for (const role of Object.keys(roleProviders)) {
    const provider = providerFor(role);
    const profile = selectedProfile(draft, role, provider);
    const select = field(`${role}Key`);
    select.replaceChildren(new Option('Nessuna chiave', ''), ...draft.keys.filter(p => p.provider === provider).map(p => new Option(p.name, p.id)));
    select.value = profile?.id || '';
    const model = field(`${role}Model`);
    if (role === 'voice') {
      const ids = voiceModels[provider];
      model.replaceChildren(...ids.map(id => new Option(id, id)));
      model.value = draft.voiceModels[provider] || ids[0];
    } else if (role === 'assistant') {
      renderAssistantModel();
    } else {
      model.value = role === 'jev' ? draft.jevModel : draft[`${role}Models`][provider] || '';
      const fallback = role === 'jev' ? defaultJevModel : asrModels[provider];
      pickers[role](provider, profile?.key || '', fallback);
    }
    falFields[role]?.show(provider === 'fal' ? selectedFalEndpoint(draft, role) : null);
  }
  renderSources();
}
function refresh(config) {
  draft = structuredClone(config);
  for (const edit of pending.values()) edit(draft);
  refreshProfiles(config);
  renderServices();
}
for (const [role, id] of Object.entries(owners)) {
  field(id).onchange = event => {
    const value = event.target.value;
    stage(id, config => { config[`${role}Provider`] = value; });
    renderServices();
  };
}
for (const role of Object.keys(roleProviders)) {
  field(`${role}Key`).onchange = event => {
    const provider = providerFor(role), id = event.target.value;
    stage(`key:${role}:${provider}`, config => {
      config.selections[role][provider] = config.keys.some(p => p.provider === provider && p.id === id) ? id : '';
    });
    renderServices();
  };
  const rememberModel = event => {
    const provider = providerFor(role), model = event.target.value.trim();
    if (role === 'asr' && provider === 'fal') return; // the field holds an endpoint
    const slot = role === 'assistant' ? assistantModelSlot(provider, selectedFalEndpoint(draft, 'assistant').id) : provider;
    stage(`model:${role}:${slot}`, config => {
      if (role === 'jev') config.jevModel = model;
      else config[`${role}Models`][slot] = model;
    });
  };
  field(`${role}Model`).addEventListener(role === 'voice' ? 'change' : 'input', rememberModel);
}
field('jevEnabled').onchange = event => {
  const enabled = event.target.checked;
  stage('jevEnabled', config => { config.jevEnabled = enabled; });
};
field('settings').onsubmit = async event => {
  event.preventDefault();
  const changes = new Map(pending);
  const preferences = Object.fromEntries(general.map(key => [key, valueOf(key)]).filter(([key, value]) => value !== settings[key]));
  const button = field('settings').querySelector('button.btn-primary');
  button.disabled = true;
  try {
    // Resolve the clicked snapshot before taking the shared credential lock.
    const edits = new Map(changes);
    await Promise.all(Object.entries(falFields).map(async ([role, widget]) => {
      const key = `fal:${role}`;
      if (!edits.has(key)) return;
      const selection = selectedFalEndpoint(draft, role);
      if (providerFor(role) !== 'fal' && !selection.input) edits.delete(key);
      else await widget.check(selection);
    }));
    const saved = await editServices(config => {
      for (const edit of edits.values()) edit(config);
      if (config.assistantProvider === 'fal') {
        const endpoint = selectedFalEndpoint(config, 'assistant');
        falInnerModel(endpoint, config.assistantModels[assistantModelSlot('fal', endpoint.id)]);
      }
    }, preferences);
    for (const [key, change] of changes) if (pending.get(key) === change) pending.delete(key);
    Object.assign(settings, preferences);
    refresh(saved);
    field('savedNote').textContent = pending.size ? 'Ci sono altre modifiche da salvare.' : 'Salvato. Le scelte sono attive anche nella sessione in corso.';
  } catch (error) { field('savedNote').textContent = error.message; }
  finally { button.disabled = false; }
};
chrome.storage.local.onChanged.addListener(changes => {
  for (const key of general) {
    if (!changes[key]) continue;
    const next = changes[key].newValue;
    if (valueOf(key) === settings[key]) showValue(key, next);
    settings[key] = next;
  }
  if (changes.services?.newValue) refresh(changes.services.newValue);
});
refresh(settings.services);
