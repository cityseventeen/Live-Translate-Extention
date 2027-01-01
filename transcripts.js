import { formatTime } from './settings.js';

let database;

function openDatabase() {
  if (!database) {
    database = new Promise((resolve, reject) => {
      // The database name is also the upgrade path for Live Translate 2.0.
      const request = indexedDB.open('live-translate-history', 5);
      request.onupgradeneeded = ({ oldVersion }) => {
        const db = request.result;
        if (oldVersion < 1) {
          db.createObjectStore('sessions', { keyPath: 'id' });
          const cues = db.createObjectStore('cues', { keyPath: ['sessionId', 'index'] });
          cues.createIndex('position', ['sessionId', 'epoch', 'time']);
        }
        if (oldVersion < 2) db.createObjectStore('notes', { keyPath: 'id' });
        if (oldVersion < 3) {
          const insights = db.createObjectStore('insights', { keyPath: ['sessionId', 'epoch', 'batch'] });
          insights.createIndex('session', 'sessionId');
        }
        if (oldVersion < 4) db.createObjectStore('questions', { keyPath: ['sessionId', 'index'] });
        if (oldVersion < 5) {
          const notes = request.transaction.objectStore('notes');
          notes.createIndex('source', 'sourceKey');
          notes.createIndex('session', 'sessionId');
          db.createObjectStore('materials', { keyPath: 'id' });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); database = null; };
        resolve(db);
      };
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

export function addNote(note) {
  return run('notes', 'readwrite', tx => tx.objectStore('notes').add(note));
}

export function getNote(id) {
  return run('notes', 'readonly', tx => tx.objectStore('notes').get(id));
}

export async function listNotes() {
  const notes = await run('notes', 'readonly', tx => tx.objectStore('notes').getAll());
  return notes.sort((a, b) => b.createdAt - a.createdAt);
}

export async function editNote(id, text, tag) {
  const found = await run('notes', 'readwrite', tx => {
    const store = tx.objectStore('notes');
    const read = store.get(id);
    // Read and update in one transaction: a stale editor cannot recreate a
    // note deleted in another window or overwrite its captured time/context.
    read.onsuccess = () => { if (read.result) store.put({ ...read.result, text, tag }); };
    return read;
  });
  if (!found) throw new Error('Questo appunto è stato eliminato.');
}

export function deleteNote(id) {
  return run('notes', 'readwrite', tx => tx.objectStore('notes').delete(id));
}

export function saveInsights(items) {
  return run('insights', 'readwrite', tx => {
    for (const item of items) tx.objectStore('insights').put(item);
  });
}

export function listInsights() {
  return run('insights', 'readonly', tx => tx.objectStore('insights').getAll());
}

export function deleteInsights(sessionId) {
  return run('insights', 'readwrite', tx => {
    const store = tx.objectStore('insights');
    const cursor = store.index('session').openKeyCursor(IDBKeyRange.only(sessionId));
    cursor.onsuccess = () => {
      if (!cursor.result) return;
      store.delete(cursor.result.primaryKey);
      cursor.result.continue();
    };
  });
}

export function saveQuestion(turn) {
  return run('questions', 'readwrite', tx => tx.objectStore('questions').put(turn));
}

export function listQuestions() {
  return run('questions', 'readonly', tx => tx.objectStore('questions').getAll());
}

export function resolveQuestion(sessionId, index) {
  return run('questions', 'readwrite', tx => {
    const store = tx.objectStore('questions');
    const read = store.get([sessionId, index]);
    read.onsuccess = () => { if (read.result) store.put({ ...read.result, resolved: true }); };
  });
}

export function deleteQuestions(sessionId) {
  return run('questions', 'readwrite', tx => tx.objectStore('questions').delete(sessionRange(sessionId)));
}

export function addMaterial(material) {
  return run('materials', 'readwrite', tx => tx.objectStore('materials').add(material));
}

export function deleteMaterial(id) {
  return run('materials', 'readwrite', tx => tx.objectStore('materials').delete(id));
}

export function listMaterials() {
  return run('materials', 'readonly', tx => tx.objectStore('materials').getAll());
}

export async function readSuggestionSources(selection, currentId) {
  if (selection.includes('all')) {
    // Same snapshot as the full export, including sources added after Save.
    // Answers/reflective writing are separate from unresolved questions.
    const archive = await readStudyArchive();
    return { ...archive, answers: archive.questions, fullArchive: true };
  }
  const result = { questions: [], answers: [], notes: [], materials: [], sessions: [], cues: [], insights: [] };
  await run(['questions', 'notes', 'materials', 'sessions', 'cues', 'insights'], 'readonly', tx => {
    function collect(name, request) {
      request.onsuccess = () => { for (const row of request.result) result[name].push(row); };
    }
    for (const value of new Set(selection)) {
      const id = value === 'current' ? currentId : value.slice(value.indexOf(':') + 1);
      if (value === 'current' || value.startsWith('session:')) {
        collect('questions', tx.objectStore('questions').getAll(sessionRange(id)));
        collect('notes', tx.objectStore('notes').index('session').getAll(id));
      } else if (value.startsWith('notebook:')) {
        collect('notes', tx.objectStore('notes').index('source').getAll(id));
      } else if (value.startsWith('document:')) {
        collect('materials', tx.objectStore('materials').getAll(id));
      } else if (value.startsWith('answers:')) {
        collect('answers', tx.objectStore('questions').getAll(sessionRange(id)));
      } else if (value.startsWith('transcript:')) {
        collect('sessions', tx.objectStore('sessions').getAll(id));
        collect('cues', tx.objectStore('cues').getAll(sessionRange(id)));
      } else if (value.startsWith('analysis:')) {
        collect('insights', tx.objectStore('insights').index('session').getAll(id));
      }
    }
  });
  return result;
}

export async function readStudyArchive() {
  // One snapshot, even when another answer or transcript is being committed.
  const stores = ['sessions', 'notes', 'questions', 'insights', 'cues', 'materials'];
  const archive = {};
  await run(stores, 'readonly', tx => {
    for (const name of stores) {
      const read = tx.objectStore(name).getAll();
      read.onsuccess = () => { archive[name] = read.result; };
    }
  });
  return archive;
}

export function cueText(cue) {
  const clock = cue.clock === 'media' ? 'video' : 'sessione';
  const lines = [`[${clock} ${formatTime(cue.time)}]`];
  if (cue.input) lines.push(`Originale: ${cue.input.trim()}`);
  if (cue.output) lines.push(`Traduzione: ${cue.output.trim()}`);
  return lines.join('\n');
}
