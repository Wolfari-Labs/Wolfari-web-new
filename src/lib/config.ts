export type DataMode = 'api' | 'mock';

/** Features with no backend yet: they only ever run on local mock data. */
export type MockOnlyFeature = 'tasks' | 'aiPlanner' | 'discover' | 'share';

interface Env {
  readonly VITE_GOOGLE_OAUTH_CLIENT_ID?: string;
  readonly VITE_DATA_MODE?: string;
  readonly VITE_TRAVEL_DSS_OPTIMIZE?: string;
  readonly VITE_TRAVEL_DSS_VALIDATE?: string;
  readonly VITE_FEATURE_TASKS?: string;
  readonly VITE_FEATURE_AI_PLANNER?: string;
  readonly VITE_FEATURE_DISCOVER?: string;
  readonly VITE_FEATURE_SHARE?: string;
  readonly VITE_FEATURE_ADMIN?: string;
}

const FLAG_KEYS: Record<MockOnlyFeature, keyof Env> = {
  tasks: 'VITE_FEATURE_TASKS',
  aiPlanner: 'VITE_FEATURE_AI_PLANNER',
  discover: 'VITE_FEATURE_DISCOVER',
  share: 'VITE_FEATURE_SHARE',
};

function flag(value: string | undefined, fallback: boolean) {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return fallback;
}

export interface AppConfig {
  googleOAuthClientId?: string;
  dataMode: DataMode;
  /** `admin` has a real API: off unless VITE_FEATURE_ADMIN=true (the Gateway has its own switch). */
  features: Record<MockOnlyFeature, boolean> & { admin: boolean };
  travelDss: { optimize: boolean; validate: boolean };
}

/** Reads build-time env. Mock-only features default to on in mock mode and off against the API. */
export function readConfig(env: Env): AppConfig {
  const dataMode: DataMode = env.VITE_DATA_MODE === 'mock' ? 'mock' : 'api';
  const features = Object.fromEntries(
    (Object.keys(FLAG_KEYS) as MockOnlyFeature[]).map((name) => [
      name,
      dataMode === 'mock' && flag(env[FLAG_KEYS[name]], true),
    ]),
  ) as Record<MockOnlyFeature, boolean>;
  const admin = flag(env.VITE_FEATURE_ADMIN, dataMode === 'mock');
  const clientId = env.VITE_GOOGLE_OAUTH_CLIENT_ID?.trim();
  return {
    dataMode,
    features: { ...features, admin },
    travelDss: {
      optimize: dataMode === 'api' && flag(env.VITE_TRAVEL_DSS_OPTIMIZE, false),
      validate: dataMode === 'api' && flag(env.VITE_TRAVEL_DSS_VALIDATE, false),
    },
    ...(dataMode === 'api' && clientId ? { googleOAuthClientId: clientId } : {}),
  };
}

// Reference only individual, public keys. Never include the whole environment object.
export const config: AppConfig = readConfig({
  VITE_GOOGLE_OAUTH_CLIENT_ID: import.meta.env.VITE_GOOGLE_OAUTH_CLIENT_ID,
  VITE_TRAVEL_DSS_OPTIMIZE: import.meta.env.VITE_TRAVEL_DSS_OPTIMIZE,
  VITE_TRAVEL_DSS_VALIDATE: import.meta.env.VITE_TRAVEL_DSS_VALIDATE,
  VITE_FEATURE_ADMIN: import.meta.env.VITE_FEATURE_ADMIN,
  ...(__WOLFARI_DEMO__
    ? {
        VITE_DATA_MODE: import.meta.env.MODE === 'mock' ? 'mock' : 'api',
        VITE_FEATURE_TASKS: import.meta.env.VITE_FEATURE_TASKS,
        VITE_FEATURE_AI_PLANNER: import.meta.env.VITE_FEATURE_AI_PLANNER,
        VITE_FEATURE_DISCOVER: import.meta.env.VITE_FEATURE_DISCOVER,
        VITE_FEATURE_SHARE: import.meta.env.VITE_FEATURE_SHARE,
      }
    : {}),
});
export const requireVerifiedEmail =
  config.dataMode === 'api' && import.meta.env.VITE_REQUIRE_VERIFIED_EMAIL === 'true';
