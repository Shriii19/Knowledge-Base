import { createRequire } from 'node:module';

function hasDevServer() {
  const requireFrontend = createRequire(new URL('../frontend/package.json', import.meta.url));
  try {
    requireFrontend.resolve('vite/package.json');
    return true;
  } catch (error) {
    if (error.code === 'MODULE_NOT_FOUND') return false;
    throw error;
  }
}

if (process.argv.includes('--production') || process.env.NODE_ENV === 'production' || !hasDevServer()) {
  process.env.NODE_ENV = 'production';
  const { startServer } = await import('../backend/src/server.js');
  await startServer({ serveFrontend: true });
} else {
  await import('./dev.mjs');
}
