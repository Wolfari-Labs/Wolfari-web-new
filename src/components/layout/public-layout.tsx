import { Suspense, lazy, useState } from 'react';
import { Link, Outlet, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Menu } from 'lucide-react';
import { Logo } from '@/components/brand/logo';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { LanguageSwitcher, ThemeToggle } from './preferences';
import { PANEL, PANEL_CONTAINER } from './page-grid';
import { authMode, useAuthLink } from '@/features/auth/auth-links';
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

const SECTIONS = [
  { href: '/#steps', key: 'landing.nav.steps' },
  { href: '/#fund', key: 'landing.nav.fund' },
  { href: '/#price-watch', key: 'landing.nav.prices' },
  { href: '/#destinations', key: 'landing.nav.destinations' },
  { href: '/#faq', key: 'landing.nav.faq' },
] as const;

const linkClass =
  'inline-flex min-h-11 items-center rounded-full px-3.5 font-semibold text-muted-foreground transition-colors hover:text-foreground';

/** The auth dialog is its own chunk and loads only when `?auth=` asks for it. */
const AuthDialog = lazy(async () => ({
  default: (await import('@/features/auth/auth-dialog')).AuthDialog,
}));

export function PublicLayout() {
  const { t } = useTranslation();
  const { status } = useSession();
  const [params] = useSearchParams();
  const authLink = useAuthLink();
  const [menuOpen, setMenuOpen] = useState(false);
  const signedIn = status === 'authenticated';
  const closeMenu = () => setMenuOpen(false);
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
          <Link to={authLink('login')} preventScrollReset onClick={onNavigate}>
            {t('nav.login')}
          </Link>
        </Button>
        <Button asChild>
          <Link to={authLink('register')} preventScrollReset onClick={onNavigate}>
            {t('nav.register')}
          </Link>
        </Button>
      </>
    );
  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <header className="sticky top-0 z-40 px-2 pt-3 sm:px-4">
        {/* Same width as a panel's content box, so the logo sits on the page's content line. */}
        <div className="mx-auto flex h-16 max-w-[71rem] items-center gap-1 rounded-full border border-border/60 bg-surface/85 pr-2 pl-4 shadow-card backdrop-blur-md sm:pl-6">
          <Link to="/" aria-label={t('nav.home')} className="rounded-lg">
            <Logo />
          </Link>
          <nav aria-label={t('nav.mainMenu')} className="ml-3 hidden lg:block">
            {SECTIONS.map((item) => (
              <a key={item.href} href={item.href} className={linkClass}>
                {t(item.key)}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-0.5">
            <LanguageSwitcher />
            <ThemeToggle />
            <div className="ml-1 hidden items-center gap-1.5 md:flex">{actions()}</div>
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
                <nav className="grid gap-1">
                  {SECTIONS.map((item) => (
                    <a key={item.href} href={item.href} className={linkClass} onClick={closeMenu}>
                      {t(item.key)}
                    </a>
                  ))}
                  <div className="mt-3 grid gap-2">{actions(closeMenu)}</div>
                </nav>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </header>
      <main id="main" className="flex-1">
        <Outlet />
      </main>
      <SiteFooter />
      {authMode(params.get('auth')) && (
        <Suspense fallback={null}>
          <AuthDialog />
        </Suspense>
      )}
    </div>
  );
}

function SiteFooter() {
  const { t } = useTranslation();
  const authLink = useAuthLink();
  const columns: {
    title: string;
    links: { label: string; href?: string; to?: ReturnType<typeof authLink> }[];
  }[] = [
    {
      title: t('landing.footer.product'),
      links: [
        { href: '/#step-plan', label: t('landing.everything.items.itinerary') },
        { href: '/#fund', label: t('landing.everything.items.fund') },
        { href: '/#price-watch', label: t('landing.everything.items.prices') },
        { href: '/#export', label: t('landing.everything.items.export') },
        { href: '/#step-go', label: t('landing.everything.items.packing') },
      ],
    },
    {
      title: t('landing.footer.places'),
      links: (['halong', 'hoian', 'hagiang', 'dalat', 'phuquoc'] as const).map((id) => ({
        href: '/#destinations',
        label: t(`landing.destinations.items.${id}.name`),
      })),
    },
    {
      title: t('landing.footer.resources'),
      links: [
        { href: '/#faq', label: t('landing.nav.faq') },
        { to: authLink('login'), label: t('nav.login') },
        { to: authLink('register'), label: t('nav.register') },
      ],
    },
  ];
  return (
    <footer className={cn(PANEL, 'mt-16 mb-2 bg-[#0f3a45] text-white sm:mb-4')}>
      <div
        className={cn(
          PANEL_CONTAINER,
          'grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]',
        )}
      >
        <div>
          <Logo />
          <p className="mt-4 max-w-xs font-semibold text-white/90">{t('landing.footer.tagline')}</p>
          <p className="mt-2 text-sm text-white/70">{t('common.tagline')}</p>
        </div>
        {columns.map((column) => (
          <div key={column.title}>
            <h2 className="text-xs font-bold tracking-[0.16em] text-[#9ff0d6] uppercase">
              {column.title}
            </h2>
            <ul className="mt-4 grid gap-1">
              {column.links.map((link) => {
                const className =
                  'inline-flex min-h-9 items-center text-white/80 transition-colors hover:text-white';
                return (
                  <li key={link.label}>
                    {link.to ? (
                      <Link to={link.to} preventScrollReset className={className}>
                        {link.label}
                      </Link>
                    ) : (
                      <a href={link.href} className={className}>
                        {link.label}
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      <div className={PANEL_CONTAINER}>
        <div className="flex flex-col gap-2 border-t border-white/15 py-6 text-sm text-white/70 sm:flex-row sm:justify-between">
          <p>{t('footer.rights', { year: new Date().getFullYear() })}</p>
          <p>
            {t('landing.footer.credits')}{' '}
            <a
              href="/media/CREDITS.md"
              className="font-semibold text-white underline-offset-4 hover:underline"
            >
              {t('landing.footer.creditsLink')}
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
