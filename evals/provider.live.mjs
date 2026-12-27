// promptfoo provider for live replies through local Ollama (no cloud key).
import { getAgent } from '../lib/agents.js';
import { composeLiveReply } from '../lib/live.js';

export default class LiveDeskProvider {
  id = () => 'agency-bench-live';

  async callApi(prompt, context) {
    const { agentId, recalledText } = context.vars;
    const agent = await getAgent(agentId);
    if (!agent) return { error: `Unknown agent: ${agentId}` };

    // promptfoo vars are strings: notes are joined with " || ".
    const notes = typeof recalledText === 'string'
      ? recalledText.split(/\s*\|\|\s*/).filter(Boolean)
      : [];
    const recalled = notes.map((text, i) => ({ id: `test-${i}`, text }));

    try {
      return { output: await composeLiveReply(agent, prompt, recalled) };
    } catch (err) {
      return { error: err.message };
    }
  }
}
