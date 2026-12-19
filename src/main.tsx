import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import '@fontsource/be-vietnam-pro/800.css';
import '@fontsource/be-vietnam-pro/900.css';
import '@fontsource/fraunces/600.css';
import '@fontsource/fraunces/400-italic.css';
import '@fontsource/fraunces/600-italic.css';
import './styles/index.css';
import i18n from './i18n';
import { App } from './app/app';
import { createRepositories } from './app/repositories';
import { config } from './lib/config';
import { recoverStaleChunk } from './lib/stale-chunk';
import { captureGoogleReturn } from './features/auth/google-return';

captureGoogleReturn();
window.addEventListener('vite:preloadError', recoverStaleChunk);

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

/** Fades out the splash from index.html once the app has painted, after a short minimum. */
function hideSplash() {
  const splash = document.getElementById('splash');
  if (!splash) return;
  const wait = Math.max(0, 900 - performance.now());
  window.setTimeout(() => {
    splash.classList.add('splash-out');
    splash.addEventListener('transitionend', () => splash.remove(), { once: true });
    window.setTimeout(() => splash.remove(), 400);
  }, wait);
}
void createRepositories(config.dataMode)
  .then((repositories) => {
    createRoot(root).render(
      <StrictMode>
        <App repositories={repositories} />
      </StrictMode>,
    );
    requestAnimationFrame(() => requestAnimationFrame(hideSplash));
  })
  .catch(() => {
    hideSplash();
    createRoot(root).render(
      <main role="alert" className="p-6">
        <p>{i18n.t('errors.generic')}</p>
        <button
          type="button"
          className="mt-4 min-h-11 underline"
          onClick={() => window.location.reload()}
        >
          {i18n.t('common.retry')}
        </button>
      </main>,
    );
  });
