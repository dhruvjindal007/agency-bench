import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import * as viking from './viking.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DATA = path.join(ROOT, 'data');
const MEMORY = path.join(DATA, 'memory.json');
const CHATS = path.join(DATA, 'chats.json');

let queue = Promise.resolve();
function serial(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return fallback;
    throw err;
  }
}

async function writeJson(file, value) {
  await mkdir(DATA, { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(value, null, 2), 'utf8');
  await rename(tmp, file);
}

const STOP = new Set('a an the and or but to of in on for with about from is are was were be been do does did i you we they he she it this that these those my your our their me us them as at by not no so if then than can could would should will just also very more most some any what when where which who how why'.split(' '));

export function tokens(text) {
  return [...new Set(
    String(text)
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/[\s-]+/)
      .filter((w) => w.length > 2 && !STOP.has(w)),
  )];
}

function overlap(a, b) {
  const set = new Set(tokens(b));
  return tokens(a).filter((w) => set.has(w)).length;
}

export function listMemory() {
  return serial(async () => {
    const rows = await readJson(MEMORY, []);
    return rows.sort((x, y) => y.createdAt.localeCompare(x.createdAt));
  });
}

// Semantic recall through OpenViking. Keeps the best note if it passes the score cut.
// Falls back to word overlap on any error.
export async function recall(text, limit = 3) {
  const rows = await serial(() => readJson(MEMORY, []));
  const q = String(text || '').trim();
  if (!q) return [];
  try {
    const [best] = await viking.search(q);
    const note = best && rows.find((m) => m.id === best.id);
    return note ? [{ ...note, score: best.score, via: 'openviking' }] : [];
  } catch {
    return rows
      .map((m) => ({ ...m, score: overlap(q, m.text), via: 'overlap' }))
      .filter((m) => m.score > 0)
      .sort((x, y) => y.score - x.score || y.createdAt.localeCompare(x.createdAt))
      .slice(0, limit);
  }
}

// Copy any local note that OpenViking does not have yet. Never throws.
export async function syncMemory() {
  const ping = await viking.ping();
  if (!ping.available) return { available: false, total: 0, synced: 0, reason: ping.reason };
  const rows = await serial(() => readJson(MEMORY, []));
  let synced = 0;
  for (const m of rows) {
    try {
      if (await viking.writeNote(m)) synced += 1;
    } catch {
      // Skip this note. The next boot tries again.
    }
  }
  return { available: true, total: rows.length, synced, reason: '' };
}

export function addMemory({ text, agentId = null, source = 'note' }) {
  return serial(async () => {
    const rows = await readJson(MEMORY, []);
    const entry = {
      id: randomUUID(),
      text: String(text).trim().slice(0, 500),
      agentId: agentId || null,
      source,
      createdAt: new Date().toISOString(),
    };
    rows.push(entry);
    await writeJson(MEMORY, rows);
    await viking.writeNote(entry).catch(() => {});
    return entry;
  });
}

export function deleteMemory(id) {
  return serial(async () => {
    const rows = await readJson(MEMORY, []);
    const next = rows.filter((m) => m.id !== id);
    if (next.length === rows.length) return false;
    await writeJson(MEMORY, next);
    await viking.deleteNote(id).catch(() => {});
    return true;
  });
}

export function getChat(agentId) {
  return serial(async () => {
    const chats = await readJson(CHATS, {});
    return chats[agentId] || [];
  });
}

export function appendChat(agentId, ...messages) {
  return serial(async () => {
    const chats = await readJson(CHATS, {});
    chats[agentId] = [...(chats[agentId] || []), ...messages].slice(-200);
    await writeJson(CHATS, chats);
    return chats[agentId];
  });
}

export function clearChat(agentId) {
  return serial(async () => {
    const chats = await readJson(CHATS, {});
    chats[agentId] = [];
    await writeJson(CHATS, chats);
    return true;
  });
}
