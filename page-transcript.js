// Runs in the player's isolated world. Read the player's subtitle tracks or
// a transcript tied to it; never use arbitrary text from the page.
(() => {
  if (globalThis.PageTranscriptReader) return;
  const segments = 'ytd-transcript-segment-renderer, transcript-segment-view-model, yt-transcript-segment-view-model';
  const timedRows = '[data-start], [data-start-time], [data-start-ms], [data-m]';
  const loadTimeout = 2500;
  const youtubeOwners = new WeakMap();
  const trackIds = new WeakMap();
  let nextTrackId = 0;
  const clean = text => (text || '').replace(/\s+/gu, ' ').trim();

  function seconds(label) {
    const text = label?.trim().replace(/[\u200e\u200f]/g, '');
    if (!/^\d+(?::[0-5]\d){1,2}$/.test(text)) return NaN;
    return text.split(':').reduce((total, part) => total * 60 + Number(part), 0);
  }

  function timeline(rows, duration) {
    const ordered = rows.filter(row => Number.isFinite(row.start) && row.start >= 0 && row.start < duration && row.text)
      .sort((a, b) => a.start - b.start);
    const cues = [];
    for (const row of ordered) {
      const end = Number.isFinite(row.end) && row.end > row.start ? row.end : 0;
      const last = cues.at(-1);
      if (last?.start === row.start) {
        if (last.text !== row.text) last.text += ' ' + row.text;
        last.end = Math.max(last.end, end);
      } else cues.push({ start: row.start, end, text: row.text });
    }
    for (let i = 0; i < cues.length; i++) {
      const cue = cues[i];
      // A start-only transcript doesn't imply that the previous sentence
      // continues through a long silence, e.g. when seeking into a demo.
      const estimate = cue.start + Math.max(5, cue.text.length / 9);
      cue.end = Math.min(duration, cue.end || Math.min(estimate, cues[i + 1]?.start ?? Infinity));
    }
    return cues;
  }

  function youtubeVideo(player) {
    const doc = player.ownerDocument;
    if (!/(^|\.)(youtube\.com|youtube-nocookie\.com)$/.test(doc.location.hostname)) return null;
    const watch = player.closest('ytd-watch-flexy, ytd-watch-grid');
    const url = new URL(doc.location.href);
    const id = url.searchParams.get('v') || /^\/(?:embed|shorts|live)\/([^/]+)/.exec(url.pathname)?.[1];
    if (!id || (watch?.getAttribute('video-id') && watch.getAttribute('video-id') !== id)) return null;
    if (doc.querySelector('#movie_player') && !player.closest('#movie_player')) return null;
    return { doc, watch, id };
  }

  function youtubePanel({ doc, watch, id }) {
    const roots = doc.querySelectorAll('ytd-engagement-panel-section-list-renderer, [is-sync-scroll-panel], ytd-transcript-renderer, transcript-view-model');
    for (const el of roots) {
      const owner = el.closest('ytd-watch-flexy, ytd-watch-grid');
      if ((owner && owner !== watch) || !el.getClientRects().length ||
          el.closest('[hidden], [visibility="ENGAGEMENT_PANEL_VISIBILITY_HIDDEN"]')) continue;
      const first = el.querySelector(segments);
      if (!first) continue;
      const previous = youtubeOwners.get(first);
      const text = first.textContent;
      if (previous && previous.id !== id && previous.text === text) continue;
      youtubeOwners.set(first, { id, text });
      return el;
    }
    return null;
  }

  function readYoutubeRow(el) {
    const stamp = el.querySelector('.segment-timestamp, [class*="Timestamp"], #timestamp, time');
    const text = el.querySelector('.segment-text, .ytwTranscriptSegmentViewModelText, #segment-text') ||
      Array.from(el.querySelectorAll('.ytAttributedStringHost, .yt-core-attributed-string')).find(node => !stamp?.contains(node) && !Number.isFinite(seconds(node.textContent)));
    return { start: seconds(stamp?.textContent), text: clean(text?.textContent) };
  }

  function timedPanel(player) {
    const doc = player.ownerDocument;
    for (const root of doc.querySelectorAll('[data-transcript], .transcript, [role="region"][aria-label*="transcript" i], [role="region"][aria-label*="trascrizione" i]')) {
      const owner = root.getAttribute('aria-controls') || root.dataset.mediaId || root.dataset.for;
      if (owner ? owner !== player.id : doc.querySelectorAll('video,audio').length !== 1) continue;
      if (root.getClientRects().length && !root.closest('[hidden]') && root.querySelector(timedRows)) return root;
    }
    return null;
  }

  function readTimedRow(el) {
    const { startMs, m, startTime, start, end } = el.dataset;
    const position = startTime ?? start;
    const time = startMs != null || m != null ? Number(startMs ?? m) / 1000 :
      position?.includes(':') ? seconds(position) : Number(position || NaN);
    const stamp = el.querySelector('time, .timestamp')?.textContent?.trim();
    let text = clean((el.querySelector('[data-transcript-text], .transcript-text') || el).textContent);
    if (stamp && text.startsWith(stamp)) text = text.slice(stamp.length).trim();
    return { start: time, end: Number(end), text };
  }

  // Unlabelled captions may already be Italian. Let Chrome check locally
  // before the first phrase is sent for a paid text translation.
  async function detectLanguage(owner, field) {
    const result = owner[field];
    if (!result || result.language || !globalThis.chrome?.i18n?.detectLanguage) return;
    const checking = { ...result, loading: true };
    owner[field] = checking;
    const sample = result.cues.slice(0, 30).map(c => c.text).join(' ').slice(0, 3000);
    let language = '';
    try {
      const detected = await chrome.i18n.detectLanguage(sample);
      if (detected.isReliable && detected.languages[0]?.percentage >= 90) language = detected.languages[0].language;
    } catch { /* translate unlabelled text if the language cannot be identified */ }
    if (owner[field] === checking) owner[field] = { ...result, language };
  }

  class PageTranscriptReader {
    close() {
      for (const track of this.enabledTracks || []) if (track.mode === 'hidden') track.mode = 'disabled';
      this.enabledTracks = new Set();
      this.trackData = new WeakMap();
      this.waitingSince = undefined;
      this.observer?.disconnect();
      this.root = this.dom = this.key = this.youtubeRequest = null;
    }

    read(player, key, language) {
      if (this.key !== key) { this.close(); this.key = key; }
      if (!player || player.closest('#movie_player.ad-showing')) { this.close(); return null; }
      const duration = player.duration > 0 ? player.duration : Infinity;
      const video = youtubeVideo(player);
      const youtube = video && youtubePanel(video);
      const dom = this.readPanel(youtube || timedPanel(player), !!youtube, key, duration);
      if (dom) return dom;
      // Once read, closing YouTube's panel needn't interrupt this video.
      if (video && this.dom?.source === 'Trascrizione YouTube') return this.dom;
      const native = this.readTracks(player, key, language, duration);
      if (native || !video) return native;

      // Some YouTube layouts populate the transcript only when its own
      // "Show transcript" button is pressed. Request it once per video.
      if (!this.youtubeRequest) {
        const button = (video.watch || video.doc).querySelector('ytd-video-description-transcript-section-renderer button, ytd-video-description-transcript-section-renderer [role="button"], button[aria-label="Show transcript" i], button[aria-label="Mostra trascrizione" i]');
        if (!button || button.disabled) return null;
        this.youtubeRequest = { at: performance.now(), result: { key: `${key}:youtube`, source: 'Trascrizione YouTube', loading: true, cues: [] } };
        button.click();
      }
      return performance.now() - this.youtubeRequest.at < loadTimeout ? this.youtubeRequest.result : null;
    }

    readPanel(root, youtube, key, duration) {
      if (root !== this.root) {
        this.observer?.disconnect();
        this.root = root;
        this.dirty = true;
        if (root) {
          this.observer = new MutationObserver(() => { this.dirty = true; });
          this.observer.observe(root, { childList: true, subtree: true, characterData: true,
            attributeFilter: ['lang', 'data-start', 'data-start-time', 'data-start-ms', 'data-m', 'data-end'] });
        }
      }
      if (root && (this.dirty || duration !== this.duration)) {
        this.dirty = false;
        this.duration = duration;
        const rows = youtube ? Array.from(root.querySelectorAll(segments), readYoutubeRow) : Array.from(root.querySelectorAll(timedRows), readTimedRow);
        const cues = timeline(rows, duration);
        const lang = root.querySelector('select option:checked')?.getAttribute('lang') || root.getAttribute('lang') || '';
        const id = `${key}:${youtube ? 'youtube' : 'transcript'}:${lang}`;
        // A highlight can update the DOM without changing any caption text.
        if (this.dom?.key !== id || JSON.stringify(cues) !== JSON.stringify(this.dom.cues)) {
          this.dom = cues.length ? { key: id, source: youtube ? 'Trascrizione YouTube' : 'Trascrizione della pagina', language: lang, cues } : null;
          detectLanguage(this, 'dom');
        }
      }
      return root ? this.dom : null;
    }

    readTracks(player, key, language, duration) {
      const tracks = Array.from(player.textTracks || []).filter(t => t.kind === 'captions' || t.kind === 'subtitles');
      const target = language.toLowerCase().split('-')[0];
      const priority = t => (t.language.toLowerCase().split('-')[0] === target ? 2 : 0) + (t.mode === 'showing' ? 1 : 0);
      let pending = null;
      for (const track of [...tracks].sort((a, b) => priority(b) - priority(a))) {
        if (track.mode === 'disabled') {
          if (pending) continue;
          track.mode = 'hidden';
          this.enabledTracks.add(track);
        }
        let data = this.trackData.get(track);
        if (!data) {
          if (!trackIds.has(track)) trackIds.set(track, ++nextTrackId);
          const info = { key: `${key}:track:${trackIds.get(track)}:${track.language}`, source: 'Sottotitoli del player', language: track.language };
          data = { info, at: performance.now(), loading: { ...info, loading: true, cues: [] } };
          this.trackData.set(track, data);
        }
        const list = track.cues, count = list?.length || 0;
        if (!count) {
          if (performance.now() - data.at < loadTimeout) pending ??= data.loading;
          continue;
        }
        const first = list[0], last = list[count - 1];
        if (first !== data.first || last !== data.last || count !== data.count || last.text !== data.lastText || duration !== data.duration) {
          const rows = Array.from(list, cue => ({ start: cue.startTime, end: cue.endTime, text: clean(cue.getCueAsHTML?.().textContent ?? cue.text) }));
          const cues = timeline(rows, duration);
          Object.assign(data, { first, last, count, lastText: last.text, duration, result: cues.length ? { ...data.info, cues } : null });
          detectLanguage(data, 'result');
        }
        if (data.result) return data.result;
      }
      if (!pending) return null;
      this.waitingSince ??= performance.now();
      return performance.now() - this.waitingSince < loadTimeout ? pending : null;
    }
  }
  globalThis.PageTranscriptReader = PageTranscriptReader;
})();
