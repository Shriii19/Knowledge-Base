import 'dotenv/config';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
import { createApp } from './app.js';
import { createFirebase } from './config/firebase.js';

const port = Number(process.env.PORT || 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer between 1 and 65535');
const corsOrigin = process.env.CORS_ORIGIN || (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173');
if (!corsOrigin) throw new Error('CORS_ORIGIN is required in production');
let origin;
try {
  origin = new URL(corsOrigin);
} catch {
  throw new Error('CORS_ORIGIN must be an exact HTTP(S) origin (HTTPS in production)');
}
if (origin.origin !== corsOrigin || !['http:', 'https:'].includes(origin.protocol) ||
  (process.env.NODE_ENV === 'production' && origin.protocol !== 'https:')) {
  throw new Error('CORS_ORIGIN must be an exact HTTP(S) origin (HTTPS in production)');
}
const { identity, store, knowledge } = createFirebase();
await knowledge.initialize();
const app = createApp({ identity, store, knowledge, corsOrigin: process.env.CORS_ORIGIN, trustProxy: process.env.TRUST_PROXY === '1' });
const server = app.listen(port, () => console.log(`API listening on port ${port}`));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => console.log(`Received ${signal}; server stopped.`)));
}
