import assert from 'node:assert/strict';
import test from 'node:test';
import { isAbsolute, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveConfig } from 'vite';

test('the development file server keeps private backend files outside its allowed roots', async () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const backend = fileURLToPath(new URL('../../backend/', import.meta.url));
  const config = await resolveConfig({ root }, 'serve');
  assert.equal(config.server.fs.strict, true);
  for (const directory of config.server.fs.allow) {
    const pathFromRoot = relative(directory, backend);
    assert.ok(pathFromRoot.startsWith('..') || isAbsolute(pathFromRoot));
  }
});

test('the built preview serves the configured frontend origin and proxies to the API', async () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const saved = { PORT: process.env.PORT, CORS_ORIGIN: process.env.CORS_ORIGIN };
  try {
    process.env.PORT = '3102';
    process.env.CORS_ORIGIN = 'http://127.0.0.1:5182';
    const config = await resolveConfig({ root }, 'serve', 'production', 'production', true);
    assert.equal(config.preview.host, '127.0.0.1');
    assert.equal(config.preview.port, 5182);
    assert.equal(config.preview.strictPort, true);
    assert.equal(config.preview.proxy['/api'], 'http://127.0.0.1:3102');
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('a production build accepts a hosted HTTPS origin without enabling a public development server', async (t) => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const original = process.env.CORS_ORIGIN;
  t.after(() => {
    if (original === undefined) delete process.env.CORS_ORIGIN;
    else process.env.CORS_ORIGIN = original;
  });
  process.env.CORS_ORIGIN = 'https://support.example.test';
  await resolveConfig({ root }, 'build', 'production', 'production');
  await assert.rejects(resolveConfig({ root, logLevel: 'silent' }, 'serve'), /exact local HTTP origin/);
});
