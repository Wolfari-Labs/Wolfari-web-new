/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const demo = mode === 'mock' || (mode === 'test' && command !== 'build');
  if (env.VITE_GOOGLE_OAUTH_CLIENT_SECRET || env.VITE_GOOGLE_CLIENT_SECRET)
    throw new Error('Google client secrets belong only in the Identity service.');
  if (
    !demo &&
    env.VITE_GOOGLE_OAUTH_CLIENT_ID &&
    !/^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(env.VITE_GOOGLE_OAUTH_CLIENT_ID)
  )
    throw new Error('Expected a Google Web client ID in VITE_GOOGLE_OAUTH_CLIENT_ID.');
  if (command === 'build' && !demo) {
    if (env.VITE_DATA_MODE && env.VITE_DATA_MODE !== 'api')
      throw new Error('The API build requires VITE_DATA_MODE=api. Use build:mock for sample data.');
    if (
      Object.keys(env).some(
        (key) =>
          key.startsWith('VITE_FEATURE_') && key !== 'VITE_FEATURE_ADMIN' && env[key] !== 'false',
      )
    )
      throw new Error('Demo feature overrides are forbidden in API builds.');
    if (env.VITE_FEATURE_ADMIN && !['true', 'false'].includes(env.VITE_FEATURE_ADMIN))
      throw new Error('VITE_FEATURE_ADMIN must be true or false.');
    if (
      env.VITE_REQUIRE_VERIFIED_EMAIL &&
      !['true', 'false'].includes(env.VITE_REQUIRE_VERIFIED_EMAIL)
    )
      throw new Error('VITE_REQUIRE_VERIFIED_EMAIL must be true or false.');
  }
  // The Gateway has no CORS and binds the web refresh cookie to WEB_ORIGIN, so the app always
  // calls /api/v1 on its own origin and the dev server forwards it.
  const gateway = env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:3000';
  return {
    define: { __WOLFARI_DEMO__: JSON.stringify(demo) },
    build: { outDir: demo ? 'dist-mock' : 'dist' },
    plugins: [
      react(),
      tailwindcss(),
      !demo && {
        name: 'verify-api-release',
        apply: 'build',
        generateBundle(_, output) {
          for (const chunk of Object.values(output)) {
            if (chunk.type !== 'chunk') continue;
            for (const [id, module] of Object.entries(chunk.modules)) {
              const path = id.replaceAll('\\', '/');
              if (
                module.renderedLength > 0 &&
                /(?:\.mock\.tsx?$|\/features\/(?:tasks|discover|share)\/|\/(?:auto-plan-dialog|browser-push-panel)\.tsx$)/.test(
                  path,
                )
              )
                this.error('Demo module in API bundle: ' + path);
            }
          }
        },
      },
    ],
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
