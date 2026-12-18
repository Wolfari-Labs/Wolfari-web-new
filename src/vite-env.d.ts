/// <reference types="vite/client" />

declare const __WOLFARI_DEMO__: boolean;

interface ImportMetaEnv {
  readonly VITE_REQUIRE_VERIFIED_EMAIL?: string;
  readonly VITE_DATA_MODE?: 'api' | 'mock';
  readonly VITE_FEATURE_TASKS?: string;
  readonly VITE_FEATURE_AI_PLANNER?: string;
  readonly VITE_FEATURE_DISCOVER?: string;
  readonly VITE_FEATURE_SHARE?: string;
  readonly VITE_FEATURE_ADMIN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
