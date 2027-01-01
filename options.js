import { loadSettings } from './settings.js';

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

const apiKeyInput = document.getElementById('apiKey');
const toggleKeyButton = document.getElementById('toggleKey');
const testKeyButton = document.getElementById('testKey');
const testResultEl = document.getElementById('testResult');
const targetLanguageSelect = document.getElementById('targetLanguage');
const bufferModeSelect = document.getElementById('bufferMode');
const echoCheckbox = document.getElementById('echoTargetLanguage');
const savedNote = document.getElementById('savedNote');

for (const [code, name] of LANGUAGES) {
  const opt = document.createElement('option');
  opt.value = code;
  opt.textContent = `${name} (${code})`;
  targetLanguageSelect.appendChild(opt);
}

const field = id => document.getElementById(id);
let settings;
let assistantProvider;

function showProvider() {
  field('geminiSettings').hidden = field('provider').value !== 'gemini';
  field('openaiSettings').hidden = field('provider').value !== 'openai';
}

function saveAssistantFields() {
  settings.assistantKeys[assistantProvider] = field('assistantKey').value.trim();
  settings.assistantModels[assistantProvider] = field('assistantModel').value.trim();
}

function showAssistant() {
  assistantProvider = field('assistantProvider').value;
  field('assistantKey').value = settings.assistantKeys[assistantProvider] || '';
  field('assistantModel').value = settings.assistantModels[assistantProvider] || '';
  field('assistantModel').placeholder = assistantProvider === 'openai' ? 'gpt-4o-mini' : 'gemini-2.5-flash';
}

field('provider').addEventListener('change', showProvider);
field('assistantProvider').addEventListener('change', () => { saveAssistantFields(); showAssistant(); });

toggleKeyButton.addEventListener('click', () => {
  apiKeyInput.type = apiKeyInput.type === 'password' ? 'text' : 'password';
});

function setTestResult(text, cls) {
  testResultEl.textContent = text;
  testResultEl.className = `test-result ${cls}`;
}

testKeyButton.addEventListener('click', async () => {
  const key = apiKeyInput.value.trim();
  if (!key) {
    setTestResult('Inserisci prima la chiave Google.', 'warn');
    return;
  }
  setTestResult('Verifica…', 'pending');
  testKeyButton.disabled = true;
  try {
    const res = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1',
      { signal: AbortSignal.timeout(8000), headers: { 'x-goog-api-key': key }, redirect: 'error' }
    );
    if (res.ok) {
      setTestResult('Google accetta la chiave.', 'ok');
    } else if (res.status === 400 || res.status === 401 || res.status === 403) {
      setTestResult(`Chiave rifiutata (HTTP ${res.status}).`, 'err');
    } else {
      setTestResult(`Google: HTTP ${res.status}.`, 'err');
    }
  } catch (e) {
    setTestResult('Impossibile contattare Google.', 'err');
  } finally {
    testKeyButton.disabled = false;
  }
});

field('settings').addEventListener('submit', async event => {
  event.preventDefault();
  saveAssistantFields();
  try {
    await chrome.storage.local.set({
      startMode: field('startMode').value,
      provider: field('provider').value, apiKey: apiKeyInput.value.trim(), openaiKey: field('openaiKey').value.trim(),
      targetLanguageCode: targetLanguageSelect.value, echoTargetLanguage: echoCheckbox.checked, bufferMode: bufferModeSelect.value,
      delaySeconds: Number(field('delaySeconds').value), replaySeconds: Number(field('replaySeconds').value),
      studyDelaySeconds: Number(field('studyDelaySeconds').value),
      assistantProvider, assistantKeys: settings.assistantKeys, assistantModels: settings.assistantModels,
    });
    savedNote.textContent = 'Salvato. Le opzioni si applicano dalla prossima sessione.';
  } catch (error) {
    savedNote.textContent = error.message;
  }
});

settings = await loadSettings();
for (const id of ['startMode', 'provider', 'apiKey', 'openaiKey', 'bufferMode', 'delaySeconds', 'studyDelaySeconds', 'replaySeconds', 'assistantProvider']) {
  field(id).value = settings[id];
}
targetLanguageSelect.value = settings.targetLanguageCode;
echoCheckbox.checked = settings.echoTargetLanguage;
showProvider();
showAssistant();
