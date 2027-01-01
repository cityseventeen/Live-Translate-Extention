export const INPUT_RATE = 16000;
export const VOICE_RATE = 24000;

// Keep wall-clock audio, including silence, without retaining the whole session.
export class RecentAudio {
  constructor(seconds) {
    this.samples = new Int16Array(seconds * INPUT_RATE);
    this.clear();
  }

  clear() {
    this.samples.fill(0);
    this.next = 0;
    this.length = 0;
    this.total = 0;
    this.marks = [];
  }

  resize(seconds) {
    const capacity = seconds * INPUT_RATE;
    if (capacity === this.samples.length) return;
    const length = Math.min(this.length, capacity);
    const retained = this.snapshot(this.total - length, this.total);
    this.samples = new Int16Array(capacity);
    this.samples.set(retained);
    this.length = length;
    this.next = length % capacity;
    this.marks = this.marks.filter(mark => mark.to > this.total - length);
  }

  push(pcm, anchor, voiced) {
    const capacity = this.samples.length;
    const tail = pcm.subarray(Math.max(0, pcm.length - capacity));
    const first = Math.min(tail.length, capacity - this.next);
    this.samples.set(tail.subarray(0, first), this.next);
    this.samples.set(tail.subarray(first), 0);
    this.next = (this.next + tail.length) % capacity;
    this.length = Math.min(this.length + tail.length, capacity);
    if (anchor) this.marks.push({ ...anchor, from: this.total, to: this.total + pcm.length, voiced });
    this.total += pcm.length;
    while (this.marks.length && this.marks[0].to <= this.total - this.length) this.marks.shift();
  }

  snapshot(from = this.total - this.length, to = this.total) {
    const result = new Int16Array(to - from);
    const capacity = this.samples.length;
    const start = (this.next - (this.total - from) + capacity) % capacity;
    const first = Math.min(result.length, capacity - start);
    result.set(this.samples.subarray(start, start + first));
    result.set(this.samples.subarray(0, result.length - first), first);
    return result;
  }

  // The source can be ahead of both the picture and the sound. Cut at the
  // visible player time, including a partial packet, before applying the limit.
  passage(through, seconds, after = 0, since = -Infinity) {
    const last = this.marks.findLast(mark => mark.time < through);
    if (!last) return null;
    const sampleAt = (mark, time) => Math.min(mark.to, mark.from + (time - mark.time) * INPUT_RATE / mark.rate);
    const to = Math.floor(sampleAt(last, through));
    // Enabling automatic analysis can split a worklet packet still in flight.
    const boundary = Number.isFinite(since) && this.marks.findLast(mark => mark.time < since);
    const from = Math.max(after, this.total - this.length, to - seconds * INPUT_RATE, boundary ? Math.ceil(sampleAt(boundary, since)) : 0);
    if (to <= from) return null;
    const first = this.marks.find(mark => mark.to > from);
    return {
      from, to, start: first.time + (from - first.from) * first.rate / INPUT_RATE,
      end: last.time + (to - last.from) * last.rate / INPUT_RATE, clock: last.clock,
      voiced: this.marks.some(mark => mark.voiced && mark.to > from && mark.from < to),
      pcm: this.snapshot(from, to),
    };
  }
}

// The worklet's native sample rate depends on the capture device. Providers
// receive 100 ms packets of mono PCM16, regardless of the browser's block size.
export class InputPackets {
  constructor(rate) {
    this.rate = rate;
    this.block = new Float32Array(Math.round(rate / 10));
    this.used = 0;
  }

  push(samples, consume) {
    let offset = 0;
    while (offset < samples.length) {
      const take = Math.min(samples.length - offset, this.block.length - this.used);
      this.block.set(samples.subarray(offset, offset + take), this.used);
      offset += take;
      this.used += take;
      if (this.used === this.block.length) this.flush(consume);
    }
  }

