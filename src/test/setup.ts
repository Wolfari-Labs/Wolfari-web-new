import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup, configure } from '@testing-library/react';
import i18n from '@/i18n';

// findBy* waits for lazy pages and mock round trips, which can be slow under a full parallel run.
configure({ asyncUtilTimeout: 4000 });

afterEach(async () => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  // The i18n instance is shared across tests; a language switch must not leak.
  await i18n.changeLanguage('vi');
});

// jsdom has no pointer capture; Radix toasts (swipe to dismiss) call it when a toast is clicked.
if (!Element.prototype.hasPointerCapture) {
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.setPointerCapture = () => undefined;
  Element.prototype.releasePointerCapture = () => undefined;
}
