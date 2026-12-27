const state = {
  agents: [],
  activeId: null,
  messages: [],
  memory: [],
  recalledIds: new Set(),
  search: '',
  rosterSearch: '',
  rosterCategory: '',
  rosterMatches: [],
  rosterIndex: -1,
  status: null,
};

const els = {
  agentList: document.getElementById('agent-list'),
  rosterSearch: document.getElementById('roster-search'),
  rosterKbd: document.getElementById('roster-kbd'),
  rosterTeamsBtn: document.getElementById('roster-teams-btn'),
  rosterTeamsLabel: document.getElementById('roster-teams-label'),
  rosterChips: document.getElementById('roster-chips'),
  rosterSummary: document.getElementById('roster-summary'),
  rosterClear: document.getElementById('roster-clear'),
  rosterCount: document.getElementById('roster-count'),
  chatAgent: document.getElementById('chat-agent'),
  clearThread: document.getElementById('clear-thread'),
  thread: document.getElementById('thread'),
  composer: document.getElementById('composer'),
  taskInput: document.getElementById('task-input'),
  remember: document.getElementById('remember'),
  sendBtn: document.getElementById('send-btn'),
  composerError: document.getElementById('composer-error'),
  noteForm: document.getElementById('note-form'),
  noteInput: document.getElementById('note-input'),
  memorySearch: document.getElementById('memory-search'),
  memoryList: document.getElementById('memory-list'),
  memoryCount: document.getElementById('memory-count'),
  memoryFile: document.getElementById('memory-file'),
  themeToggle: document.getElementById('theme-toggle'),
  themeLabel: document.getElementById('theme-label'),
  modelStatus: document.getElementById('model-status'),
  modelStatusText: document.getElementById('model-status-text'),
};

/* ---------- Model status ---------- */

function renderStatus() {
  const s = state.status;
  const live = Boolean(s && s.available);
  els.modelStatus.classList.toggle('is-live', live);
  els.modelStatusText.textContent = live
    ? `Live: ${s.model} via Ollama (local)`
    : 'Offline mode: no local model answered';
  if (s && !live && s.reason) els.modelStatus.title = s.reason;
  else els.modelStatus.removeAttribute('title');
  renderMemoryMode();
}

function renderMemoryMode() {
  const mem = state.status && state.status.memory;
  if (mem && mem.available) {
    els.memoryFile.innerHTML = 'Recall: semantic search with OpenViking. Notes stay in <code>data/memory.json</code>.';
    els.memoryFile.title = '';
  } else {
    els.memoryFile.innerHTML = 'Recall: word match. Notes stay in <code>data/memory.json</code>. OpenViking is off.';
    els.memoryFile.title = (mem && mem.reason) || '';
  }
}

/* ---------- Theme ---------- */

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const dark = theme === 'dark';
  els.themeToggle.setAttribute('aria-pressed', String(dark));
  els.themeLabel.textContent = dark ? 'Light mode' : 'Dark mode';
  try {
    localStorage.setItem('agency-bench-theme', theme);
  } catch (e) {}
}

els.themeToggle.addEventListener('click', () => {
  applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
});
applyTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function esc(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function inline(text) {
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/_(.+?)_/g, '<em>$1</em>');
}

function renderMarkdownInto(container, text) {
  // Group bullet lines into one <ul>, keep paragraphs.
  const lines = String(text).split(/\r?\n/);
  let html = '';
  let inList = false;
  for (const raw of lines) {
    const line = raw.trim();
    const bullet = line.match(/^[-*]\s+(.*)$/);
    if (bullet) {
      if (!inList) {
        html += '<ul>';
        inList = true;
      }
      html += `<li>${inline(bullet[1])}</li>`;
      continue;
    }
    if (inList) {
      html += '</ul>';
      inList = false;
    }
    if (!line) continue;
    html += `<p>${inline(line)}</p>`;
  }
  if (inList) html += '</ul>';
  container.innerHTML = html;
}

