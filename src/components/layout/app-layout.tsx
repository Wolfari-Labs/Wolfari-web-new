import { Link, Outlet, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { FlaskConical, LogOut, Map } from 'lucide-react';
import { Logo } from '@/components/brand/logo';
import { Avatar } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { LanguageSwitcher, ThemeToggle } from './preferences';
import { SkipLink } from './public-layout';
import { useSession } from '@/features/auth/session';
import { config } from '@/lib/config';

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

export function AppLayout() {
  const { t } = useTranslation();
  const { profile, logout } = useSession();
  const navigate = useNavigate();
  const name = profile?.full_name ?? '';
  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <MockModeBanner />
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 sm:px-6">
          <Link to="/app" aria-label={t('nav.myTrips')} className="rounded-lg">
            <Logo />
          </Link>
          <div className="ml-auto flex items-center gap-1">
            <LanguageSwitcher />
            <ThemeToggle />
            <DropdownMenu>
              <DropdownMenuTrigger
                className="ml-1 inline-flex size-11 items-center justify-center rounded-full"
                aria-label={t('nav.account')}
              >
                <Avatar name={name || '?'} size="sm" />
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuLabel>
                  <span className="block truncate text-sm font-semibold text-foreground">
                    {name}
                  </span>
                  <span className="block truncate font-normal">{profile?.email}</span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => navigate('/app')}>
                  <Map aria-hidden="true" />
                  {t('nav.myTrips')}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => {
                    void logout().then(() => navigate('/', { replace: true }));
                  }}
                >
                  <LogOut aria-hidden="true" />
                  {t('nav.logout')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>
      <main id="main" className="flex-1">
        <Outlet />
      </main>
    </div>
  );
}
