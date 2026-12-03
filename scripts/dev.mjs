import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const backend = fileURLToPath(new URL('../backend/', import.meta.url));
const frontend = fileURLToPath(new URL('../frontend/', import.meta.url));
const requireFrontend = createRequire(new URL('../frontend/package.json', import.meta.url));
const vite = join(dirname(requireFrontend.resolve('vite/package.json')), 'bin', 'vite.js');
const children = new Set();
let shuttingDown = false;

function stop(exitCode) {
  if (shuttingDown) return;
  shuttingDown = true;
  process.exitCode = exitCode;
  for (const child of children) child.kill('SIGTERM');
}

function launch(args, cwd, stdio = 'inherit') {
  const child = spawn(process.execPath, args, { cwd, stdio, windowsHide: true });
  children.add(child);
  child.once('error', (error) => {
    console.error(error.message);
    stop(1);
  });
  child.once('exit', (code) => {
    children.delete(child);
    stop(code ?? 1);
  });
  return child;
}

process.once('SIGINT', () => stop(0));
process.once('SIGTERM', () => stop(0));
const api = launch(['--experimental-sqlite', 'src/server.js'], backend, ['inherit', 'inherit', 'inherit', 'ipc']);
api.once('message', (message) => {
  if (message === 'listening' && !shuttingDown) launch([vite], frontend);
});