function timeLabel(iso) {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function activeAgent() {
  return state.agents.find((a) => a.id === state.activeId) || null;
}

function monogram(agent) {
  return `<span class="monogram" style="--tone:${esc(agent.accent)}" aria-hidden="true">${esc(agent.initials)}</span>`;
}

/* ---------- Roster ---------- */

function escRe(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function markMatches(text, q) {
  const tokens = clean(q).split(' ').filter(Boolean).sort((a, b) => b.length - a.length);
  if (!tokens.length) return esc(text);
  const re = new RegExp(`(${tokens.map(escRe).join('|')})`, 'ig');
  return String(text || '')
    .split(re)
    .map((part, i) => (i % 2 === 1 ? `<mark>${esc(part)}</mark>` : esc(part)))
    .join('');
}

function categoryLabel(category) {
  return String(category || 'Other')
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
}

function agentButton(agent) {
  const li = document.createElement('li');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'agent';
  btn.dataset.id = agent.id;
  btn.setAttribute('aria-pressed', String(agent.id === state.activeId));
  if (state.rosterMatches[state.rosterIndex]?.id === agent.id) btn.classList.add('is-cursor');
  btn.innerHTML = `${monogram(agent)}
    <span class="agent-text">
      <span class="agent-name">${markMatches(agent.name, state.rosterSearch)}</span>
      <span class="agent-vibe">${esc(agent.vibe || agent.description)}</span>
    </span>`;
  btn.addEventListener('click', () => selectAgent(agent.id));
  li.append(btn);
  return li;
}

function clean(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function rosterMatchesFor(query, anyTeam = false) {
  const q = clean(query);
  const inCategory = (agent) => anyTeam || !state.rosterCategory || agent.category === state.rosterCategory;
  if (!q) return state.agents.filter(inCategory);
  const tokens = q.split(' ');
  const scored = [];
  for (const agent of state.agents) {
    if (!inCategory(agent)) continue;
    const name = clean(agent.name);
    const category = clean(agent.category);
    const id = clean(agent.id);
    const about = clean(`${agent.description} ${agent.vibe}`);
    const fields = [name, category, id, about].map((text) => [text, text.split(' ')]);
    const hasToken = (t) =>
      fields.some(([text, ws]) => (t.length <= 2 ? ws.some((w) => w.startsWith(t)) : text.includes(t)));
    if (!tokens.every(hasToken)) continue;
    let score = 0;
    if (name.startsWith(q)) score += 12;
    else if (name.includes(q)) score += 8;
    if (category === q) score += 10;
    else if (category.startsWith(q)) score += 6;
    else if (category.includes(q)) score += 4;
    for (const t of tokens) {
      if (name.startsWith(t)) score += 4;
      else if (name.split(' ').some((w) => w.startsWith(t))) score += 3;
      else if (name.includes(t)) score += 2;
      if (category.includes(t)) score += 1;
      if (id.includes(t)) score += 1;
    }
    scored.push({ agent, score });
  }
  scored.sort((a, b) => b.score - a.score || a.agent.name.localeCompare(b.agent.name));
  return scored.map((s) => s.agent);
}

function teamsOpen() {
  return !els.rosterChips.hidden;
}

function openTeams(focusActive = false) {
  els.rosterChips.hidden = false;
  els.rosterTeamsBtn.setAttribute('aria-expanded', 'true');
  if (focusActive) {
    const active = els.rosterChips.querySelector('.roster-chip[aria-pressed="true"]');
    (active || els.rosterChips.firstElementChild)?.focus();
  }
}

function closeTeams(focusTrigger = false) {
  if (!teamsOpen()) return;
  els.rosterChips.hidden = true;
  els.rosterTeamsBtn.setAttribute('aria-expanded', 'false');
  if (focusTrigger) els.rosterTeamsBtn.focus();
}

function renderChips() {
  const counts = new Map();
  for (const agent of state.agents) {
    const key = agent.category || 'Other';
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  els.rosterChips.innerHTML = '';
  const all = document.createElement('button');
  all.type = 'button';
  all.className = 'roster-chip';
  all.dataset.category = '';
  all.innerHTML = `All teams <span>${state.agents.length}</span>`;
  all.addEventListener('click', () => {
    clearRosterSearch();
    closeTeams(true);
  });
  els.rosterChips.append(all);
  for (const [category, count] of counts) {
    const label = categoryLabel(category);
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'roster-chip';
    chip.dataset.category = category;
    chip.innerHTML = `${esc(label)} <span>${count}</span>`;
    chip.addEventListener('click', () => {
      state.rosterCategory = state.rosterCategory === category ? '' : category;
      state.rosterIndex = -1;
      renderRoster();
      closeTeams(true);
    });
    els.rosterChips.append(chip);
  }
}

function roleCount(n) {
  return `${n} ${n === 1 ? 'role' : 'roles'}`;
}

function renderRoster() {
  const raw = state.rosterSearch.trim();
  const q = clean(raw);
  const category = state.rosterCategory;
  const filtering = Boolean(q || category);
  const matches = rosterMatchesFor(q);
  state.rosterMatches = matches;
  if (state.rosterIndex >= matches.length) state.rosterIndex = -1;
  els.rosterClear.hidden = !filtering;
  els.rosterKbd.hidden = filtering;
  els.rosterCount.textContent = filtering ? `${matches.length}/${state.agents.length}` : String(state.agents.length);
  const where = category ? ` in ${categoryLabel(category)}` : '';
  const forText = q ? ` for "${raw}"` : '';
  els.rosterSummary.hidden = !filtering || matches.length === 0;
  els.rosterSummary.textContent = `${roleCount(matches.length)}${where}${forText}. Press Enter to pick the first.`;
  for (const chip of els.rosterChips.children) {
    chip.setAttribute('aria-pressed', String((chip.dataset.category || '') === category));
  }
  els.rosterTeamsLabel.textContent = category ? categoryLabel(category) : 'All teams';
  els.rosterTeamsBtn.classList.toggle('is-filtered', Boolean(category));
  els.agentList.innerHTML = '';
  if (matches.length === 0) {
    const li = document.createElement('li');
    li.className = 'roster-empty';
    const elsewhere = category ? rosterMatchesFor(q, true) : [];
    li.innerHTML = `<p>No role${esc(where)}${esc(forText)}.${elsewhere.length ? ` ${roleCount(elsewhere.length)} match in other teams.` : ''}</p>`;
    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'ghost-btn';
    if (elsewhere.length) {
      action.textContent = 'Search all teams';
      action.addEventListener('click', () => {
        state.rosterCategory = '';
        state.rosterIndex = -1;
        renderRoster();
      });
    } else {
      action.textContent = 'Clear search';
      action.addEventListener('click', clearRosterSearch);
    }
    li.append(action);
    els.agentList.append(li);
    return;
  }
  const groups = new Map();
  for (const agent of matches) {
    const key = agent.category || 'Other';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(agent);
  }
  for (const [category, list] of groups) {
    const group = document.createElement('li');
    group.className = 'roster-group';
    const title = document.createElement('h3');
    title.className = 'roster-group-title';
    title.innerHTML = `${esc(category)} <span>${list.length}</span>`;
    const ul = document.createElement('ul');
    ul.className = 'agent-group-list';
    for (const agent of list) ul.append(agentButton(agent));
    group.append(title, ul);
    els.agentList.append(group);
  }
  const cursor = els.agentList.querySelector('.agent.is-cursor');
  if (cursor) cursor.scrollIntoView({ block: 'nearest' });
}

function clearRosterSearch() {
  state.rosterSearch = '';
  state.rosterCategory = '';
  state.rosterIndex = -1;
  els.rosterSearch.value = '';
  renderRoster();
  els.agentList.querySelector('.agent[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
  els.rosterSearch.focus();
}

function moveRosterCursor(delta) {
  const matches = state.rosterMatches;
  if (!matches.length) return;
  if (state.rosterIndex < 0) state.rosterIndex = delta > 0 ? 0 : matches.length - 1;
  else state.rosterIndex = (state.rosterIndex + delta + matches.length) % matches.length;
  renderRoster();
}

/* ---------- Chat ---------- */

function renderAgentHeader() {
  const agent = activeAgent();
  if (!agent) {
    els.chatAgent.innerHTML = '<p class="chat-hint">Pick an agent from the roster to start.</p>';
    els.clearThread.hidden = true;
    return;
  }
  els.chatAgent.innerHTML = `${monogram(agent)}
    <div>
      <h2>${esc(agent.name)}</h2>
      <p>${esc(agent.description)}</p>
    </div>`;
  els.clearThread.hidden = state.messages.length === 0;
}

function renderThread() {
  const agent = activeAgent();
  els.thread.innerHTML = '';
  if (!agent) return;

  if (state.messages.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.innerHTML = `<h3>Give ${esc(agent.name)} a task</h3>
      <p>${esc(agent.vibe || 'This role answers from its own playbook.')} ${state.status && state.status.available ? `Replies come from ${esc(state.status.model)} on this PC.` : 'Replies are offline: no local model answered.'} Memory recalls come from the file in <code>data/memory.json</code>.</p>
      <div class="starters"></div>`;
    const starters = empty.querySelector('.starters');
    const examples = starterTasks(agent);
    for (const ex of examples) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'starter';
      b.textContent = ex;
      b.addEventListener('click', () => {
        els.taskInput.value = ex;
        els.taskInput.focus();
      });
      starters.append(b);
    }
    els.thread.append(empty);
    return;
  }

  for (const msg of state.messages) {
    const wrap = document.createElement('article');
    if (msg.role === 'user') {
      wrap.className = 'msg msg-user';
      wrap.textContent = msg.text;
    } else {
      wrap.className = 'msg msg-agent';
      const tag = document.createElement('div');
      tag.className = 'agent-tag';
      tag.innerHTML = `${monogram(agent)} ${esc(agent.name)}`;
      const body = document.createElement('div');
      body.className = 'msg-body';
      renderMarkdownInto(body, msg.text);
      const time = document.createElement('time');
      time.className = 'msg-time';
      time.dateTime = msg.at;
      time.textContent = timeLabel(msg.at) + (msg.model ? ` · ${msg.model}` : '');
      wrap.append(tag, body);
      const recalled = (msg.recalled || [])
        .map((id) => state.memory.find((m) => m.id === id))
        .filter(Boolean);
      if (recalled.length) {
        const box = document.createElement('div');
        box.className = 'recalled';
        box.innerHTML = `<strong>Recalled from memory</strong><ul>${recalled.map((m) => `<li>${esc(m.text)}</li>`).join('')}</ul>`;
        wrap.append(box);
      }
      wrap.append(time);
    }
    els.thread.append(wrap);
  }
  els.thread.scrollTop = els.thread.scrollHeight;
}

function starterTasks(agent) {
  const base = {
    'agents-orchestrator': [
      'Plan the pipeline for a small todo web app.',
      'Design the dev and QA loop for a login page.',
    ],
    'project-manager-senior': [
      'Turn "a recipe box app" into a short task list.',
      'Break a contact form feature into tasks.',
    ],
    'engineering-senior-developer': [
      'Outline the build of a settings page with dark mode.',
      'Plan a small API for book notes.',
    ],
    'engineering-code-reviewer': [
      'Review a login function that builds SQL with string concat.',
      'What should I check before I merge a payment change?',
    ],
    'design-ui-designer': [
      'Set the layout and type scale for a memory panel.',
      'Pick colors and spacing for an empty state.',
    ],
  };
  return base[agent.id] || [
    'Help me start a task with this role.',
    'What does this role check first?',
  ];
}

function setComposerEnabled(enabled) {
  els.taskInput.disabled = !enabled;
  els.sendBtn.disabled = !enabled;
  if (enabled) els.taskInput.focus();
}

async function selectAgent(id) {
  state.activeId = id;
  state.recalledIds = new Set();
  renderRoster();
  els.agentList.querySelector('.agent[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
  renderAgentHeader();
  try {
    const { messages } = await api(`/api/chat/${encodeURIComponent(id)}`);
    state.messages = messages;
  } catch (err) {
    state.messages = [];
    showComposerError(err.message);
  }
  renderThread();
  renderAgentHeader();
  setComposerEnabled(true);
}

function showComposerError(message) {
  els.composerError.textContent = message;
  els.composerError.hidden = !message;
}

async function sendTask() {
  const agent = activeAgent();
  const text = els.taskInput.value.trim();
  showComposerError('');
  if (!agent) return showComposerError('Pick an agent first.');
  if (!text) return showComposerError('Write a task first.');

  els.sendBtn.disabled = true;
  const pending = state.status && state.status.available ? showPending(agent) : null;
  try {
    const data = await api('/api/chat', {
      method: 'POST',
      body: JSON.stringify({ agentId: agent.id, text, remember: els.remember.checked }),
    });
    state.messages.push(data.user, data.reply);
    els.taskInput.value = '';
    state.recalledIds = new Set(data.recalled.map((m) => m.id));
    if (els.remember.checked) {
      await loadMemory();
    }
    renderThread();
    renderRoster();
    renderMemory();
    renderAgentHeader();
  } catch (err) {
    showComposerError(err.message);
  } finally {
    if (pending) pending.remove();
    els.sendBtn.disabled = false;
    els.taskInput.focus();
  }
}

function showPending(agent) {
  const wrap = document.createElement('article');
  wrap.className = 'msg msg-agent msg-pending';
  wrap.textContent = `${agent.name} is thinking with ${state.status.model}…`;
  els.thread.append(wrap);
  els.thread.scrollTop = els.thread.scrollHeight;
  return wrap;
}

/* ---------- Memory ---------- */

function renderMemory() {
  const q = state.search.trim().toLowerCase();
  const items = state.memory.filter((m) => !q || m.text.toLowerCase().includes(q));
  els.memoryCount.textContent = String(state.memory.length);
  els.memoryList.innerHTML = '';

  if (items.length === 0) {
    const li = document.createElement('li');
    li.className = 'empty-note';
    li.textContent = q ? 'No note matches this search.' : 'No notes yet. Add a fact above, or send a task with "Save my task to memory" on.';
    els.memoryList.append(li);
    return;
  }

  for (const m of state.memory) {
    if (q && !m.text.toLowerCase().includes(q)) continue;
    const li = document.createElement('li');
    li.className = 'memory-item' + (state.recalledIds.has(m.id) ? ' is-recalled' : '');
    const text = document.createElement('div');
    text.className = 'memory-text';
    text.textContent = m.text;
    const meta = document.createElement('span');
    meta.className = 'memory-meta';
    const who = m.agentId ? (state.agents.find((a) => a.id === m.agentId)?.name || m.agentId) : 'note';
    const when = new Date(m.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    meta.textContent = `${m.source === 'chat' ? 'task' : 'note'} · ${who} · ${when}`;
    text.append(meta);

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'icon-btn';
    del.setAttribute('aria-label', `Delete note: ${m.text.slice(0, 40)}`);
    del.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg>';
    del.addEventListener('click', async () => {
      del.disabled = true;
      try {
        await api(`/api/memory/${encodeURIComponent(m.id)}`, { method: 'DELETE' });
        state.recalledIds.delete(m.id);
        await loadMemory();
        renderMemory();
        renderThread();
      } catch (err) {
        del.disabled = false;
        window.alert(err.message);
      }
    });

    li.append(text, del);
    els.memoryList.append(li);
  }
}

async function loadMemory() {
  const { items } = await api('/api/memory');
  state.memory = items;
}

/* ---------- Wiring ---------- */

els.composer.addEventListener('submit', (e) => {
  e.preventDefault();
  sendTask();
});

els.taskInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    sendTask();
  }
});

els.clearThread.addEventListener('click', async () => {
  const agent = activeAgent();
  if (!agent || state.messages.length === 0) return;
  els.clearThread.disabled = true;
  try {
    await api(`/api/chat/${encodeURIComponent(agent.id)}`, { method: 'DELETE' });
    state.messages = [];
    state.recalledIds = new Set();
    renderThread();
    renderAgentHeader();
  } catch (err) {
    window.alert(err.message);
  } finally {
    els.clearThread.disabled = false;
  }
});

els.noteForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = els.noteInput.value.trim();
  if (!text) return;
  try {
    await api('/api/memory', { method: 'POST', body: JSON.stringify({ text, agentId: state.activeId }) });
    els.noteInput.value = '';
    await loadMemory();
    renderMemory();
  } catch (err) {
    window.alert(err.message);
  }
});

els.memorySearch.addEventListener('input', () => {
  state.search = els.memorySearch.value;
  renderMemory();
});

els.rosterTeamsBtn.addEventListener('click', () => {
  if (teamsOpen()) closeTeams();
  else openTeams();
});

els.rosterTeamsBtn.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    openTeams(true);
  }
});

