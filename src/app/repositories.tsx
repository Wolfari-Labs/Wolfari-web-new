import { createContext, useContext, type ReactNode } from 'react';
import type { DataMode } from '@/lib/config';
import { createApiAuthRepository, type AuthRepository } from '@/features/auth/auth-repository';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createApiTripsRepository, type TripsRepository } from '@/features/trips/trips-repository';
import { createMockTripsRepository } from '@/features/trips/trips-repository.mock';

/** Every data source the UI uses. Each has a real (Gateway) and a mock implementation. */
export interface Repositories {
  auth: AuthRepository;
  trips: TripsRepository;
}

export function createRepositories(mode: DataMode): Repositories {
  return mode === 'mock'
    ? {
        // Starts signed out so the public site and its log-in dialog show; remembers the session.
        auth: createMockAuthRepository({ signedIn: false, remember: browserStorage() }),
        trips: createMockTripsRepository(),
      }
    : { auth: createApiAuthRepository(), trips: createApiTripsRepository() };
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
