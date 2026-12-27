import { Link, NavLink, Outlet, useMatch } from 'react-router';
import { useTranslation } from 'react-i18next';
import { FlaskConical } from 'lucide-react';
import { CalendarDays, Compass, Trips } from '@/components/brand/icons';
import { Logo } from '@/components/brand/logo';
import { NavigationProgress, PageTransition } from '@/components/brand/motion';
import { Glide } from '@/components/ui/glide';
import { config } from '@/lib/config';
import { cn } from '@/lib/utils';
import { NotificationBell } from '@/features/account/components/notification-bell';
import { AccountMenu } from './account-menu';
import { SkipLink } from './public-layout';

export function MockModeBanner() {
  const { t } = useTranslation();
  if (config.dataMode !== 'mock') return null;
  return (
    <div className="flex items-center justify-center gap-2 bg-sun-soft px-4 py-1.5 text-center text-sm font-medium text-sun-soft-foreground">
      <FlaskConical className="size-4 shrink-0" aria-hidden="true" />
      {t('common.mockModeNotice')}
    </div>
  );
}

/**
 * Signed-in shell. Outside a trip it shows the app header; inside a trip the workspace brings its
 * own sidebar and header instead, so the screen never stacks two headers.
 */
export function AppLayout() {
  const { t } = useTranslation();
  const inTrip = useMatch('/app/trips/:tripId/*') !== null;
  return (
    <div className={cn('flex min-h-dvh flex-col', inTrip && 'lg:h-dvh')}>
      <SkipLink />
      <NavigationProgress />
      <MockModeBanner />
      {!inTrip && (
        <header
          data-app-header=""
          className="sticky top-0 z-40 border-b border-border/70 bg-background/85 backdrop-blur"
        >
          <div className="mx-auto flex h-16 max-w-[1680px] items-center gap-2 px-4 sm:px-6 lg:px-10">
            <Link to="/app" aria-label={t('nav.myTrips')} className="mr-4 rounded-lg">
              <Logo />
            </Link>
            <nav
              aria-label={t('nav.mainMenu')}
              className="relative isolate hidden sm:flex sm:items-center sm:gap-1"
            >
              <Glide className="rounded-full bg-primary-soft" />
              {[
                { to: '/app', label: t('nav.myTrips'), icon: Trips },
                { to: '/app/calendar', label: t('nav.calendar'), icon: CalendarDays },
                ...(config.features.discover
                  ? [{ to: '/app/discover', label: t('nav.discover'), icon: Compass }]
                  : []),
              ].map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end
                  className={({ isActive }) =>
                    cn(
                      'inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold text-muted-foreground hover:text-foreground',
                      !isActive && 'brand-quiet',
                      isActive && 'text-primary-soft-foreground hover:text-primary-soft-foreground',
                    )
                  }
                >
                  <item.icon className="size-5" aria-hidden="true" />
                  {item.label}
                </NavLink>
              ))}
            </nav>
            <div className="ml-auto flex items-center gap-1.5">
              <NotificationBell />
              <AccountMenu />
            </div>
          </div>
        </header>
      )}
      <main id="main" className={cn('flex-1', inTrip && 'lg:min-h-0')}>
        {inTrip ? (
          <PageTransition depth={3} className="lg:h-full">
            <Outlet />
          </PageTransition>
        ) : (
          <PageTransition>
            <Outlet />
          </PageTransition>
        )}
      </main>
    </div>
  );
}
