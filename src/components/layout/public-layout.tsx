import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Menu } from 'lucide-react';
import { Logo } from '@/components/brand/logo';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { LanguageSwitcher, ThemeToggle } from './preferences';
import { useSession } from '@/features/auth/session';
import { cn } from '@/lib/utils';

export function SkipLink() {
  const { t } = useTranslation();
  return (
    <a
      href="#main"
      className="sr-only z-[70] rounded-md bg-primary px-4 py-2 font-semibold text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
    >
      {t('common.skipToContent')}
    </a>
  );
}

function navClass({ isActive }: { isActive: boolean }) {
  return cn(
    'inline-flex min-h-11 items-center rounded-full px-4 font-semibold text-muted-foreground hover:text-foreground',
    isActive && 'text-foreground',
  );
}

export function PublicLayout() {
  const { t } = useTranslation();
  const { status } = useSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const signedIn = status === 'authenticated';
  // onNavigate closes the mobile menu after a link is followed.
  const actions = (onNavigate?: () => void) =>
    signedIn ? (
      <Button asChild>
        <Link to="/app" onClick={onNavigate}>
          {t('nav.myTrips')}
        </Link>
      </Button>
    ) : (
      <>
        <Button asChild variant="ghost">
          <Link to="/login" onClick={onNavigate}>
            {t('nav.login')}
          </Link>
        </Button>
        <Button asChild>
          <Link to="/register" onClick={onNavigate}>
            {t('nav.register')}
          </Link>
        </Button>
      </>
    );
  const closeMenu = () => setMenuOpen(false);
  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:px-6">
          <Link to="/" aria-label={t('nav.home')} className="rounded-lg">
            <Logo />
          </Link>
          <nav aria-label={t('nav.mainMenu')} className="ml-6 hidden md:block">
            <NavLink to="/discover" className={navClass}>
              {t('nav.discover')}
            </NavLink>
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <LanguageSwitcher />
            <ThemeToggle />
            <div className="ml-2 hidden items-center gap-2 md:flex">{actions()}</div>
            <Dialog open={menuOpen} onOpenChange={setMenuOpen}>
              <DialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="md:hidden"
                  aria-label={t('nav.openMenu')}
                >
                  <Menu aria-hidden="true" />
                </Button>
              </DialogTrigger>
              <DialogContent title={t('nav.mainMenu')}>
                <nav className="grid gap-2">
                  <NavLink to="/discover" className={navClass} onClick={closeMenu}>
                    {t('nav.discover')}
                  </NavLink>
                  <div className="mt-2 grid gap-2">{actions(closeMenu)}</div>
                </nav>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </header>
      <main id="main" className="flex-1">
        <Outlet />
      </main>
      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <Logo className="text-foreground" />
          <p>{t('common.tagline')}</p>
          <p>{t('footer.rights', { year: new Date().getFullYear() })}</p>
        </div>
      </footer>
    </div>
  );
}
