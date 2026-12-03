import dotenv from 'dotenv';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createApp } from './app.js';
import { openWorkspace } from './config/workspace.js';

dotenv.config({ path: ['.env', fileURLToPath(new URL('../.env', import.meta.url))], quiet: true });

export async function startServer({ serveFrontend = false } = {}) {
  const production = process.env.NODE_ENV === 'production';
  const host = (production && process.env.HOST) || '127.0.0.1';
  const port = Number(process.env.PORT || 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer between 1 and 65535');
  const corsOrigin = process.env.CORS_ORIGIN;
  if (corsOrigin) {
    const origin = URL.parse(corsOrigin);
    const localHttp = origin?.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
    if (origin?.origin !== corsOrigin || !(localHttp || (production && origin.protocol === 'https:'))) {
      throw new Error(production ? 'Set CORS_ORIGIN to an exact HTTPS origin or a loopback HTTP origin, with no trailing slash.'
        : 'CORS_ORIGIN must be an exact local HTTP origin');
    }
  }

  let frontendDist;
  if (serveFrontend) {
    frontendDist = fileURLToPath(new URL('../../frontend/dist/', import.meta.url));
    const index = statSync(join(frontendDist, 'index.html'), { throwIfNoEntry: false });
    if (!index?.isFile()) throw new Error('Production frontend is missing. Run npm run build from the repository root before starting the service.');
  }

  const workspace = await openWorkspace({ projectId: process.env.FIREBASE_PROJECT_ID, filename: process.env.LOCAL_DATABASE_PATH });
  const app = createApp({ ...workspace, corsOrigin, frontendDist, localPort: serveFrontend ? port : 5173 });
  const service = serveFrontend ? 'Production workspace' : production ? 'API' : 'Local API';
  const server = app.listen(port, host, async (error) => {
    if (error) {
      process.exitCode = 1;
      const reason = error.code === 'EADDRINUSE' ? `port ${port} is already in use` : error.message;
      console.error(`Could not start ${service}: ${reason}.`);
      await workspace.close?.();
      if (process.connected) process.disconnect();
      return;
    }
    const address = host.includes(':') ? `[${host}]` : host;
    console.log(`${service} listening on http://${address}:${port}`);
    process.send?.('listening');
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => server.close(async () => {
      await workspace.close?.();
      if (process.connected) process.disconnect();
      console.log(`Received ${signal}; server stopped.`);
    }));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await startServer();
