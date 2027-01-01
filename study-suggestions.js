import { chooseStudySource, transcribeStudy } from './providers.js';
import { readSuggestionSources, readContext, resolveQuestion, saveQuestion } from './transcripts.js';
import { studyCandidates, shortlist } from './study-sources.js';
import { INPUT_RATE } from './audio.js';
import { serviceNames } from './service-settings.js';

const INTERVAL = 15;

export class StudySuggestions {
  constructor(session, changed, offered) {
    this.session = session;
    this.changed = changed;
    this.offered = offered;
    this.seen = new Set();
    this.reset();
  }

  get now() { return this.session.voice.currentTime; }
  get visible() { return this.session.media.visible ?? this.now; }
  get available() {
    const { settings, original } = this.session;
    return settings.jevEnabled && settings.jevKey && (!original || settings.asrKey) && settings.jevSources.length > 0;
  }

  reset(keepDisplayed = false) {
    this.job?.abort();
    this.job = this.pending = null;
    if (!keepDisplayed) this.current = null;
    this.error = this.message = '';
    this.since = this.session.media.position ?? this.now;
    this.sample = this.session.original?.total || 0;
    this.nextAt = this.now + INTERVAL;
  }

  state() {
    const { settings, original } = this.session;
    if (!settings.jevEnabled) return null;
    const message = !settings.jevKey ? `Seleziona una chiave ${serviceNames[settings.jevProvider || 'jev']} per i suggerimenti nelle Opzioni.` :
      original && !settings.asrKey ? 'Seleziona una chiave per trascrivere l’audio originale nelle Opzioni.' :
      !settings.jevSources.length ? 'Scegli almeno una fonte di studio nelle Opzioni.' :
      this.error || this.message || 'Cerco collegamenti con le fonti che hai scelto.';
    const item = this.current;
    return { message, retry: !!this.error, item: item && { id: item.id, question: item.source.question, title: item.source.title,
      location: item.source.location, time: item.time, clock: item.clock } };
  }

  tick() {
    if (!this.available || this.error) return;
    if (this.pending && this.visible >= this.pending.time) {
      this.current = this.pending;
      this.pending = null;
      this.seen.add(this.current.source.id);
      this.changed();
      this.offered?.();
    }
    const insights = this.session.insights;
    if (this.session.media.paused || (insights?.listeningAutomatically && insights.available) || this.now < this.nextAt) return;
    this.start();
  }

  // When ordinary analysis is already transcribing the passage, reuse its
  // text. Publication still waits for the end of the visible excerpt.
  start(passages) {
    if (!this.available || this.error || this.job || this.current || this.pending) return;
    if (passages && !passages.some(p => p.start >= this.since && p.end > this.since)) return;
    this.nextAt = this.now + INTERVAL;
    const job = new AbortController();
    this.job = job;
    this.match(passages, job.signal).catch(error => {
      if (!job.signal.aborted) this.error = error.message;
    }).finally(() => {
      if (this.job === job) {
        this.job = null;
        this.changed();
      }
    });
  }

  async match(passages, signal) {
    const s = this.session;
    const settings = s.settings;
    const through = this.visible;
    let audio;
    if (passages) {
      passages = passages.filter(p => p.start >= this.since && p.end > this.since);
    } else if (s.original) {
      audio = s.original.passage(through, INTERVAL * 2, this.sample, this.since);
      if (!audio) return;
      this.sample = audio.to;
      if (!audio.voiced || audio.pcm.length < INPUT_RATE / 4) return;
    } else {
      const cues = await readContext(s.id, s.media.epoch, through, INTERVAL * 2 * (s.media.rate || 1));
      passages = cues.filter(cue => cue.time >= this.since && (cue.endTime ?? cue.time) <= through && cue.input)
        .map(cue => ({ text: cue.input, start: cue.time, end: cue.endTime ?? cue.time }));
    }
    const start = audio?.start ?? passages?.[0]?.start;
    if (signal.aborted || start == null) return;
    const sources = await readSuggestionSources(settings.jevSources, s.id);
    if (signal.aborted) return;
    const rows = studyCandidates(sources, s.id, Math.min(start, through), this.seen);
    // Peek before sending audio. Rank the same iterator without materializing
    // all of the archive's excerpts a second time.
    const first = rows.next();
    if (first.done) {
      this.message = 'Nessuna domanda o estratto precedente da riprendere nelle fonti scelte.';
      this.since = s.media.position ?? this.now;
      this.sample = s.original?.total || 0;
      return;
    }
    this.message = '';
    if (audio) {
      const text = await transcribeStudy(settings, [audio.pcm], signal);
      if (signal.aborted) return;
      passages = [{ text, start, end: audio.end }];
    }
    const end = Math.max(...passages.map(p => p.end));
    const excerpt = passages.map(p => p.text).join('\n').trim().slice(-3000);
    this.since = end;
    if (!excerpt) return;
    function* candidatesFromStart() { yield first.value; yield* rows; }
    const candidates = shortlist(candidatesFromStart(), excerpt);
    if (!candidates.length) return;
    const index = await chooseStudySource(settings, excerpt, candidates.map(row => row.excerpt), signal);
    if (signal.aborted || index < 0) return;
    const source = candidates[index];
    this.pending = { id: crypto.randomUUID(), source, text: excerpt, time: end, epoch: s.media.epoch,
      seconds: Math.max(0, end - passages[0].start), clock: s.media.visible == null ? 'session' : 'media' };
    this.tick();
  }

  getItem(id) {
    if (!this.current || this.current.id !== id || this.current.saving) throw new Error('Il suggerimento non è più disponibile.');
    return this.current;
  }

  dismiss(item) {
    if (this.current !== item) return;
    this.current = null;
    this.nextAt = this.now + INTERVAL;
    this.since = this.visible;
    this.changed();
  }

  async respond(id, action, text) {
    if (action === 'retry' && this.error) { this.reset(); this.changed(); return; }
    const item = this.getItem(id);
    const s = this.session;
    item.saving = true;
    try {
      if (action === 'clear') {
        if (item.source.kind === 'question') await resolveQuestion(item.source.sessionId, item.source.index);
      } else if (action === 'write') {
        if (typeof text !== 'string' || !text.trim() || text.length > 4000) throw new Error('Scrivi una risposta di massimo 4000 caratteri.');
        const turn = { sessionId: s.id, index: ++s.questionIndex, title: s.title, startedAt: s.startedAt, createdAt: Date.now(),
          epoch: item.epoch, clock: item.clock, time: item.time, seconds: item.seconds, mode: s.settings.mode,
          question: item.source.question, answer: text.trim(), kind: 'reflection', sourceTitle: item.source.title,
          sourceLocation: item.source.location };
        await saveQuestion(turn);
        chrome.runtime.sendMessage({ target: 'panel', type: 'questions' }).catch(() => {});
      } else if (action !== 'dismiss') throw new Error('Azione non disponibile.');
      this.dismiss(item);
    } finally { item.saving = false; }
  }
}
