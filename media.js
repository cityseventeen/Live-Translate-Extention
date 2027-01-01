// Injected in the clicked tab's isolated world, before content.js.
(() => {
  if (globalThis.LiveTranslateMedia) return;
  const FPS = 12;
  const timestamp = () => performance.timeOrigin + performance.now();
  const newEpoch = () => crypto.getRandomValues(new Uint32Array(4)).join('-');

  // Buffer displayed pictures, not the media URL. This also works on a
  // non-seekable HTML video (e.g. a live MediaStream). No pixel readback,
  // recording, network download or second audio track is involved.
  class DelayedPicture {
    constructor(video, delay) {
      this.video = video;
      this.delay = delay;
      this.frames = [];
      this.pool = [];
      this.canvas = video.ownerDocument.createElement('canvas');
      this.canvas.setAttribute('aria-hidden', 'true');
      this.canvas.style.cssText = 'position:absolute;pointer-events:none;margin:0;padding:0;border:0;background:black;max-width:none;max-height:none;';
      video.after(this.canvas);
      this.screen = this.canvas.getContext('2d', { alpha: false });
      this.visible = video.currentTime;
      this.elapsed = 0;
      this.lastTick = performance.now();
      this.geometry();
    }

    geometry() {
      const video = this.video;
      const style = video.ownerDocument.defaultView.getComputedStyle(video);
      Object.assign(this.canvas.style, {
        left: `${video.offsetLeft}px`, top: `${video.offsetTop}px`,
        width: `${video.offsetWidth}px`, height: `${video.offsetHeight}px`,
        objectFit: style.objectFit, objectPosition: style.objectPosition, zIndex: style.zIndex,
        // Leave the native controls visible and clickable as the pointer enters.
        clipPath: video.controls && (video.matches(':hover') || video.matches(':focus-visible')) ? 'inset(0 0 44px 0)' : '',
      });
    }

    show(frame) {
      if (this.canvas.width !== frame.image.width || this.canvas.height !== frame.image.height) {
        this.canvas.width = frame.image.width;
        this.canvas.height = frame.image.height;
      }
      this.screen.drawImage(frame.image, 0, 0);
      this.visible = frame.position;
    }

    tick(held, retime) {
      const video = this.video;
      const now = performance.now();
      if (!held && !this.wasHeld) this.elapsed += (now - this.lastTick) / 1000;
      this.wasHeld = held;
      this.lastTick = now;
      if (video.readyState < 2) return;
      if (this.lastPosition !== video.currentTime && (!held || !this.frames.length)) {
        // Bound the raw picture budget independently of aspect ratio or delay.
        const pixels = Math.min(854 * 480, 18e6 / (this.delay * FPS + 3));
        const scale = Math.min(1, Math.sqrt(pixels / (video.videoWidth * video.videoHeight)));
        const image = this.pool.pop() || video.ownerDocument.createElement('canvas');
        const width = Math.max(1, Math.round(video.videoWidth * scale));
        const height = Math.max(1, Math.round(video.videoHeight * scale));
        if (image.width !== width || image.height !== height) {
          image.width = width;
          image.height = height;
        }
        image.getContext('2d', { alpha: false }).drawImage(video, 0, 0, width, height);
        this.lastPosition = video.currentTime;
        const frame = { image, position: video.currentTime, at: this.elapsed };
        if (!this.painted) {
          this.show(frame);
          this.painted = true;
        }
        this.frames.push(frame);
      }
      if (held && !retime) return;
      let latest;
      while (this.frames.length && this.frames[0].at <= this.elapsed - this.delay) {
        latest = this.frames.shift();
        this.pool.push(latest.image);
      }
      // A shorter delay can release several seconds at once. Paint only the
      // frame the viewer will see, even when retiming a paused player.
      if (latest) this.show(latest);
    }

    close() {
      this.canvas.remove();
      this.frames = [];
      this.pool = [];
    }
  }

  function candidates(doc, result) {
    for (const player of doc.querySelectorAll('video, audio')) {
      if (player.readyState || player.currentSrc || player.srcObject) result.push(player);
    }
    for (const frame of doc.querySelectorAll('iframe')) {
      try {
        if (frame.contentDocument) candidates(frame.contentDocument, result);
      } catch { /* cross-origin frame: only tab audio is accessible */ }
    }
    return result;
  }

  function score(player) {
    const rect = player.getBoundingClientRect();
    return (player.paused ? 0 : 1e10) + rect.width * rect.height;
  }

  class MediaController {
    constructor(delay, report) {
      this.delay = delay;
      this.report = report;
      this.inspect();
      this.timer = setInterval(() => this.tick(), 1000 / FPS);
    }

    inspect() {
      this.lastInspect = performance.now();
      const best = MediaController.primaryPlayer(this.player, this.pauseLocked);
      if (best !== this.player) this.attach(best);
      this.updatePicture();
      this.picture?.geometry();
    }

    static primaryPlayer(previous, pauseLocked = false) {
      const players = candidates(document, []);
      let best = players.includes(previous) ? previous : null;
      // A background player/ad starting while the viewer is studying must not
      // silently switch the source and restart the dubbing.
      if (!best || !pauseLocked) {
        for (const player of players) {
          if (!best || score(player) > score(best)) best = player;
        }
      }
      return best;
    }

    attach(player) {
      this.events?.abort();
      this.player = player;
      this.reset();
      this.pauseLocked = false;
      if (!player) return;
      this.events = new AbortController();
      const listen = (name, fn) => player.addEventListener(name, fn, { signal: this.events.signal });
      for (const name of ['seeking', 'emptied', 'loadedmetadata']) {
        listen(name, () => {
          // A seek can emit multiple `seeking` events; the final position is
          // sampled on seeked. Each discontinuity invalidates pending speech.
          this.reset(name === 'seeking' && player.paused);
          this.updatePicture();
          this.publish();
        });
      }
      for (const name of ['playing', 'play', 'canplay', 'seeked', 'pause', 'ended', 'ratechange', 'waiting']) {
        listen(name, () => {
          if (name === 'waiting') this.waiting = true;
          if (['playing', 'canplay', 'seeked', 'ended'].includes(name)) this.waiting = false;
          if (name === 'pause') this.pauseLocked = !player.ended;
          if (name === 'play' || name === 'ended') this.pauseLocked = this.manual = false;
          this.tickPicture();
          this.publish();
        });
      }
    }

    reset(keepPause = false) {
      this.picture?.close();
      this.picture = null;
      this.epoch = newEpoch();
      this.failed = this.waiting = false;
      if (!keepPause) this.manual = false;
    }

    get held() {
      const p = this.player;
      // At natural end the delayed pictures and already translated speech drain.
      return !!(this.manual || p?.seeking || this.waiting || (p?.paused && !p.ended));
    }

    updatePicture() {
      const p = this.player;
      const usable = this.delay && !this.failed && p?.localName === 'video' && p.videoWidth &&
        p.offsetWidth && !p.mediaKeys && p.ownerDocument.fullscreenElement !== p &&
        p.ownerDocument.pictureInPictureElement !== p;
      if (usable && !this.picture) this.picture = new DelayedPicture(p, this.delay);
      if (usable && this.picture.canvas.parentElement !== p.parentElement) p.after(this.picture.canvas);
      if (!usable && this.picture) {
        this.picture.close();
        this.picture = null;
      }
    }

    setDelay(delay) {
      if (delay === this.delay) return;
      this.delay = delay;
      if (this.picture) this.picture.delay = delay;
      this.updatePicture();
      this.tickPicture(true);
      if (this.picture) this.picture.pool.length = 0;
    }

    tickPicture(retime = false) {
      try {
        this.picture?.tick(this.held, retime);
      } catch {
        this.failed = true;
        this.picture?.close();
        this.picture = null;
      }
    }

    tick() {
      const inspect = performance.now() - this.lastInspect >= 500;
      if (inspect) this.inspect();
      this.tickPicture();
      if (inspect) this.publish();
    }

    snapshot() {
      const p = this.player;
      return {
        epoch: this.epoch, sampledAt: timestamp(), hasMedia: !!p,
        position: Number.isFinite(p?.currentTime) ? p.currentTime : null,
        visible: this.picture?.visible ?? (Number.isFinite(p?.currentTime) ? p.currentTime : null),
        rate: p?.playbackRate || 1, paused: this.held, localPause: !!this.manual, ended: !!p?.ended,
        delay: this.picture ? this.delay : 0, requestedDelay: this.delay,
      };
    }

    publish() { this.report(this.snapshot()); }

    async control(action) {
      if (action === 'resume' || (action === 'toggle' && this.held)) {
        this.manual = false;
        if (this.player?.paused && !(action === 'resume' && this.player.ended)) await this.player.play();
      } else {
        this.manual = true;
        if (this.player && !this.player.ended) this.player.pause();
      }
      this.tickPicture();
      this.publish();
      return this.snapshot();
    }

    close() {
      clearInterval(this.timer);
      this.events?.abort();
      this.picture?.close();
    }
  }
  globalThis.LiveTranslateMedia = MediaController;
})();
