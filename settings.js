// Keep the 1.x key names so that existing installations retain their settings.
export const defaults = {
  startMode: 'original',
  provider: 'gemini',
  apiKey: '',
  openaiKey: '',
  targetLanguageCode: 'it',
  echoTargetLanguage: false,
  bufferMode: 'balanced',
  delaySeconds: 5,
  studyDelaySeconds: 0,
  replaySeconds: 15,
  assistantProvider: 'openai',
  assistantKeys: {},
  assistantModels: {},
};

export async function loadSettings() {
  const settings = await chrome.storage.local.get({ ...defaults, startMode: '', targetLanguageCode: '' });
  if (!['original', 'translation'].includes(settings.startMode)) {
    settings.startMode = defaults.startMode;
  }
  if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/i.test(settings.targetLanguageCode)) {
    // An old Google-only configuration without a saved language used Vietnamese.
    settings.targetLanguageCode = settings.apiKey ? 'vi' : defaults.targetLanguageCode;
  }
  if (![0, 2, 5, 8, 12, 15].includes(settings.delaySeconds)) settings.delaySeconds = defaults.delaySeconds;
  if (![0, 5, 10, 15].includes(settings.studyDelaySeconds)) settings.studyDelaySeconds = 0;
  if (![5, 15, 30].includes(settings.replaySeconds)) settings.replaySeconds = defaults.replaySeconds;
  return settings;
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
