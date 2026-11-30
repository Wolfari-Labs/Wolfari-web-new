import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';
import i18n from '@/i18n';

afterEach(async () => {
  cleanup();
  localStorage.clear();
  // The i18n instance is shared across tests; a language switch must not leak.
  await i18n.changeLanguage('vi');
});
