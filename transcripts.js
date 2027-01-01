import { formatTime } from './settings.js';

let database;

function openDatabase() {
  if (!database) {
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open('live-translate-history', 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore('sessions', { keyPath: 'id' });
        const cues = db.createObjectStore('cues', { keyPath: ['sessionId', 'index'] });
        cues.createIndex('position', ['sessionId', 'epoch', 'time']);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch(error => {
      database = null;
      throw error;
    });
  }
  return database;
}

async function run(stores, mode, operation) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    const request = operation(tx);
    tx.oncomplete = () => resolve(request?.result);
    tx.onabort = tx.onerror = () => reject(tx.error || new Error('Archivio locale non disponibile.'));
  });
}

const sessionRange = id => IDBKeyRange.bound([id, 0], [id, Infinity]);

export function saveSession(info) {
  return run('sessions', 'readwrite', tx => tx.objectStore('sessions').put(info));
}

export function saveCue(cue) {
  return run('cues', 'readwrite', tx => tx.objectStore('cues').put(cue));
}

export async function listSessions() {
  const items = await run('sessions', 'readonly', tx => tx.objectStore('sessions').getAll());
  return items.sort((a, b) => b.startedAt - a.startedAt);
}

export function readCues(id) {
  return run('cues', 'readonly', tx => tx.objectStore('cues').getAll(sessionRange(id)));
}

export async function readContext(id, epoch, cursor, seconds) {
  const range = IDBKeyRange.bound([id, epoch, Math.max(0, cursor - seconds)], [id, epoch, cursor]);
  const cues = await run('cues', 'readonly', tx => tx.objectStore('cues').index('position').getAll(range));
  return cues.filter(cue => (cue.endTime ?? cue.time) <= cursor + 0.1);
}

export function deleteSession(id) {
  return run(['sessions', 'cues'], 'readwrite', tx => {
    tx.objectStore('cues').delete(sessionRange(id));
    tx.objectStore('sessions').delete(id);
  });
}

export function cueText(cue) {
  const clock = cue.clock === 'media' ? 'video' : 'sessione';
  const lines = [`[${clock} ${formatTime(cue.time)}]`];
  if (cue.input) lines.push(`Originale: ${cue.input.trim()}`);
  if (cue.output) lines.push(`Traduzione: ${cue.output.trim()}`);
  return lines.join('\n');
}
