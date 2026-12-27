import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SRC = path.join(ROOT, 'agents', 'src');

const COLORS = {
  cyan: '#1f6f78',
  purple: '#6a4c93',
  green: '#3f6b3a',
  blue: '#2f5c8a',
  orange: '#b4531f',
  red: '#a83232',
  pink: '#a83a6b',
  yellow: '#8a6d12',
};

function parseFrontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { meta: {}, body: text };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_]+):\s*(.*)$/);
    if (!kv) continue;
    meta[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, '');
  }
  return { meta, body: text.slice(m[0].length) };
}

function initials(name) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

const DIVISIONS = {
  academic: 'Academic',
  design: 'Design',
  engineering: 'Engineering',
  finance: 'Finance',
  'game-development': 'Game Development',
  gis: 'GIS',
  healthcare: 'Healthcare',
  marketing: 'Marketing',
  'paid-media': 'Paid Media',
  product: 'Product',
  'project-management': 'Project Management',
  research: 'Research',
  sales: 'Sales',
  security: 'Security',
  'spatial-computing': 'Spatial Computing',
  specialized: 'Specialized',
  support: 'Support',
  testing: 'Testing',
};

const SHORT_IDS = {
  'agents-orchestrator': 'specialized',
  'project-manager-senior': 'project-management',
};

function division(file) {
  const id = file.replace(/\.md$/, '');
  if (SHORT_IDS[id]) return SHORT_IDS[id];
  let best = '';
  for (const key of Object.keys(DIVISIONS)) {
    if ((id === key || id.startsWith(key + '-')) && key.length > best.length) best = key;
  }
  return best || 'specialized';
}

function playbook(body) {
  const items = [];
  const lines = body.split(/\r?\n/);
  let heading = '';
  for (const raw of lines) {
    const line = raw.trim();
    const h = line.match(/^#{2,4}\s+(.*)$/);
    if (h) {
      heading = h[1].replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, '').trim();
      continue;
    }
    const b = line.match(/^(?:[-*]|\d+\.)\s+(.*)$/);
    if (!b) continue;
    const text = b[1]
      .replace(/\*\*|`|__/g, '')
      .replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, '')
      .trim();
    if (text.length < 24 || text.length > 220) continue;
    if (/^\[|\]\(|<|http/.test(text)) continue;
    if (/identity|communication style|success metrics/i.test(heading)) continue;
    items.push({ heading, text });
  }
  return items;
}

let cache = null;

export async function loadAgents() {
  if (cache) return cache;
  const files = (await readdir(SRC)).filter((f) => f.endsWith('.md')).sort();
  const agents = [];
  for (const file of files) {
    const raw = await readFile(path.join(SRC, file), 'utf8');
    const { meta, body } = parseFrontmatter(raw);
    const id = file.replace(/\.md$/, '');
    const name = meta.name || id;
    const div = division(file);
    agents.push({
      id,
      name,
      division: div,
      category: DIVISIONS[div] || 'Specialized',
      description: meta.description || '',
      vibe: meta.vibe || '',
      accent: COLORS[(meta.color || '').toLowerCase()] || '#57534a',
      initials: initials(name),
      prompt: body.trim(),
      playbook: playbook(body),
    });
  }
  agents.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
  cache = agents;
  return agents;
}

export async function getAgent(id) {
  const agents = await loadAgents();
  return agents.find((a) => a.id === id) || null;
}

export function publicAgent(a) {
  const { playbook: _pb, prompt: _prompt, ...rest } = a;
  return rest;
}