  flush(consume) {
    if (!this.used) return;
    const length = Math.round(this.used * INPUT_RATE / this.rate);
    const pcm = new Int16Array(length);
    let energy = 0;
    for (let i = 0; i < length; i++) {
      const index = i * this.rate / INPUT_RATE;
      const left = Math.floor(index);
      const a = this.block[left];
      const b = this.block[Math.min(left + 1, this.used - 1)];
      const sample = Math.max(-1, Math.min(1, a + (index - left) * (b - a)));
      energy += sample * sample;
      pcm[i] = Math.round(sample * (sample < 0 ? 32768 : 32767));
    }
    this.used = 0;
    if (length) consume(pcm, energy / length > 0.000025);
  }
}

export function wavFile(packets) {
  const size = packets.reduce((sum, packet) => sum + packet.byteLength, 0);
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const label = (offset, text) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  label(0, 'RIFF');
  view.setUint32(4, 36 + size, true);
  label(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, INPUT_RATE, true);
  view.setUint32(28, INPUT_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  label(36, 'data');
  view.setUint32(40, size, true);
  return new Blob([header, ...packets], { type: 'audio/wav' });
}

export function encodePCM(pcm) {
  return btoa(String.fromCharCode(...new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength)));
}

export function decodeBase64(text) {
  return Uint8Array.from(atob(text), char => char.charCodeAt(0));
}

