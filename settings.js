import { serviceConfig, sessionServices } from './service-settings.js';

// Keep the 1.x key names so that existing installations retain their settings.
export const defaults = {
  startMode: 'original',
  provider: 'gemini',
  apiKey: '',
  openaiKey: '',
  targetLanguageCode: 'it',
  echoTargetLanguage: false,
  preferPageTranscript: false,
  videoOverview: false,
  bufferMode: 'balanced',
  delaySeconds: 5,
  studyDelaySeconds: 0,
  replaySeconds: 15,
  assistantProvider: 'openai',
  assistantKeys: {},
  assistantModels: {},
  services: null,
};

export const delayChoices = { delaySeconds: [0, 2, 5, 8, 12, 15], studyDelaySeconds: [0, 5, 10, 15] };

export function delayValue(key, value) {
  return delayChoices[key].includes(value) ? value : defaults[key];
}

export async function loadDelays() {
  const saved = await chrome.storage.local.get(Object.keys(delayChoices));
  return Object.fromEntries(Object.keys(delayChoices).map(key => [key, delayValue(key, saved[key])]));
}

export function fillDelaySelect(select) {
  select.replaceChildren(...delayChoices[select.id].map(seconds => new Option(seconds ? `${seconds} s` : 'Disattivato', seconds)));
}

export async function loadSettings() {
  const settings = await chrome.storage.local.get({ ...defaults, startMode: '', targetLanguageCode: '' });
  if (!['original', 'translation'].includes(settings.startMode)) {
    settings.startMode = defaults.startMode;
  }
  if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/i.test(settings.targetLanguageCode)) {
    // An old Google-only configuration without a saved language used Vietnamese.
    settings.targetLanguageCode = settings.apiKey ? 'vi' : defaults.targetLanguageCode;
  }
  for (const key of Object.keys(delayChoices)) settings[key] = delayValue(key, settings[key]);
  if (![5, 15, 30].includes(settings.replaySeconds)) settings.replaySeconds = defaults.replaySeconds;
  settings.services = serviceConfig(settings);
  return settings;
}

export function sessionSettings(saved, mode = saved.startMode) {
  const { targetLanguageCode, echoTargetLanguage, delaySeconds, studyDelaySeconds, replaySeconds, bufferMode } = saved;
  return { mode, targetLanguageCode, echoTargetLanguage, delaySeconds, studyDelaySeconds, replaySeconds, bufferMode,
    preferPageTranscript: saved.preferPageTranscript === true, videoOverview: saved.videoOverview === true,
    ...sessionServices(saved.services, mode) };
}

export function presentationDelay(settings, mode) {
  return settings.studyDelaySeconds + (mode === 'translation' ? settings.delaySeconds : 0);
}

export function translationKey(settings) {
  return settings.provider === 'openai' ? settings.openaiKey : settings.apiKey;
}

export function formatTime(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(whole / 60);
  const tail = `${String(minutes % 60).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
  return minutes >= 60 ? `${Math.floor(minutes / 60)}:${tail}` : tail;
}

export function passageInterval(clock, start, end) {
  return `${clock === 'media' ? 'Video' : 'Sessione'} ${formatTime(start)}–${formatTime(end)}`;
}
