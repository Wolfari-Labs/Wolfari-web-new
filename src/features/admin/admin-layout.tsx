import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  History,
  LayoutDashboard,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Route,
  X,
} from 'lucide-react';
import { Users } from '@/components/brand/icons';
import { Logo } from '@/components/brand/logo';
import { NavigationProgress } from '@/components/brand/motion';
import { AccountMenu } from '@/components/layout/account-menu';
import { MockModeBanner } from '@/components/layout/app-layout';
import { LanguageSwitcher, ThemeToggle } from '@/components/layout/preferences';
import { SkipLink } from '@/components/layout/public-layout';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

// Only sections with a real API appear here.
const GROUPS = [
  { id: 'home', items: [{ id: 'overview', to: '/admin', icon: LayoutDashboard }] },
  {
    id: 'manage',
    items: [
      { id: 'users', to: '/admin/users', icon: Users },
      { id: 'trips', to: '/admin/trips', icon: Route },
    ],
  },
  { id: 'operate', items: [{ id: 'audit', to: '/admin/audit', icon: History }] },
] as const;
const COLLAPSED_KEY = 'wolfari.admin.collapsed';

function savedCollapsed() {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

function AdminNav({ collapsed = false }: { collapsed?: boolean }) {
  const { t } = useTranslation();
  const link =
    'flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-semibold text-muted-foreground hover:bg-surface-muted hover:text-foreground';
  return (
    <>
      <nav aria-label={t('admin.sections')} className="grid content-start gap-5">
        {GROUPS.map((group) => (
          <div key={group.id} className="grid gap-1">
            {!collapsed && (
              <span className="px-3 text-xs font-semibold text-muted-foreground">
                {t(`admin.groups.${group.id}`)}
              </span>
            )}
            {group.items.map((item) => (
              <NavLink
                key={item.id}
                to={item.to}
                end={item.to === '/admin'}
                title={collapsed ? t(`admin.nav_items.${item.id}`) : undefined}
                className={({ isActive }) =>
                  cn(
                    link,
                    collapsed && 'justify-center px-0',
                    isActive &&
                      'bg-primary-soft text-primary-soft-foreground hover:bg-primary-soft hover:text-primary-soft-foreground',
                  )
                }
              >
                <item.icon className="size-5 shrink-0" aria-hidden="true" />
                <span className={cn(collapsed && 'sr-only')}>
                  {t(`admin.nav_items.${item.id}`)}
                </span>
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <Link
        to="/app"
        className={cn(link, 'mt-auto', collapsed && 'justify-center px-0')}
        title={collapsed ? t('admin.back') : undefined}
      >
        <ArrowLeft className="size-5 shrink-0" aria-hidden="true" />
        <span className={cn(collapsed && 'sr-only')}>{t('admin.back')}</span>
      </Link>
    </>
  );
}

/** The console's own shell: sidebar from 1024 px, a drawer below it. */
export function AdminLayout() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(savedCollapsed);
  const [drawer, setDrawer] = useState(false);
  const section = pathname.startsWith('/admin/users')
    ? 'users'
    : pathname.startsWith('/admin/trips')
      ? 'trips'
      : pathname.startsWith('/admin/audit')
        ? 'audit'
        : 'overview';
  const sectionName = t(`admin.nav_items.${section}`);

  useEffect(() => {
    const previous = document.title;
    document.title = `${sectionName} · ${t('admin.title')}`;
    return () => {
      document.title = previous;
    };
  }, [sectionName, t]);

  function toggle() {
    setCollapsed(!collapsed);
    try {
      localStorage.setItem(COLLAPSED_KEY, collapsed ? '0' : '1');
    } catch {
      // Not persisted; still applied to this tab.
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <NavigationProgress />
      <MockModeBanner />
      <div className="flex flex-1">
        <aside
          className={cn(
            'sticky top-0 hidden h-dvh shrink-0 flex-col gap-6 border-r border-border bg-surface px-3 py-4 lg:flex',
            collapsed ? 'w-16' : 'w-64',
          )}
        >
          <div className={cn('flex h-9 items-center px-2', collapsed && 'justify-center px-0')}>
            {collapsed ? (
              <span aria-hidden="true" className="text-lg font-extrabold text-primary">
                W
              </span>
            ) : (
              <Logo />
            )}
          </div>
          <AdminNav collapsed={collapsed} />
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-40 flex h-16 items-center gap-2 border-b border-border bg-background/90 px-4 backdrop-blur sm:px-6">
            <DialogPrimitive.Root open={drawer} onOpenChange={setDrawer}>
              <DialogPrimitive.Trigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="lg:hidden"
                  aria-label={t('admin.openMenu')}
                >
                  <Menu aria-hidden="true" />
                </Button>
              </DialogPrimitive.Trigger>
              <DialogPrimitive.Portal>
                <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/45 lg:hidden" />
                <DialogPrimitive.Content
                  aria-describedby={undefined}
                  onClick={(event) => {
                    if ((event.target as Element).closest('a')) setDrawer(false);
                  }}
                  className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col gap-6 overflow-y-auto bg-surface px-3 py-4 shadow-pop lg:hidden"
                >
                  <div className="flex items-center justify-between pl-3">
                    <DialogPrimitive.Title className="font-extrabold text-ink">
                      {t('admin.title')}
                    </DialogPrimitive.Title>
                    <DialogPrimitive.Close asChild>
                      <Button variant="ghost" size="icon" aria-label={t('common.close')}>
                        <X aria-hidden="true" />
                      </Button>
                    </DialogPrimitive.Close>
                  </div>
                  <AdminNav />
                </DialogPrimitive.Content>
              </DialogPrimitive.Portal>
            </DialogPrimitive.Root>
            <Button
              variant="ghost"
              size="icon"
              className="hidden lg:inline-flex"
              onClick={toggle}
              aria-label={t(collapsed ? 'admin.expand' : 'admin.collapse')}
            >
              {collapsed ? (
                <PanelLeftOpen aria-hidden="true" />
              ) : (
                <PanelLeftClose aria-hidden="true" />
              )}
            </Button>
            <span className="min-w-0 truncate text-sm">
              <span className="hidden text-muted-foreground sm:inline">{t('admin.title')} / </span>
              <span className="font-semibold">{sectionName}</span>
            </span>
            <div className="ml-auto flex items-center gap-1">
              <span className="hidden sm:contents">
                <LanguageSwitcher />
                <ThemeToggle />
              </span>
              <AccountMenu />
            </div>
          </header>
          <main
            id="main"
            tabIndex={-1}
            className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 outline-none sm:px-6"
          >
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
