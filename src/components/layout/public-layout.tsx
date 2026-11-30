import { useState } from 'react';
import { Link, Outlet } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Menu } from 'lucide-react';
import { Logo } from '@/components/brand/logo';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { LanguageSwitcher, ThemeToggle } from './preferences';
import { useSession } from '@/features/auth/session';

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
  { href: '/#destinations', key: 'landing.nav.destinations' },
  { href: '/#faq', key: 'landing.nav.faq' },
] as const;

const linkClass =
  'inline-flex min-h-11 items-center rounded-full px-3.5 font-semibold text-muted-foreground transition-colors hover:text-foreground';

export function PublicLayout() {
  const { t } = useTranslation();
  const { status } = useSession();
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
  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <header className="sticky top-0 z-40 px-2 pt-3 sm:px-4">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-1 rounded-full border border-border/60 bg-surface/85 pr-2 pl-4 shadow-card backdrop-blur-md">
          <Link to="/" aria-label={t('nav.home')} className="rounded-lg">
            <Logo />
          </Link>
          <nav aria-label={t('nav.mainMenu')} className="ml-4 hidden lg:block">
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
    </div>
  );
}

function SiteFooter() {
  const { t } = useTranslation();
  const columns = [
    {
      title: t('landing.footer.product'),
      links: [
        { href: '/#step-plan', label: t('landing.everything.items.itinerary') },
        { href: '/#step-crew', label: t('landing.everything.items.fund') },
        { href: '/#step-go', label: t('landing.everything.items.packing') },
        { href: '/#step-keep', label: t('landing.everything.items.export') },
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
        { href: '/login', label: t('nav.login') },
        { href: '/register', label: t('nav.register') },
      ],
    },
  ];
  return (
    <footer className="mx-2 mt-16 mb-2 rounded-[2.5rem] bg-[#0f3a45] text-white sm:mx-4 sm:mb-4">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-14 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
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
              {column.links.map((link) => (
                <li key={link.label}>
                  <a
                    href={link.href}
                    className="inline-flex min-h-9 items-center text-white/80 transition-colors hover:text-white"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="mx-auto flex max-w-6xl flex-col gap-2 border-t border-white/15 px-6 py-6 text-sm text-white/70 sm:flex-row sm:justify-between">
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
    </footer>
  );
}
