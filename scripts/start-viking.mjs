// Starts the local OpenViking server with the project config.
// Use: npm run viking (add --doctor to run the config check)
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const BIN = path.join(ROOT, '.venv-ov', 'Scripts', process.platform === 'win32' ? 'openviking-server.exe' : 'openviking-server');
const CONF = path.join(ROOT, '.openviking', 'ov.conf');
const args = process.argv.includes('--doctor') ? ['doctor', '--config', CONF] : ['--config', CONF];

const child = spawn(BIN, args, {
  stdio: 'inherit',
  cwd: ROOT,
  env: { ...process.env, OPENVIKING_CONFIG_FILE: CONF },
});
child.on('exit', (code) => process.exit(code ?? 1));
