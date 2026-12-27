import { tokens } from './store.js';

function scoreItem(playbook, task) {
  return [...playbook]
    .map((item, index) => {
      const set = new Set(tokens(task));
      const words = tokens(`${item.heading} ${item.text}`);
      const hits = words.filter((w) => set.has(w)).length;
      return { ...item, hits, index };
    })
    .sort((a, b) => b.hits - a.hits || a.index - b.index);
}

function oneLine(text) {
  return text.replace(/\s+/g, ' ').trim();
}

export function composeReply(agent, task, recalled = []) {
  const ranked = scoreItem(agent.playbook, task);
  const matched = ranked.filter((i) => i.hits > 0).slice(0, 4);
  const picks = matched.length
    ? matched
    : ranked.filter((i) => i.heading).slice(0, 3);

  const steps = picks.map((p) => (p.heading ? `- **${p.heading}**: ${oneLine(p.text)}` : `- ${oneLine(p.text)}`));
  const taskLine = oneLine(task).slice(0, 180);

  const parts = [
    `**${agent.name}** picked up this task: "${taskLine}"`,
    '',
    steps.length ? 'What my playbook says to do here:' : 'My playbook has no matching step yet.',
    ...steps,
    '',
    recalled.length
      ? `I recalled ${recalled.length} note${recalled.length > 1 ? 's' : ''} from local memory for this task.`
      : 'No note in local memory matches this task.',
    '',
    '_Offline reply: built from this role prompt, not a live model. Connect a model in step 2 to get real answers._',
  ];
  return parts.join('\n');
}
