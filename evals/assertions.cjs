// Checks for the offline reply text. Each export returns true/false or a GradingResult.

function steps(output) {
  return String(output)
    .split(/\r?\n/)
    .filter((line) => line.startsWith('- '));
}

function result(pass, reason) {
  return { pass, score: pass ? 1 : 0, reason };
}

// The first line must name the agent and echo the task.
function namesAgent(output, context) {
  const first = String(output).split(/\r?\n/)[0] || '';
  const want = `**${context.vars.agentName}** picked up this task:`;
  return result(first.startsWith(want), first.startsWith(want) ? 'Names the agent and task' : `First line is not "${want} ..."`);
}

// Reply must have 1 to 4 playbook steps, and one step must use a word from the task.
function picksRelevantStep(output, context) {
  const lines = steps(output);
  if (lines.length < 1 || lines.length > 4) {
    return result(false, `Expected 1-4 steps, got ${lines.length}`);
  }
  const words = String(context.vars.task || '').toLowerCase().match(/[a-z]{4,}/g) || [];
  const text = lines.join(' ').toLowerCase();
  const hit = words.find((w) => text.includes(w));
  return hit ? result(true, `A step uses the task word "${hit}"`) : result(false, 'No step uses a word from the task');
}

// A task with no matching word falls back to the first playbook steps.
function fallsBackToPlaybook(output) {
  const text = String(output);
  if (!text.includes('What my playbook says to do here:')) {
    return result(false, 'Missing the playbook lead line');
  }
  const count = steps(output).length;
  return result(count >= 1 && count <= 3, `Expected 1-3 fallback steps, got ${count}`);
}

// No unrendered template text or JS leftovers in the reply.
function noTemplateLeak(output) {
  const text = String(output);
  const bad = ['{{', '}}', 'undefined', '[object Object]', 'NaN'].find((s) => text.includes(s));
  return bad ? result(false, `Output contains "${bad}"`) : result(true, 'No template or JS leftovers');
}

// The echoed task stays on one line and is cut at 180 characters.
function taskLineIsBounded(output) {
  const first = String(output).split(/\r?\n/)[0] || '';
  const m = first.match(/picked up this task: "(.*)"$/);
  if (!m) return result(false, 'Missing the task quote');
  if (m[1].length > 180) return result(false, `Task quote is ${m[1].length} chars (max 180)`);
  return result(true, `Task quote is ${m[1].length} chars`);
}

// A live reply is a real answer: long enough, has sections or bullets, and is marked as live.
function liveReplyIsUsable(output) {
  const text = String(output || '').trim();
  if (text.length < 80) return result(false, `Reply is too short (${text.length} chars)`);
  if (text.includes('_Offline reply:')) return result(false, 'Got the offline reply, not a live one');
  if (!text.includes('_Live reply from ')) return result(false, 'Missing the live reply footer');
  const structured = /\n[-*] /.test(text) || /\n#{1,4} /.test(text) || text.split('\n\n').length > 1;
  if (!structured) return result(false, 'Reply has no sections or bullets');
  return result(true, `Live reply is ${text.length} chars with structure`);
}

module.exports = { namesAgent, picksRelevantStep, fallsBackToPlaybook, noTemplateLeak, taskLineIsBounded, liveReplyIsUsable };
