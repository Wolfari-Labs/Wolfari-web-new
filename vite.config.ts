/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // The Gateway has no CORS and binds the web refresh cookie to WEB_ORIGIN, so the app always
  // calls /api/v1 on its own origin and the dev server forwards it.
  const gateway = env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:3000';
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      proxy: { '/api': { target: gateway, changeOrigin: false } },
    },
    preview: {
      port: 4173,
      proxy: { '/api': { target: gateway, changeOrigin: false } },
    },
    test: {
      environment: 'jsdom',
      globals: false,
      setupFiles: ['./src/test/setup.ts'],
      // Page tests click through lazily loaded routes; leave room when every file runs at once.
      testTimeout: 20_000,
      css: false,
      include: ['src/**/*.test.{ts,tsx}'],
    },
  };
});
