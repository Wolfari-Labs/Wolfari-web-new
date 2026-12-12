import { useState } from 'react';
import { RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Tooltip } from 'radix-ui';
import { isApiError } from '@/lib/api/client';
import { config } from '@/lib/config';
import { ConfettiHost } from '@/components/brand/confetti-host';
import { SystemDialogs } from '@/components/layout/system-dialogs';
import { Toaster } from '@/components/ui/toaster';
import { SessionProvider } from '@/features/auth/session';
import { createRepositories, RepositoriesProvider, type Repositories } from './repositories';
import { createAppRouter } from './router';

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        // Retry only failures that can succeed later; never 4xx answers.
        retry: (count, error) =>
          count < 2 && (!isApiError(error) || error.status === 0 || error.status >= 500),
      },
    },
  });
}

export function App({ repositories }: { repositories?: Repositories }) {
  const [queryClient] = useState(createQueryClient);
  const [sources] = useState(() => repositories ?? createRepositories(config.dataMode));
  const [router] = useState(createAppRouter);
  return (
    <QueryClientProvider client={queryClient}>
      <RepositoriesProvider repositories={sources}>
        <SessionProvider>
          <Tooltip.Provider delayDuration={300}>
            <RouterProvider router={router} />
            <Toaster />
            <ConfettiHost />
            <SystemDialogs />
          </Tooltip.Provider>
        </SessionProvider>
      </RepositoriesProvider>
    </QueryClientProvider>
  );
}
