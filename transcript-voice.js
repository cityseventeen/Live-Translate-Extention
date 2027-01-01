import { synthesize, translateTranscript } from './providers.js';

function after(cues, time) {
  let left = 0, right = cues.length;
  while (left < right) {
    const middle = Math.floor((left + right) / 2);
    if (cues[middle].start <= time) left = middle + 1;
    else right = middle;
  }
  return left;
}

// Prepare one short phrase ahead, without submitting the whole video for
// translation/TTS. The media clock, not the network response, releases it.
export class TranscriptVoice {
  constructor(settings, sink) {
    this.settings = settings;
    this.sink = sink;
    this.controller = new AbortController();
    this.consumed = -Infinity;
  }

  tick(transcript, mark) {
    const { signal } = this.controller;
    if (signal.aborted) return;
    if (this.job) {
      const { start, end, input, output, audio } = this.job;
      if (!audio || start > mark.time) return;
      this.job = null;
      // A slow TTS reply must not narrate minutes of stale captions.
      if (mark.time <= end + 4 * mark.rate) {
        const cue = this.sink.cue({ ...mark, time: start, at: mark.at + (start - mark.time) / mark.rate });
        cue.text('input', input, end);
        cue.text('output', output);
        cue.voice(audio.bytes, audio.rate, 0, (end - start) / mark.rate);
      }
    }
    const cues = transcript.cues;
    let i = Math.max(0, after(cues, this.consumed), after(cues, mark.time) - 1);
    if (cues[i]?.end <= mark.time) i++;
    const first = cues[i];
    if (!first || first.start > mark.time + 6 * mark.rate) return;
    const job = { start: first.start, end: first.end, input: first.text };
    this.consumed = first.start;
    // Adjacent short subtitle lines often form a single sentence.
    while (++i < cues.length && cues[i].start - job.end < 0.8 && cues[i].end - first.start <= 5 &&
        job.input.length + cues[i].text.length < 400) {
      job.input += ' ' + cues[i].text;
      job.end = Math.max(job.end, cues[i].end);
      this.consumed = cues[i].start;
    }
    this.job = job;
    this.prepare(job, transcript.language, signal).catch(error => {
      if (!signal.aborted) this.sink.fail(error);
    });
  }

  async prepare(job, language, signal) {
    const target = this.settings.targetLanguageCode.toLowerCase();
    const same = language && language.toLowerCase().split('-')[0] === target.split('-')[0];
    job.output = same ? job.input : await translateTranscript(this.settings, job.input, signal, true);
    signal.throwIfAborted();
    if (!job.output) throw new Error('Il servizio non ha tradotto il testo della pagina.');
    job.audio = await synthesize(this.settings, job.output, signal);
    if (!job.audio.bytes.length) throw new Error('Il servizio non ha restituito la voce del passaggio.');
  }

  close() {
    this.controller.abort();
    this.job = null;
  }
}
