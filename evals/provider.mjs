// promptfoo provider for the offline reply composer. No model, no key.
import { getAgent } from '../lib/agents.js';
import { composeReply } from '../lib/offline.js';

export default class OfflineDeskProvider {
  id = () => 'agency-bench-offline';

  async callApi(prompt, context) {
    const { agentId, recalledText } = context.vars;
    const agent = await getAgent(agentId);
    if (!agent) return { error: `Unknown agent: ${agentId}` };

    // promptfoo vars are strings: notes are joined with " || ".
    const notes = typeof recalledText === 'string'
      ? recalledText.split(/\s*\|\|\s*/).filter(Boolean)
      : [];
    const recalled = notes.map((text, i) => ({ id: `test-${i}`, text }));

    return { output: composeReply(agent, prompt, recalled) };
  }
}
