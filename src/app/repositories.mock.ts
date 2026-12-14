import type { Repositories } from './repositories';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockTripsRepository } from '@/features/trips/trips-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockPriceWatchRepository } from '@/features/price-watch/price-watch-repository.mock';
import { createMockTasksRepository } from '@/features/tasks/tasks-repository.mock';
import { createMockAdminRepository } from '@/features/admin/admin-repository.mock';
import { createMockDresscodeRepository } from '@/features/dresscode/dresscode-repository.mock';
import { createLocalShareRepository } from '@/features/share/share-repository';

/** Only the offline app loads the sample trips and the rest of the demo catalogue. */
export function createMockRepositories(storage?: Storage): Repositories {
  const trips = createMockTripsRepository();
  const plan = createMockPlanRepository();
  return {
    auth: createMockAuthRepository({ signedIn: false, remember: storage }),
    trips,
    plan,
    dresscode: createMockDresscodeRepository(trips, plan),
    fund: createMockFundRepository(),
    crew: createMockCrewRepository(trips),
    account: createMockAccountRepository(),
    weather: createMockWeatherRepository(),
    priceWatch: createMockPriceWatchRepository(),
    tasks: createMockTasksRepository(),
    share: createLocalShareRepository({ trips, plan, storage }),
    admin: createMockAdminRepository(),
  };
}
