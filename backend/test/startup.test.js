import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

test('starting the API on an occupied port exits with an actionable failure', async (t) => {
  const occupied = createServer();
  occupied.listen(0, '127.0.0.1');
  await once(occupied, 'listening');
  t.after(() => new Promise((resolve) => occupied.close(resolve)));
  const port = String(occupied.address().port);
  const backend = fileURLToPath(new URL('../', import.meta.url));
  const child = spawn(process.execPath, ['--experimental-sqlite', 'src/server.js'], {
    cwd: backend, windowsHide: true, timeout: 10000,
    env: { ...process.env, PORT: port, LOCAL_DATABASE_PATH: ':memory:', FIREBASE_PROJECT_ID: '', CORS_ORIGIN: '' }
  });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  const [code] = await once(child, 'close');
  assert.equal(code, 1, output);
  assert.match(output, /port .*already in use/i);
  assert.ok(output.includes(port));
  assert.doesNotMatch(output, /Local API listening/);
});
