import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, unlink, rmdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';

async function serve(t, options) {
  const server = createServer().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const { port } = server.address();
  server.on('request', createApp({ ...options, ...(options.frontendDist && { localPort: port }) }));
  const origin = 'http://127.0.0.1:' + port;
  return { port, request: (path, init) => fetch(origin + path, init) };
}

test('a prebuilt workspace serves page refreshes, assets and same-origin API writes from the local server', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'support-dist-'));
  const assets = join(dir, 'assets');
  await mkdir(assets);
  const html = '<!doctype html><html><title>Test workspace</title></html>';
  const script = 'export const ready = true;';
  const files = [
    [join(dir, 'index.html'), html], [join(dir, 'robots.txt'), 'User-agent: *\nDisallow: /'],
    [join(assets, 'index-abc12345.js'), script], [join(assets, 'index-def45678.css'), 'body { margin: 0; }']
  ];
  t.after(async () => {
    await Promise.all(files.map(([file]) => unlink(file)));
    await rmdir(assets);
    await rmdir(dir);
  });
  await Promise.all(files.map(([file, data]) => writeFile(file, data)));
  const { request, port } = await serve(t, {
    frontendDist: dir,
    operator: { saveSettings: async (settings) => settings }
  });
  for (const path of ['/', '/index.html', '/articles/KB-0001', '/articles/KB-0001/edit', '/sessions?case=example']) {
    const page = await request(path, { headers: { Accept: 'text/html' } });
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /^text\/html/);
    assert.equal(page.headers.get('cache-control'), 'no-cache');
    assert.match(page.headers.get('content-security-policy'), /script-src 'self'/);
    assert.doesNotMatch(page.headers.get('content-security-policy'), /upgrade-insecure-requests/);
    assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(await page.text(), html);
  }
  const js = await request('/assets/index-abc12345.js');
  assert.equal(js.status, 200);
  assert.match(js.headers.get('content-type'), /javascript/);
  assert.match(js.headers.get('cache-control'), /max-age=31536000, immutable/);
  assert.equal(await js.text(), script);
  const pageHead = await request('/reports', { method: 'HEAD' });
  assert.equal(pageHead.status, 200);
  assert.match(pageHead.headers.get('content-type'), /^text\/html/);
  assert.equal(pageHead.headers.get('content-length'), String(Buffer.byteLength(html)));
  assert.equal(await pageHead.text(), '');
  assert.equal((await request('/assets/missing.js', { method: 'HEAD' })).status, 404);
  const css = await request('/assets/index-def45678.css');
  assert.match(css.headers.get('content-type'), /^text\/css/);
  const robots = await request('/robots.txt');
  assert.match(robots.headers.get('content-type'), /^text\/plain/);
  assert.equal(robots.headers.get('cache-control'), 'no-cache');
  assert.deepEqual(await (await request('/api/health')).json(), { status: 'ok' });
  for (const path of ['/api', '/api/missing', '/assets/missing.js', '/assets/missing', '/missing.css']) {
    const response = await request(path, { headers: { Accept: 'text/html' } });
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: 'Not found' });
  }
  assert.equal((await request('/articles/KB-0001', { method: 'POST' })).status, 404);
  assert.equal((await request('/articles/KB-0001', { headers: { Accept: 'application/json' } })).status, 404);
  for (const host of ['127.0.0.1', 'localhost', '[::1]']) {
    const origin = 'http://' + host + ':' + port;
    const write = await request('/api/settings', {
      method: 'PUT', headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspace_name: 'Fixture' })
    });
    assert.equal(write.status, 200);
    assert.equal(write.headers.get('access-control-allow-origin'), origin);
  }
  assert.equal((await request('/api/health', { headers: { Origin: 'http://localhost:5173' } })).status, 403);
});

test('hosted HTTPS frontend keeps the upgrade directive and accepts only its configured origin', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'support-hosted-'));
  const index = join(directory, 'index.html');
  await writeFile(index, '<html lang="en"></html>');
  t.after(async () => { await unlink(index); await rmdir(directory); });
  const origin = 'https://desk.example.test';
  const { request } = await serve(t, { frontendDist: directory, corsOrigin: origin });
  const page = await request('/reports', { method: 'HEAD', headers: { Origin: origin } });
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-security-policy'), /upgrade-insecure-requests/);
  assert.equal(page.headers.get('access-control-allow-origin'), origin);
  const denied = await request('/api/health', { headers: { Origin: 'http://localhost:5173' } });
  assert.equal(denied.status, 403);
  assert.deepEqual(await denied.json(), { error: 'Request origin is not allowed.' });
});

test('API-only startup keeps the existing JSON fallback', async (t) => {
  const { request } = await serve(t, { operator: {} });
  const response = await request('/articles/KB-0001', { headers: { Accept: 'text/html' } });
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: 'Not found' });
  assert.deepEqual(await (await request('/api/health')).json(), { status: 'ok' });
});