export function voiceBuffer(context, bytes, rate = VOICE_RATE) {
  const length = Math.floor(bytes.byteLength / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const buffer = context.createBuffer(1, length, rate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) channel[i] = view.getInt16(i * 2, true) / 32768;
  return buffer;
}

// Include only speech that actually reached the listener. The final buffer may
// be halfway through when the player pauses; future scheduled speech is excluded.
export function heardSlices(history, now, seconds) {
  const result = [];
  let remaining = seconds;
  for (let i = history.length - 1; i >= 0 && remaining > 0; i--) {
    const { buffer, start, rate, offset = 0, duration = buffer.duration } = history[i];
    const heard = Math.min(duration / rate, now - start);
    if (heard <= 0) continue;
    const take = Math.min(remaining, heard);
    result.push({ buffer, rate, offset: offset + (heard - take) * rate, duration: take * rate });
    remaining -= take;
  }
  return result.reverse();
}

function play(context, nodes, buffer, start, rate = 1, offset = 0, duration = buffer.duration) {
  const node = context.createBufferSource();
  node.buffer = buffer;
  node.playbackRate.value = rate;
  node.connect(context.destination);
  nodes.add(node);
  node.onended = () => {
    nodes.delete(node);
    node.disconnect();
  };
  node.start(start, offset, duration);
  return node;
}

function stopNodes(nodes) {
  for (const node of nodes) {
    node.stop();
    node.disconnect();
  }
  nodes.clear();
}

const LEADS = { fast: [0.2, 0.6], balanced: [0.4, 1.2], smooth: [0.8, 2] };

export class VoicePlayback {
  constructor(context, auxiliary, settings) {
    this.context = context;
    this.auxiliary = auxiliary; // remains running for replay and answers during a pause
    this.nodes = new Set();
    this.auxNodes = new Set();
    this.configure(settings);
    this.clear();
  }

  configure(settings) {
    this.seconds = settings.replaySeconds;
    [this.minLead, this.maxLead] = LEADS[settings.bufferMode] || LEADS.balanced;
    this.lead = Math.max(this.minLead, Math.min(this.maxLead, this.lead ?? this.minLead));
  }

  clear() {
    stopNodes(this.nodes);
    this.stopAux();
    this.history = [];
    this.next = 0;
    this.lead = this.minLead;
    this.lastAdjustment = 0;
  }

  discardQueued() {
    const now = this.context.currentTime;
    stopNodes(this.nodes);
    this.history = this.history.filter(item => item.start < now);
    for (const item of this.history) item.duration = Math.min(item.duration, (now - item.start) * item.rate);
    this.next = 0;
  }

  schedule(bytes, due, rateHz, deadline) {
    const now = this.context.currentTime;
    const buffer = voiceBuffer(this.context, bytes, rateHz);
    // Caption speech has a known slot on the video timeline. Do not leave an
    // old utterance queued beyond the end of the next caption (e.g. at 2×).
    if (deadline != null && this.next > Math.max(now, deadline)) this.discardQueued();
    if (this.next > 0 && now > this.next && now - this.next < 1.5) {
      this.lead = Math.min(this.maxLead, this.lead + 0.2);
      this.lastAdjustment = now;
    } else if (now - this.lastAdjustment > 20) {
      this.lead = Math.max(this.minLead, this.lead - 0.1);
      this.lastAdjustment = now;
    }
    const lead = deadline == null ? this.lead : 0.01;
    const start = Math.max(due, this.next > now ? this.next : now + lead);
    const backlog = start - Math.max(now + this.lead, due);
    const rate = deadline != null ? Math.max(1, Math.min(2, buffer.duration / Math.max(0.1, deadline - start))) :
      backlog > 3 ? 1.12 : backlog > 1.5 ? 1.06 : 1;
    const node = play(this.context, this.nodes, buffer, start, rate);
    this.next = start + buffer.duration / rate;
    this.history.push({ buffer, start, rate, node, offset: 0, duration: buffer.duration });

    // Retain the last N seconds of heard *speech*, even after a long silence.
    let heard = 0;
    for (let i = this.history.length - 1; i >= 0; i--) {
      const item = this.history[i];
      heard += Math.max(0, Math.min(item.duration / item.rate, now - item.start));
      if (heard >= this.seconds) {
        this.history.splice(0, i);
        break;
      }
    }
    return start;
  }

  changeDelay(delta, followPicture = false) {
    const now = this.context.currentTime;
    let next = now;
    const history = [];
    for (const item of this.history) {
      const end = item.start + item.duration / item.rate;
      if (end <= now || (!followPicture && item.start <= now)) {
        history.push(item);
        next = Math.max(next, end);
        continue;
      }
      item.node.stop();
      const heard = Math.max(0, (now - item.start) * item.rate);
      if (heard) history.push({ ...item, duration: heard });
      // On an explicit change, hold the unheard tail or skip forward with the
      // picture. Replay still contains the prefix that was actually heard.
      const due = item.start + delta;
      const skip = followPicture ? Math.max(heard, (now - due) * item.rate) : 0;
      const duration = item.duration - skip;
      if (duration <= 0) continue;
      const start = Math.max(next, due + skip / item.rate);
      const offset = item.offset + skip;
      const node = play(this.context, this.nodes, item.buffer, start, item.rate, offset, duration);
      history.push({ ...item, start, offset, duration, node });
      next = start + duration / item.rate;
    }
    this.history = history;
    this.next = next;
  }

  stopAux() {
    stopNodes(this.auxNodes);
  }

  replay() {
    this.stopAux();
    const clips = heardSlices(this.history, this.context.currentTime, this.seconds);
    if (!clips.length) throw new Error('Non hai ancora ascoltato una traduzione da riascoltare.');
    let next = this.auxiliary.currentTime;
    for (const { buffer, rate, offset, duration } of clips) {
      play(this.auxiliary, this.auxNodes, buffer, next, rate, offset, duration);
      next += duration / rate;
    }
  }

  replayOriginal(pcm) {
    if (!pcm.length) throw new Error('Non hai ancora ascoltato audio in questa sessione.');
    const buffer = voiceBuffer(this.auxiliary, new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength), INPUT_RATE);
    this.stopAux();
    play(this.auxiliary, this.auxNodes, buffer, this.auxiliary.currentTime);
  }

  speakAndWait(bytes, rate, signal) {
    if (signal.aborted) return;
    const node = play(this.auxiliary, this.auxNodes, voiceBuffer(this.auxiliary, bytes, rate), this.auxiliary.currentTime);
    return new Promise(resolve => node.addEventListener('ended', resolve, { once: true }));
  }
}
