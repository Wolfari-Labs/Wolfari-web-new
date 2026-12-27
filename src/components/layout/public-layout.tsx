import { Suspense, lazy } from 'react';
import { Link, Outlet, useSearchParams } from 'react-router';
import { NavigationProgress, PageTransition } from '@/components/brand/motion';
import { useTranslation } from 'react-i18next';
import { Logo } from '@/components/brand/logo';
import { PublicHeader } from './public-header';
import { PANEL, PANEL_CONTAINER } from './page-grid';
import { authMode, useAuthLink } from '@/features/auth/auth-links';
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

/** The auth dialog is its own chunk and loads only when `?auth=` asks for it. */
const AuthDialog = lazy(async () => ({
  default: (await import('@/features/auth/auth-dialog')).AuthDialog,
}));

export function PublicLayout() {
  const [params] = useSearchParams();
  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <PublicHeader />
      <main id="main" className="flex-1">
        <NavigationProgress />
        <PageTransition>
          <Outlet />
        </PageTransition>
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
    links: { label: string; href?: string; to?: ReturnType<typeof authLink> | string }[];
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
        { to: '/invitations', label: t('invitation.enter.title') },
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
          <Logo onDark />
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
                      <Link
                        to={link.to}
                        // The dialog opens over this page; another page starts at its top.
                        preventScrollReset={typeof link.to !== 'string'}
                        className={className}
                      >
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
