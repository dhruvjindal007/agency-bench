// OpenViking memory adapter. Semantic recall over notes in data/memory.json.
// Every call is best effort: on any error the caller uses the local word match.
const DEFAULT_URL = 'http://127.0.0.1:1933';
const NOTES_URI = 'viking://resources/agency-bench/notes';

export function vikingConfig() {
  return {
    url: (process.env.OPENVIKING_URL || DEFAULT_URL).replace(/\/+$/, ''),
    timeoutMs: Number(process.env.OPENVIKING_TIMEOUT_MS) || 4000,
    // Scores are cosine similarity. Unrelated notes score about 0.65 to 0.78.
    minScore: Number(process.env.OPENVIKING_MIN_SCORE) || 0.8,
    disabled: process.env.OPENVIKING_DISABLE === '1',
  };
}

export function noteUri(id) {
  return `${NOTES_URI}/${id}.md`;
}

function idFromUri(uri) {
  const id = String(uri || '').split('/').pop().replace(/\.md$/, '');
  // Skip OpenViking summary files such as .overview.md.
  return id && !id.startsWith('.') ? id : null;
}

async function request(cfg, method, path, body) {
  const res = await fetch(`${cfg.url}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(cfg.timeoutMs),
  });
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  if (!res.ok || data.status === 'error') {
    const why = data.error?.message || `HTTP ${res.status}`;
    throw new Error(`OpenViking: ${why}`);
  }
  return data;
}

export async function ping() {
  const cfg = vikingConfig();
  if (cfg.disabled) return { available: false, url: cfg.url, reason: 'OPENVIKING_DISABLE=1 is set.' };
  try {
    const res = await fetch(`${cfg.url}/health`, { signal: AbortSignal.timeout(1200) });
    return { available: res.ok, url: cfg.url, reason: res.ok ? '' : `OpenViking answered ${res.status}.` };
  } catch {
    return { available: false, url: cfg.url, reason: `OpenViking did not answer at ${cfg.url}.` };
  }
}

export async function writeNote(entry) {
  const cfg = vikingConfig();
  if (cfg.disabled) return false;
  await request(cfg, 'POST', '/api/v1/content/write', {
    uri: noteUri(entry.id),
    content: entry.text,
    mode: 'replace',
    wait: true,
    // Embed the note text only. Skip the slow VLM summary; text_source is content_only.
    processing_mode: 'vectors_only',
  });
  return true;
}

export async function deleteNote(id) {
  const cfg = vikingConfig();
  if (cfg.disabled) return false;
  await request(cfg, 'DELETE', `/api/v1/fs?uri=${encodeURIComponent(noteUri(id))}&recursive=false`);
  return true;
}

// Returns note ids with scores, best first, with weak matches dropped.
// Throws on transport or API errors.
export async function search(text) {
  const cfg = vikingConfig();
  if (cfg.disabled) throw new Error('disabled');
  const data = await request(cfg, 'POST', '/api/v1/search/find', {
    query: text,
    target_uri: NOTES_URI,
    limit: 3,
  });
  const seen = new Set();
  const rows = [];
  for (const hit of data.result?.resources || []) {
    const id = idFromUri(hit?.uri);
    const score = Number(hit?.score) || 0;
    if (!id || seen.has(id) || score < cfg.minScore) continue;
    seen.add(id);
    rows.push({ id, score });
  }
  return rows.sort((a, b) => b.score - a.score);
}
