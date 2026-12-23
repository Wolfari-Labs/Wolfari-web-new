import type { ComponentType } from 'react';
import { Navigate, Outlet, createBrowserRouter, type RouteObject } from 'react-router';
import { config } from '@/lib/config';
import { PublicLayout } from '@/components/layout/public-layout';
import { AppLayout } from '@/components/layout/app-layout';
import { LoadingState } from '@/components/ui/states';
import { RequireAuth } from '@/features/auth/session';
import { RequireAdmin } from '@/features/admin/require-admin';
import { VerificationGate } from '@/features/auth/verification-gate';
import { AuthRedirect, ResetPasswordRedirect } from '@/features/auth/pages/auth-redirect';
import { VerifyEmailRedirect } from '@/features/auth/pages/auth-redirect';
import { NotFoundPage } from './not-found-page';
import { RouteError } from './route-error';

/** Each page is its own chunk; layouts stay in the main bundle. */
const lazyPage = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) => ({
  lazy: async () => ({ Component: (await load())[name] }),
});

export const routes: RouteObject[] = [
  {
    errorElement: <RouteError />,
    hydrateFallbackElement: <LoadingState className="min-h-[50dvh]" />,
    children: [
      {
        path: 'auth/google/callback',
        ...lazyPage(() => import('@/features/auth/pages/google-callback'), 'GoogleCallbackPage'),
      },
      {
        element: <PublicLayout />,
        children: [
          {
            index: true,
            ...lazyPage(() => import('@/features/landing/landing-page'), 'LandingPage'),
          },
          {
            path: 'invitations',
            ...lazyPage(() => import('@/features/crew/pages/invitation-page'), 'InvitationPage'),
          },
          {
            path: 'invitations/local',
            ...lazyPage(() => import('@/features/crew/pages/invitation-page'), 'InvitationPage'),
          },
          { path: 'login', element: <AuthRedirect mode="login" /> },
          { path: 'register', element: <AuthRedirect mode="register" /> },
          { path: 'forgot-password', element: <AuthRedirect mode="forgot" /> },
          // Target of the reset email's link (backend IDENTITY_RESET_LINK_PATH).
          { path: 'reset-password', element: <ResetPasswordRedirect /> },
          // Target of the verification email's link (backend IDENTITY_VERIFY_LINK_PATH).
          { path: 'verify-email', element: <VerifyEmailRedirect /> },
          // Public, read-only trip links: only while their mock-only flag is on.
          ...(__WOLFARI_DEMO__ && config.features.share
            ? [
                {
                  path: 'share/:shareId',
                  ...lazyPage(
                    () => import('@/features/share/pages/shared-trip-page'),
                    'SharedTripPage',
                  ),
                },
              ]
            : []),
          { path: '*', element: <NotFoundPage /> },
        ],
      },
      {
        path: 'app',
        element: (
          <RequireAuth>
            <VerificationGate>
              <AppLayout />
            </VerificationGate>
          </RequireAuth>
        ),
        children: [
          {
            index: true,
            ...lazyPage(() => import('@/features/trips/pages/trips-page'), 'TripsPage'),
          },
          {
            path: 'calendar',
            ...lazyPage(() => import('@/features/trips/pages/calendar-page'), 'CalendarPage'),
          },
          ...(__WOLFARI_DEMO__ && config.features.discover
            ? [
                {
                  path: 'discover',
                  ...lazyPage(
                    () => import('@/features/discover/pages/discover-page'),
                    'DiscoverPage',
                  ),
                },
              ]
            : []),
          {
            path: 'profile',
            ...lazyPage(() => import('@/features/account/pages/profile-page'), 'ProfilePage'),
          },
          {
            path: 'settings',
            ...lazyPage(() => import('@/features/account/pages/settings-page'), 'SettingsPage'),
          },
          {
            path: 'notifications',
            ...lazyPage(
              () => import('@/features/account/pages/notifications-page'),
              'NotificationsPage',
            ),
          },
          {
            path: 'trips/:tripId',
            ...lazyPage(
              () => import('@/features/trips/pages/trip-workspace-page'),
              'TripWorkspacePage',
            ),
            children: [
              { index: true, element: <Navigate to="overview" replace /> },
              {
                path: 'overview',
                ...lazyPage(() => import('@/features/trips/pages/overview-page'), 'OverviewPage'),
              },
              {
                path: 'itinerary',
                ...lazyPage(() => import('@/features/plan/pages/itinerary-page'), 'ItineraryPage'),
              },
              {
                path: 'explore',
                ...lazyPage(() => import('@/features/plan/pages/explore-page'), 'ExplorePage'),
              },
              // The map lives in the itinerary; exploring on a map is the Explore tab.
              { path: 'map', element: <Navigate to="../explore" replace /> },
              {
                path: 'crew',
                ...lazyPage(() => import('@/features/crew/pages/crew-page'), 'CrewPage'),
              },
              {
                path: 'budget',
                ...lazyPage(() => import('@/features/fund/pages/fund-page'), 'FundPage'),
              },
              {
                path: 'packing',
                ...lazyPage(() => import('@/features/plan/pages/packing-page'), 'PackingPage'),
              },
              {
                path: 'prices',
                ...lazyPage(
                  () => import('@/features/price-watch/pages/price-watch-page'),
                  'PriceWatchPage',
                ),
              },
              {
                path: 'dress-code',
                ...lazyPage(() => import('@/features/plan/pages/dress-code-page'), 'DressCodePage'),
              },
              // Mock-only modules exist as routes only when their feature flag is on.
              ...(__WOLFARI_DEMO__ && config.features.tasks
                ? [
                    {
                      path: 'tasks',
                      ...lazyPage(() => import('@/features/tasks/pages/tasks-page'), 'TasksPage'),
                    },
                  ]
                : []),
            ],
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
      // The operator console: its layout is lazy too, so nobody else downloads it.
      ...(config.features.admin
        ? [
            {
              path: 'admin',
              element: (
                <RequireAuth>
                  <VerificationGate>
                    <RequireAdmin>
                      <Outlet />
                    </RequireAdmin>
                  </VerificationGate>
                </RequireAuth>
              ),
              children: [
                {
                  ...lazyPage(() => import('@/features/admin/admin-layout'), 'AdminLayout'),
                  children: [
                    {
                      index: true,
                      ...lazyPage(
                        () => import('@/features/admin/pages/admin-overview-page'),
                        'AdminOverviewPage',
                      ),
                    },
                    {
                      path: 'users',
                      ...lazyPage(
                        () => import('@/features/admin/pages/admin-users-page'),
                        'AdminUsersPage',
                      ),
                    },
                    {
                      path: 'users/:userId',
                      ...lazyPage(
                        () => import('@/features/admin/pages/admin-user-page'),
                        'AdminUserPage',
                      ),
                    },
                    {
                      path: 'trips',
                      ...lazyPage(
                        () => import('@/features/admin/pages/admin-trips-page'),
                        'AdminTripsPage',
                      ),
                    },
                    {
                      path: 'trips/:tripId',
                      ...lazyPage(
                        () => import('@/features/admin/pages/admin-trip-page'),
                        'AdminTripPage',
                      ),
                    },
                    {
                      path: 'audit',
                      ...lazyPage(
                        () => import('@/features/admin/pages/admin-audit-page'),
                        'AdminAuditPage',
                      ),
                    },
                    { path: '*', element: <NotFoundPage /> },
                  ],
                },
              ],
            },
          ]
        : []),
    ],
  },
];

export function createAppRouter() {
  return createBrowserRouter(routes);
}
