import { defineConfig, loadEnv } from 'vite';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ command, mode }) => {
  const plugins = [react(), tailwindcss()];
  if (command === 'build') return { plugins };
  const backend = fileURLToPath(new URL('../backend/', import.meta.url));
  const settings = loadEnv(mode, backend, ['PORT', 'CORS_ORIGIN']);
  const apiPort = process.env.PORT || settings.PORT || 3001;
  const originSetting = process.env.CORS_ORIGIN || settings.CORS_ORIGIN;
  const origin = originSetting ? new URL(originSetting) : null;
  if (origin && (origin.origin !== originSetting || origin.protocol !== 'http:' ||
    !['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname))) {
    throw new Error('CORS_ORIGIN must be an exact local HTTP origin');
  }
  const port = origin ? Number(origin.port || 80) : 5173;
  return {
    plugins,
    server: {
      host: origin ? origin.hostname.replace(/^\[|\]$/g, '') : '127.0.0.1',
      port,
      strictPort: true,
      fs: { allow: ['.'] },
      proxy: { '/api': 'http://127.0.0.1:' + apiPort }
    },
    // Browser writes must come from the same configured origin in a built preview.
    preview: { port, strictPort: true }
  };
});
