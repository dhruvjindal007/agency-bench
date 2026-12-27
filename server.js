import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { loadAgents, getAgent, publicAgent } from './lib/agents.js';
import * as store from './lib/store.js';
import { composeReply } from './lib/offline.js';
import { checkModel, composeLiveReply } from './lib/live.js';
import { ping as vikingPing } from './lib/viking.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT) || 4310;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
};

function send(res, status, data, headers = {}) {
  const body = typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16 * 1024) throw Object.assign(new Error('Body too large'), { status: 413 });
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('Invalid JSON'), { status: 400 });
  }
}

async function serveStatic(res, pathname) {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const file = path.resolve(PUBLIC, rel);
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, { error: 'Forbidden' });
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    res.end(data);
  } catch {
    send(res, 404, { error: 'Not found' });
  }
}

async function api(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean); // ['api', ...]
  const [, section, a, b] = parts;

  if (req.method === 'GET' && section === 'agents') {
    const agents = await loadAgents();
    return send(res, 200, { agents: agents.map(publicAgent) });
  }

  if (req.method === 'GET' && section === 'status') {
    const [model, vk] = await Promise.all([checkModel(), vikingPing()]);
    const memory = {
      mode: vk.available ? 'semantic' : 'overlap',
      available: vk.available,
      url: vk.url,
      reason: vk.reason,
    };
    return send(res, 200, { mode: model.available ? 'live' : 'offline', ...model, memory });
  }

  if (section === 'memory') {
    if (req.method === 'GET' && a === 'recall') {
      const q = url.searchParams.get('q') || '';
      return send(res, 200, { items: await store.recall(q) });
    }
    if (req.method === 'GET') {
      return send(res, 200, { items: await store.listMemory() });
    }
    if (req.method === 'POST' && !a) {
      const body = await readBody(req);
      const text = String(body.text || '').trim();
      if (!text) return send(res, 400, { error: 'Write a note first.' });
      const entry = await store.addMemory({ text, agentId: body.agentId || null, source: 'note' });
      return send(res, 201, { item: entry });
    }
    if (req.method === 'DELETE' && a) {
      const ok = await store.deleteMemory(decodeURIComponent(a));
      return send(res, ok ? 200 : 404, ok ? { ok: true } : { error: 'Note not found.' });
    }
  }

  if (section === 'chat') {
    if (req.method === 'GET' && a) {
      return send(res, 200, { messages: await store.getChat(decodeURIComponent(a)) });
    }
    if (req.method === 'DELETE' && a) {
      await store.clearChat(decodeURIComponent(a));
      return send(res, 200, { ok: true });
    }
    if (req.method === 'POST' && !a) {
      const body = await readBody(req);
      const text = String(body.text || '').trim().slice(0, 2000);
      if (!text) return send(res, 400, { error: 'Write a task first.' });
      const agent = await getAgent(String(body.agentId || ''));
      if (!agent) return send(res, 404, { error: 'Agent not found.' });

      const recalled = await store.recall(text);
      const history = await store.getChat(agent.id);
      const status = await checkModel();

      let replyText = '';
      let mode = 'offline';
      let model = null;
      let liveError = '';
      if (status.available && body.live !== false) {
        try {
          replyText = await composeLiveReply(agent, text, recalled, history);
          mode = 'live';
          model = status.model;
        } catch (err) {
          liveError = err.message;
        }
      }
      if (!replyText) {
        replyText = composeReply(agent, text, recalled);
        if (liveError) replyText += `\n\n_Live model failed: ${liveError}_`;
      }

      const now = new Date().toISOString();
      const userMsg = { id: randomUUID(), role: 'user', text, at: now };
      const replyMsg = {
        id: randomUUID(),
        role: 'agent',
        text: replyText,
        at: now,
        mode,
        model,
        recalled: recalled.map((m) => m.id),
      };
      await store.appendChat(agent.id, userMsg, replyMsg);

      if (body.remember !== false) {
        await store.addMemory({ text, agentId: agent.id, source: 'chat' });
      }
      return send(res, 200, {
        user: userMsg,
        reply: replyMsg,
        recalled: recalled.map(({ id, text: t, agentId, source, createdAt }) => ({ id, text: t, agentId, source, createdAt })),
      });
    }
  }

  send(res, 404, { error: 'Unknown endpoint.' });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || HOST}`);
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Method not allowed' });
    return await serveStatic(res, url.pathname);
  } catch (err) {
    const status = err.status || 500;
    if (status === 500) console.error(err);
    send(res, status, { error: status === 500 ? 'Server error.' : err.message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Agency Bench is at http://${HOST}:${PORT}`);
  store
    .syncMemory()
    .then((r) => {
      console.log(
        r.available
          ? `OpenViking memory: semantic recall on, ${r.synced}/${r.total} notes synced.`
          : `OpenViking memory: off (${r.reason}) Word-overlap recall is used.`,
      );
    })
    .catch(() => {});
});
