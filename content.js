// Injected on demand for either marking a point or starting translation.
(() => {
  if (window.__liveTranslateLoaded) return;
  window.__liveTranslateLoaded = true;

  const SHOW_OUT = 240; // visible caption window (translated text)
  const SHOW_IN = 150; // visible caption window (source text)

  let overlay = null;
  let statusTextEl = null;
  let topicEl = null;
  let outputEl = null;
  let inputEl = null;
  let removeTimer = null;
  let media = null;
  let sessionId = null;
  let status = '';
  let paused = false;
  let original = false;
  let nativeReplay;
  const playerKeys = new WeakMap();
  const transcripts = new PageTranscriptReader();
  let transcriptLanguage = '';
  let acknowledgedTranscript;
  let noteToast;
  let noteTimer;

  function playerKey(player) {
    if (!player) return null;
    const source = player.srcObject || player.currentSrc;
    const url = new URL(player.ownerDocument.location.href);
    const video = url.pathname === '/watch' && /(^|\.)youtube\.com$/.test(url.hostname) && url.searchParams.get('v');
    const page = video ? `${url.origin}/watch?v=${video}` : url.href;
    let saved = playerKeys.get(player);
    if (!saved || saved.source !== source || saved.page !== page) {
      saved = { source, page, key: crypto.getRandomValues(new Uint32Array(4)).join('-') };
      playerKeys.set(player, saved);
    }
    return saved.key;
  }

  function canSeek(player, time) {
    if (!Number.isFinite(time) || time < 0 || !player) return false;
    for (let i = 0; i < player.seekable.length; i++) {
      if (time >= player.seekable.start(i) && time <= player.seekable.end(i)) return true;
    }
    return false;
  }

  const pageEpoch = (epoch, key) => epoch && key ? `${epoch}:${key}` : epoch;

  function pageSnapshot(snapshot, force = false) {
    const player = media?.player;
    snapshot.pageKey = playerKey(player);
    snapshot.pageTitle = player?.ownerDocument.title || '';
    snapshot.epoch = pageEpoch(snapshot.epoch, snapshot.pageKey);
    let transcript = null;
    if (transcriptLanguage) {
      try { transcript = transcripts.read(player, snapshot.pageKey, transcriptLanguage); }
      catch { /* an unreadable track must not interrupt player controls or audio */ }
    }
    if (force || acknowledgedTranscript !== transcript) snapshot.pageTranscript = transcript;
    return snapshot;
  }

  function cancelNativeReplay() {
    nativeReplay?.controller.abort();
    nativeReplay = null;
  }

  async function nativeControl(action, seconds) {
    const player = media?.player || LiveTranslateMedia.primaryPlayer();
    if (!player) return { done: false };
    const end = nativeReplay?.player === player ? nativeReplay.end : player.currentTime;
    cancelNativeReplay();
    if (action === 'toggle') {
      if (player.paused) await player.play();
      else player.pause();
      return { done: true };
    }
    const start = Math.max(0, end - seconds);
    if (action !== 'replay' || end <= start || !canSeek(player, start) || !canSeek(player, end)) return { done: false };
    // A player can expose a seekable range but refuse play(). Leave its
    // position (and the audio already buffered there) intact in that case.
    const wasPaused = player.paused;
    if (wasPaused) {
      try { await player.play(); } catch { return { done: false }; }
    }
    const controller = new AbortController();
    nativeReplay = { player, end, controller };
    const options = { signal: controller.signal };
    for (const type of ['pause', 'ended', 'emptied']) player.addEventListener(type, cancelNativeReplay, options);
    player.addEventListener('seeking', () => {
      if (Math.abs(player.currentTime - start) > 0.5) cancelNativeReplay();
    }, options);
    player.addEventListener('timeupdate', () => {
      if (!player.seeking && player.currentTime >= end) {
        cancelNativeReplay();
        player.pause();
      }
    }, options);
    try {
      player.currentTime = start;
      return { done: true };
    } catch {
      cancelNativeReplay();
      if (wasPaused) player.pause();
      return { done: false };
    }
  }

  function studyPoint() {
    const player = media?.player || LiveTranslateMedia.primaryPlayer();
    const visible = player?.readyState >= 1 ? media?.snapshot().visible ?? player.currentTime : null;
    // YouTube title selectors adapted from YT Lecture Notes (MIT, Akshit Goel).
    const youtube = /^(?:(?:www|m|music)\.)?youtube\.com$|^(?:www\.)?youtube-nocookie\.com$|^youtu\.be$/.test(location.hostname);
    if (youtube && document.querySelector('#movie_player.ad-showing')) {
      return { error: 'È in corso una pubblicità. Segna il passaggio quando riprende il video.' };
    }
    const heading = youtube && document.querySelector('h1.ytd-video-primary-info-renderer yt-formatted-string, #title h1, h1.title');
    const title = heading?.textContent?.trim() || (youtube ? document.title.replace(/ - YouTube$/, '') : document.title);
    const key = playerKey(player);
    return {
      title, href: youtube ? location.href : null, sessionId, epoch: pageEpoch(media?.epoch, key),
      visible: Number.isFinite(visible) ? visible : null, playerKey: key,
      seekable: canSeek(player, visible),
      onDemand: Number.isFinite(player?.duration) && player.duration > 0 && !player.srcObject &&
        !location.pathname.startsWith('/live/') && !document.querySelector('#movie_player.ytp-live, ytd-watch-flexy[is-live]'),
    };
  }

  function showNoteToast(text) {
    clearTimeout(noteTimer);
    noteToast?.remove();
    noteToast = document.createElement('div');
    noteToast.id = '__a-margine-note';
    noteToast.setAttribute('role', 'status');
    noteToast.textContent = text;
    (document.fullscreenElement || document.body || document.documentElement).append(noteToast);
    noteTimer = setTimeout(() => noteToast.remove(), 2000);
  }

  function ensureOverlay() {
    const root = document.fullscreenElement || document.body || document.documentElement;
    if (overlay && overlay.isConnected) {
      if (overlay.parentNode !== root) root.appendChild(overlay);
      return;
    }
    if (overlay) overlay.remove();

    overlay = document.createElement('div');
    overlay.id = '__live-translate-overlay';

    const statusRow = document.createElement('div');
    statusRow.className = 'lt-status';
    const dot = document.createElement('span');
    dot.className = 'lt-dot';
    statusTextEl = document.createElement('span');
    statusTextEl.className = 'lt-status-text';
    statusRow.appendChild(dot);
    statusRow.appendChild(statusTextEl);

    outputEl = document.createElement('div');
    outputEl.className = 'lt-output';
    inputEl = document.createElement('div');
    inputEl.className = 'lt-input';

    topicEl = document.createElement('div');
    topicEl.className = 'lt-topic';
    overlay.append(statusRow, topicEl);
    overlay.appendChild(outputEl);
    overlay.appendChild(inputEl);
    root.appendChild(overlay);
  }

  function removeOverlay() {
    if (removeTimer) {
      clearTimeout(removeTimer);
      removeTimer = null;
    }
    if (overlay) overlay.remove();
    overlay = null;
  }

  function setStatus(state, text) {
    ensureOverlay();
    if (removeTimer) {
      clearTimeout(removeTimer);
      removeTimer = null;
    }
    overlay.dataset.state = state;
    statusTextEl.textContent = text;
  }

  function runningStatus(held) {
    const mode = original ? 'Studio in originale' : 'Traduzione attiva';
    return held ? `${mode} · In pausa` : mode;
  }

  function renderCaption(el, raw, maxShown) {
    let text = raw.trimStart();
    if (text.length > maxShown) {
      // Cut at the window, then drop the leading partial word.
      text = text.slice(-maxShown).replace(/^\S{0,30}\s+/, '');
      text = '…' + text;
    }
    el.textContent = text;
    el.style.display = text ? '' : 'none';
  }

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (!sender || sender.id !== chrome.runtime.id) return;
    if (!message || typeof message.type !== 'string') return;

    if (message.type === 'note-point') {
      respond(studyPoint());
      return;
    }
    if (message.type === 'native-control') {
      if (message.action === 'replay' && media?.snapshot().delay) {
        respond({ done: false }); // replay the heard buffer, not the source ahead of the viewer
        return;
      }
      nativeControl(message.action, message.seconds).then(respond, error => respond({ error: error.message }));
      return true;
    }
    if (message.type === 'seek-note') {
      const player = media?.player || LiveTranslateMedia.primaryPlayer();
      const available = player && playerKey(player) === message.playerKey && canSeek(player, message.time);
      if (available) { cancelNativeReplay(); player.currentTime = message.time; }
      respond({ sought: !!available });
      return;
    }
    if (message.type === 'note-saved') {
      showNoteToast(message.text);
      return;
    }
    if (message.type === 'attach') {
      transcriptLanguage = message.transcriptLanguage || '';
      if (!transcriptLanguage) transcripts.close();
      if (sessionId !== message.id) {
        media?.close();
        removeOverlay();
        sessionId = message.id;
        acknowledgedTranscript = undefined;
        original = message.mode === 'original';
        status = 'starting';
        media = new LiveTranslateMedia(message.delay, snapshot => {
          if (snapshot.paused !== paused && status === 'running') {
            setStatus('on', runningStatus(snapshot.paused));
          }
          paused = snapshot.paused;
          const epoch = snapshot.epoch;
          pageSnapshot(snapshot);
          chrome.runtime.sendMessage({ target: 'offscreen', type: 'media', id: sessionId, media: snapshot }).then(reply => {
            if (typeof reply?.value !== 'string' || sessionId !== message.id || media?.epoch !== epoch) return;
            // The first report may arrive before capture starts. Keep sending
            // the timeline until the active offscreen session acknowledges it.
            if ('pageTranscript' in snapshot) acknowledgedTranscript = snapshot.pageTranscript;
            const text = reply.value ? `Argomento: ${reply.value}` : '';
            if (topicEl.textContent !== text) {
              ensureOverlay();
              topicEl.textContent = text;
            }
          }).catch(() => {});
        });
        paused = media.held;
        setStatus('connecting', original ? 'Avvio dello studio…' : 'Connessione…');
      } else {
        media.setDelay(message.delay);
      }
      respond(pageSnapshot(media.snapshot(), true));
      return;
    }
    if (!sessionId || message.id !== sessionId) return;
    if (message.type === 'suggestion-ready') {
      // The host page can read its DOM. Keep the viewer's question and source
      // in the extension panel; only announce that a suggestion is available.
      showNoteToast('Un collegamento di studio è pronto nel pannello di A margine.');
      return;
    }
    if (message.type === 'snapshot') {
      respond(pageSnapshot(media.snapshot()));
      return;
    }
    if (message.type === 'control') {
      cancelNativeReplay();
      media.control(message.action).then(snapshot => respond({ media: pageSnapshot(snapshot) }), error => respond({ error: error.message }));
      return true;
    }
    if (message.type === 'notice') {
      setStatus('error', message.text);
      return;
    }
    if (message.type === 'status') {
      status = message.state;
      switch (message.state) {
        case 'running':
          setStatus('on', runningStatus(paused));
          break;
        case 'reconnecting':
          setStatus('connecting', 'Riconnessione…');
          break;
        case 'error':
        case 'stopped':
          cancelNativeReplay();
          media.close();
          transcripts.close();
          acknowledgedTranscript = undefined;
          sessionId = media = null;
          if (message.state === 'stopped') {
            removeOverlay();
            break;
          }
          setStatus('error', String(message.message || 'Errore di traduzione').slice(0, 300));
          removeTimer = setTimeout(removeOverlay, 8000);
          break;
      }
      return;
    }

    if (message.type === 'caption') {
      ensureOverlay();
      renderCaption(outputEl, message.output, SHOW_OUT);
      renderCaption(inputEl, message.input, SHOW_IN);
    }
  });
})();
