import { createContext, useContext, type ReactNode } from 'react';
import type { DataMode } from '@/lib/config';
import { createApiAuthRepository, type AuthRepository } from '@/features/auth/auth-repository';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createApiTripsRepository, type TripsRepository } from '@/features/trips/trips-repository';
import { createMockTripsRepository } from '@/features/trips/trips-repository.mock';
import { createApiPlanRepository, type PlanRepository } from '@/features/plan/plan-repository';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createApiFundRepository, type FundRepository } from '@/features/fund/fund-repository';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createApiCrewRepository, type CrewRepository } from '@/features/crew/crew-repository';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import {
  createApiAccountRepository,
  type AccountRepository,
} from '@/features/account/account-repository';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import {
  createApiWeatherRepository,
  type WeatherRepository,
} from '@/features/weather/weather-repository';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import {
  createApiPriceWatchRepository,
  type PriceWatchRepository,
} from '@/features/price-watch/price-watch-repository';
import { createMockPriceWatchRepository } from '@/features/price-watch/price-watch-repository.mock';
import type { TasksRepository } from '@/features/tasks/tasks-repository';
import { createMockTasksRepository } from '@/features/tasks/tasks-repository.mock';
import {
  createLocalShareRepository,
  type ShareRepository,
} from '@/features/share/share-repository';
import type { AdminRepository } from '@/features/admin/admin-repository';
import { createMockAdminRepository } from '@/features/admin/admin-repository.mock';
import { config } from '@/lib/config';
import type { DresscodeRepository } from '@/features/dresscode/dresscode-types';
import { createApiDresscodeRepository } from '@/features/dresscode/dresscode-repository';
import { createMockDresscodeRepository } from '@/features/dresscode/dresscode-repository.mock';

/** Every data source the UI uses. Each has a real (Gateway) and a mock implementation. */
export interface Repositories {
  auth: AuthRepository;
  trips: TripsRepository;
  plan: PlanRepository;
  fund: FundRepository;
  crew: CrewRepository;
  account: AccountRepository;
  weather: WeatherRepository;
  dresscode?: DresscodeRepository;
  /** Optional so test set-ups that predate it still type-check; both modes always provide it. */
  priceWatch?: PriceWatchRepository;
  /** Mock-only (no backend): seeded in memory in the demo, kept in this browser otherwise. */
  tasks?: TasksRepository;
  /** Public trip links; no backend yet, so snapshots stay in this browser (see the repository). */
  share?: ShareRepository;
  /** Operator console; mock data in both modes until the backend has an admin API. */
  admin?: AdminRepository;
}

export function createRepositories(mode: DataMode): Repositories {
  if (mode === 'mock') {
    // Crew changes go through the same mock trips, so every page sees the same members.
    const trips = createMockTripsRepository();
    const plan = createMockPlanRepository();
    return {
      // Starts signed out so the public site and its log-in dialog show; remembers the session.
      auth: createMockAuthRepository({ signedIn: false, remember: browserStorage() }),
      trips,
      plan,
      dresscode: createMockDresscodeRepository(trips, plan),
      fund: createMockFundRepository(),
      crew: createMockCrewRepository(trips),
      account: createMockAccountRepository(),
      weather: createMockWeatherRepository(),
      priceWatch: createMockPriceWatchRepository(),
      tasks: createMockTasksRepository(),
      share: createLocalShareRepository({ trips, plan, storage: browserStorage() }),
      admin: createMockAdminRepository(),
    };
  }
  const trips = createApiTripsRepository();
  const plan = createApiPlanRepository();
  return {
    auth: createApiAuthRepository(),
    trips,
    plan,
    dresscode: createApiDresscodeRepository(),
    fund: createApiFundRepository(),
    crew: createApiCrewRepository(),
    account: createApiAccountRepository(),
    weather: createApiWeatherRepository(),
    priceWatch: createApiPriceWatchRepository(),
    ...(config.features.tasks
      ? { tasks: createMockTasksRepository({ storage: browserStorage() }) }
      : {}),
    ...(config.features.share
      ? { share: createLocalShareRepository({ trips, plan, storage: browserStorage() }) }
      : {}),
    ...(config.features.admin ? { admin: createMockAdminRepository() } : {}),
  };
}

function browserStorage() {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

const RepositoriesContext = createContext<Repositories | null>(null);

export function RepositoriesProvider({
  repositories,
  children,
}: {
  repositories: Repositories;
  children: ReactNode;
}) {
  return <RepositoriesContext value={repositories}>{children}</RepositoriesContext>;
}

export function useRepositories(): Repositories {
  const value = useContext(RepositoriesContext);
  if (!value) throw new Error('useRepositories must be used inside RepositoriesProvider');
  return value;
}
