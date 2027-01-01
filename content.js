// Injected on demand (chrome.scripting) when translation starts. Guarded so
// re-injection after navigation or a second start is a no-op.
(() => {
  if (window.__liveTranslateLoaded) return;
  window.__liveTranslateLoaded = true;

  const SHOW_OUT = 240; // visible caption window (translated text)
  const SHOW_IN = 150; // visible caption window (source text)

  let overlay = null;
  let statusTextEl = null;
  let outputEl = null;
  let inputEl = null;
  let removeTimer = null;
  let media = null;
  let sessionId = null;
  let status = '';
  let paused = false;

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

    overlay.appendChild(statusRow);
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

    if (message.type === 'attach') {
      if (sessionId !== message.id) {
        media?.close();
        removeOverlay();
        sessionId = message.id;
        status = 'starting';
        media = new LiveTranslateMedia(message.delay, snapshot => {
          if (snapshot.paused !== paused && status === 'running') {
            setStatus('on', snapshot.paused ? 'In pausa' : 'Traduzione attiva');
          }
          paused = snapshot.paused;
          chrome.runtime.sendMessage({ target: 'offscreen', type: 'media', id: sessionId, media: snapshot }).catch(() => {});
        });
        paused = media.held;
        setStatus('connecting', 'Connessione…');
      }
      respond(media.snapshot());
      return;
    }
    if (!sessionId || message.id !== sessionId) return;
    if (message.type === 'control') {
      media.control(message.action).then(snapshot => respond({ media: snapshot }), error => respond({ error: error.message }));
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
          setStatus('on', paused ? 'In pausa' : 'Traduzione attiva');
          break;
        case 'reconnecting':
          setStatus('connecting', 'Riconnessione…');
          break;
        case 'error':
        case 'stopped':
          media.close();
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
