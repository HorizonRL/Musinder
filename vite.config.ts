import { cpSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Spotify accepts http://127.0.0.1 as a redirect address but rejects "localhost".
const server = { host: '127.0.0.1', port: 5173, strictPort: true };

export default defineConfig(({ mode }) => ({
  base: './',
  build: { outDir: { extension: 'dist-extension', desktop: 'dist-app' }[mode] ?? 'dist' },
  plugins: [
    react(),
    mode === 'extension' && {
      name: 'extension-files',
      closeBundle: () => cpSync('extension', 'dist-extension', { recursive: true }),
    },
  ],
  server,
  preview: server,
  test: { include: ['tests/**/*.test.ts'] },
}));
