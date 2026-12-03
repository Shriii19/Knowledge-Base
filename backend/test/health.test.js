import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

test('health and database readiness report failures without leaking private details', async (t) => {
  const logs = t.mock.method(console, 'error', () => {});
  const app = createApp({
    operator: { checkConnection: async () => { throw new Error('private connection details'); } },
    corsOrigin: 'http://localhost:5173'
  });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    assert.equal((await fetch(`${base}/api/health`)).status, 200);
    assert.equal((await fetch(`${base}/api/settings`, { headers: { Origin: 'https://untrusted.example' } })).status, 403);
    const response = await fetch(`${base}/api/health/database`);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { status: 'unavailable' });
    assert.deepEqual(logs.mock.calls.map((call) => call.arguments), [['Database readiness check failed:', 'Error']]);
    assert.equal((await fetch(`${base}/api/unknown`)).status, 404);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