document.addEventListener('click', (e) => {
  if (!teamsOpen()) return;
  if (e.target.closest('.roster-teams')) return;
  closeTeams();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && teamsOpen()) closeTeams(true);
});

els.rosterSearch.addEventListener('input', () => {
  state.rosterSearch = els.rosterSearch.value;
  state.rosterIndex = -1;
  renderRoster();
});

els.rosterSearch.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    moveRosterCursor(1);
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    moveRosterCursor(-1);
  } else if (e.key === 'Enter') {
    const picked = state.rosterMatches[state.rosterIndex] || state.rosterMatches[0];
    if (picked) {
      e.preventDefault();
      selectAgent(picked.id);
      els.rosterSearch.blur();
    }
  } else if (e.key === 'Escape') {
    if (els.rosterSearch.value) {
      e.preventDefault();
      clearRosterSearch();
    }
  }
});

els.rosterClear.addEventListener('click', clearRosterSearch);

document.addEventListener('keydown', (e) => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
  const tag = (e.target && e.target.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target && e.target.isContentEditable)) return;
  e.preventDefault();
  els.rosterSearch.focus();
});

async function boot() {
  applyTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  try {
    const [{ agents }, memory, status] = await Promise.all([
      api('/api/agents'),
      api('/api/memory'),
      api('/api/status'),
    ]);
    state.agents = agents;
    state.memory = memory.items;
    state.status = status;
    renderStatus();
    renderChips();
    renderRoster();
    renderMemory();
    if (agents.length) await selectAgent(agents[0].id);
  } catch (err) {
    showComposerError(`Could not load the desk: ${err.message}`);
  }
}

boot();
