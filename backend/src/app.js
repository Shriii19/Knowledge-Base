import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { realpathSync } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { basename, extname, isAbsolute, join, relative, sep } from 'node:path';
import { knowledgeRoutes } from './routes/knowledge.js';
import { operatorRoutes } from './routes/operator.js';

const notFound = (_req, res) => res.status(404).json({ error: 'Not found' });
const loopbackHosts = ['localhost', '127.0.0.1', '[::1]'];

function serveFrontend(directory) {
  if (!isAbsolute(directory)) throw new Error('frontendDist must be an absolute build directory.');
  const root = realpathSync(directory);
  async function findFile(name) {
    try {
      const file = await realpath(join(root, name));
      const within = relative(root, file);
      if (!within || isAbsolute(within) || within === '..' || within.startsWith('..' + sep)) return null;
      return (await stat(file)).isFile() ? file : null;
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
      throw error;
    }
  }

  const router = express.Router();
  router.get('/{*segments}', async (req, res, next) => {
    const segments = req.params.segments || [];
    if (segments.some((part) => part.startsWith('.') || /[\\/:]/.test(part))) return next();
    const requested = segments.join('/');
    let file = await findFile(requested || 'index.html');
    if (!file && segments[0] !== 'assets' && !extname(requested) && req.accepts('html')) {
      file = await findFile('index.html');
    }
    if (!file) return next();
    const hashedAsset = segments[0] === 'assets' && /-[\w-]{8,}\.[\w]+$/.test(basename(file));
    res.set('Cache-Control', hashedAsset ? 'public, max-age=31536000, immutable' : 'no-cache');
    return res.sendFile(relative(root, file), { root, cacheControl: false });
  });
  return router;
}

export function createApp({ operator, knowledge, corsOrigin, storage, frontendDist, localPort = 5173 }) {
  const app = express();
  const allowedOrigins = corsOrigin ? [corsOrigin] : loopbackHosts.map((host) => new URL(`http://${host}:${localPort}`).origin);
  const loopbackFrontend = frontendDist && allowedOrigins.every((value) => {
    const origin = new URL(value);
    return origin.protocol === 'http:' && loopbackHosts.includes(origin.hostname);
  });
  app.disable('x-powered-by');
  app.use(helmet(loopbackFrontend ? { contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } } } : {}));
  app.use((req, res, next) => {
    const origin = req.get('Origin');
    if (origin && !allowedOrigins.includes(origin)) return res.status(403).json({ error: 'Request origin is not allowed.' });
    return next();
  });
  app.use(cors({ origin: allowedOrigins }));
  app.use((req, res, next) => {
    const hasBody = Number(req.get('Content-Length')) > 0 || Boolean(req.get('Transfer-Encoding'));
    if (hasBody && !req.is('application/json')) {
      return res.status(415).json({ error: 'Send the request body as application/json.' });
    }
    return next();
  });
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.get('/api/health/database', async (_req, res) => {
    try {
      await operator.checkConnection();
      res.json({ status: 'connected', storage });
    } catch (error) {
      console.error('Database readiness check failed:', error.code || error.name);
      res.status(503).json({ status: 'unavailable' });
    }
  });

  app.use('/api', knowledgeRoutes({ knowledge }));
  app.use('/api', operatorRoutes({ operator }));
  if (frontendDist) {
    app.use('/api', notFound);
    app.use(serveFrontend(frontendDist));
  }
  app.use(notFound);
  app.use((error, _req, res, _next) => {
    if (error instanceof URIError && error.status === 400) return res.status(400).json({ error: 'Invalid URL encoding.' });
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request body too large' });
    if (error.status === 415) return res.status(415).json({ error: 'Unsupported request encoding.' });
    console.error('Unexpected request error:', error.code || error.name);
    return res.status(500).json({ error: 'Internal server error' });
  });
  return app;
}
