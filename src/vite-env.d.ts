/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_DATA_MODE?: 'api' | 'mock';
  readonly VITE_FEATURE_POLLS?: string;
  readonly VITE_FEATURE_TASKS?: string;
  readonly VITE_FEATURE_AI_PLANNER?: string;
  readonly VITE_FEATURE_DISCOVER?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
