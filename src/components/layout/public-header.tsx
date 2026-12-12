import { useRef, useState, type ComponentType } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { NavigationMenu } from 'radix-ui';
import { ArrowUpRight, ChevronDown, Menu, Plane, type LucideIcon } from 'lucide-react';
import {
  Backpack,
  CloudSun,
  Compass,
  FileDown,
  Route,
  Users,
  Wallet,
} from '@/components/brand/icons';
import { Logo } from '@/components/brand/logo';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { useAuthLink } from '@/features/auth/auth-links';
import { useSession } from '@/features/auth/session';
import { Photo, type ImageName } from '@/features/landing/media';
import {
  CrewScreen,
  DiscoverScreen,
  GoScreen,
  KeepScreen,
  PlanScreen,
} from '@/features/landing/mockups';
import { cn } from '@/lib/utils';
import { LanguageSwitcher, ThemeToggle } from './preferences';
import { sectionOfHash, useActiveSection, type NavSection } from './use-active-section';

const SECTIONS = [
  { href: '/#destinations', key: 'landing.nav.destinations' },
  { href: '/#steps', key: 'landing.nav.steps' },
  { href: '/#faq', key: 'landing.nav.faq' },
] as const;

type FeatureKey =
  'itinerary' | 'places' | 'weather' | 'crew' | 'fund' | 'packing' | 'prices' | 'export';

/** Colour family of a feature: its icon tile, and its spotlight card and accent text. */
const TONES = {
  primary: {
    tile: 'bg-primary-soft text-primary',
    card: 'bg-primary-soft',
    ink: 'text-primary-soft-foreground',
  },
  info: { tile: 'bg-info-soft text-info', card: 'bg-info-soft', ink: 'text-info' },
  sun: {
    tile: 'bg-sun-soft text-sun-soft-foreground',
    card: 'bg-sun-soft',
    ink: 'text-sun-soft-foreground',
  },
  accent: {
    tile: 'bg-accent-soft text-accent-soft-foreground',
    card: 'bg-accent-soft',
    ink: 'text-accent-soft-foreground',
  },
} as const;

interface Feature {
  key: FeatureKey;
  href: string;
  icon: LucideIcon;
  tone: keyof typeof TONES;
  photo: ImageName;
  /** Phone mockup shown in the spotlight, when the landing page has one for it. */
  screen?: ComponentType;
}

const FEATURE_GROUPS: { key: 'plan' | 'crew' | 'more'; items: Feature[] }[] = [
  {
    key: 'plan',
    items: [
      {
        key: 'itinerary',
        href: '/#step-plan',
        icon: Route,
        tone: 'primary',
        photo: 'ninhbinh-canoe',
        screen: PlanScreen,
      },
      {
        key: 'places',
        href: '/#step-discover',
        icon: Compass,
        tone: 'info',
        photo: 'hoian',
        screen: DiscoverScreen,
      },
      { key: 'weather', href: '/#step-plan', icon: CloudSun, tone: 'sun', photo: 'dalat' },
    ],
  },
  {
    key: 'crew',
    items: [
      {
        key: 'crew',
        href: '/#step-crew',
        icon: Users,
        tone: 'accent',
        photo: 'friends',
        screen: CrewScreen,
      },
      { key: 'fund', href: '/#fund', icon: Wallet, tone: 'sun', photo: 'danang' },
      {
        key: 'packing',
        href: '/#step-go',
        icon: Backpack,
        tone: 'primary',
        photo: 'hagiang',
        screen: GoScreen,
      },
    ],
  },
  {
    key: 'more',
    items: [
      { key: 'prices', href: '/#price-watch', icon: Plane, tone: 'info', photo: 'phuquoc' },
      {
        key: 'export',
        href: '/#export',
        icon: FileDown,
        tone: 'accent',
        photo: 'hue',
        screen: KeepScreen,
      },
    ],
  },
];
const FEATURES = FEATURE_GROUPS.flatMap((group) => group.items);

/** Organic frame for spotlight photos. */
const BLOB = '58% 42% 52% 48% / 50% 46% 54% 50%';

const linkClass =
  'inline-flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-medium text-ink transition-colors hover:bg-primary/7 focus-visible:bg-primary/7 aria-[current=location]:bg-primary/8 aria-[current=location]:text-primary';

function FeatureLinks({
  onNavigate,
  active,
  onPreview,
}: {
  onNavigate: (href: string) => void;
  /** Feature shown in the spotlight (desktop menu only). */
  active?: FeatureKey;
  onPreview?: (key: FeatureKey) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-6 sm:grid-cols-3 sm:gap-x-4 lg:gap-x-6">
      {FEATURE_GROUPS.map((group) => (
        <div key={group.key}>
          <h2 className="mb-3 px-2.5 text-[11px] font-bold tracking-[0.12em] text-muted-foreground uppercase">
            {t(`landing.nav.menu.groups.${group.key}`)}
          </h2>
          <ul className="grid gap-1">
            {group.items.map(({ key, href, icon: Icon, tone }) => (
              <li key={key}>
                <NavigationMenu.Link asChild>
                  <a
                    href={href}
                    data-feature={key}
                    onClick={() => onNavigate(href)}
                    onMouseEnter={() => onPreview?.(key)}
                    onFocus={() => onPreview?.(key)}
                    className={cn(
                      'flex min-h-14 items-center gap-3 rounded-2xl p-2.5 text-sm font-medium whitespace-nowrap text-ink transition-colors hover:bg-surface-muted focus-visible:bg-surface-muted',
                      active === key && 'bg-surface-muted',
                    )}
                  >
                    <span
                      className={cn(
                        'grid size-10 shrink-0 place-items-center rounded-xl',
                        TONES[tone].tile,
                      )}
                    >
                      <Icon className="size-[18px]" aria-hidden="true" />
                    </span>
                    {t(`landing.nav.menu.items.${key}.label`)}
                  </a>
                </NavigationMenu.Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** Right half of the features menu: follows the item under the pointer or keyboard focus. */
function Spotlight({
  feature,
  onNavigate,
}: {
  feature: FeatureKey;
  onNavigate: (href: string) => void;
}) {
  const { t } = useTranslation();
  const item = FEATURES.find((entry) => entry.key === feature);
  if (!item) return null;
  const tone = TONES[item.tone];
  const Screen = item.screen;
  return (
    <NavigationMenu.Link asChild>
      <a
        href={item.href}
        onClick={() => onNavigate(item.href)}
        aria-label={`${t(`landing.nav.menu.items.${item.key}.label`)}: ${t('landing.nav.menu.seeHow')}`}
        className={cn(
          'group relative isolate flex h-72 overflow-hidden rounded-[1.5rem] p-7 transition-colors duration-300',
          tone.card,
        )}
      >
        <div
          key={item.key}
          className="relative z-10 flex flex-col items-start motion-safe:animate-fade-in xl:max-w-[52%]"
        >
          <span
            className={cn(
              'grid size-12 place-items-center rounded-2xl bg-surface shadow-card',
              tone.ink,
            )}
          >
            <item.icon className="size-6" aria-hidden="true" />
          </span>
          <p className="mt-4 text-sm font-semibold text-ink">
            {t(`landing.nav.menu.items.${item.key}.label`)}
          </p>
          <p
            className={cn(
              'mt-2 max-w-80 font-serif text-[1.75rem] leading-[1.12] text-balance italic 2xl:text-[2.125rem]',
              tone.ink,
            )}
          >
            {t(`landing.nav.menu.items.${item.key}.tagline`)}
          </p>
          <span className="mt-auto inline-flex items-center gap-2 pt-5 text-xs font-semibold text-ink">
            {t('landing.nav.menu.seeHow')}
            <ArrowUpRight
              className="size-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
              aria-hidden="true"
            />
          </span>
        </div>
        <div
          key={`${item.key}-art`}
          aria-hidden="true"
          className="pointer-events-none motion-safe:animate-fade-in"
        >
          <div
            className={cn(
              'absolute bottom-7 hidden overflow-hidden shadow-pop xl:block',
              Screen ? 'right-[24%] h-40 w-28' : 'right-10 h-52 w-44',
            )}
            style={{ borderRadius: BLOB }}
          >
            <Photo name={item.photo} sizes="180px" className="size-full" />
          </div>
          {Screen && (
            <div className="absolute top-6 -right-4 hidden origin-top-right scale-[0.72] rotate-[9deg] xl:block 2xl:right-0 2xl:scale-80">
              <Screen />
            </div>
          )}
        </div>
      </a>
    </NavigationMenu.Link>
  );
}

export function PublicHeader() {
  const { t } = useTranslation();
  const { status } = useSession();
  const authLink = useAuthLink();
  const [menuOpen, setMenuOpen] = useState(false);
  const [featureMenu, setFeatureMenu] = useState('');
  const featureMenuDismissed = useRef(false);
  const [preview, setPreview] = useState<FeatureKey>('itinerary');
  const closeMenu = () => {
    featureMenuDismissed.current = true;
    setMenuOpen(false);
    setFeatureMenu('');
  };
  const { active, setActive } = useActiveSection();
  /** Follow an anchor: its header entry lights up at once, before the scroll catches up. */
  const go = (href?: string) => {
    if (href) setActive(sectionOfHash(href));
    closeMenu();
  };
  const current = (section: NavSection) => (active === section ? 'location' : undefined);
  // Each time the menu opens, the spotlight starts on the first feature again.
  const changeFeatureMenu = (value: string) => {
    // Radix can deliver a queued hover-open after the menu has already been dismissed.
    if (value && featureMenuDismissed.current) return;
    if (!value) featureMenuDismissed.current = true;
    if (value && !featureMenu) setPreview('itinerary');
    setFeatureMenu(value);
  };
  const actions = () =>
    status === 'authenticated' ? (
      <Button asChild className="text-sm">
        <Link to="/app" onClick={closeMenu}>
          {t('nav.myTrips')}
        </Link>
      </Button>
    ) : (
      <>
        <Button asChild variant="ghost" className="px-4 text-sm">
          <Link to={authLink('login')} preventScrollReset onClick={closeMenu}>
            {t('nav.login')}
          </Link>
        </Button>
        <Button asChild className="text-sm">
          <Link to={authLink('register')} preventScrollReset onClick={closeMenu}>
            {t('nav.register')}
          </Link>
        </Button>
      </>
    );

  return (
    <header className="sticky top-0 z-40 px-2 pt-3 sm:px-6 sm:pt-5 lg:px-10">
      <NavigationMenu.Root
        aria-label={t('nav.mainMenu')}
        value={featureMenu}
        onValueChange={changeFeatureMenu}
        delayDuration={120}
        className="relative mx-auto max-w-[110rem]"
      >
        <div className="flex h-16 items-center gap-2 rounded-full border border-white/70 bg-surface/90 pr-2 pl-3.5 text-ink shadow-[0_8px_32px_rgb(15_58_69/0.08)] backdrop-blur-xl sm:h-[4.25rem] sm:pr-3 sm:pl-5 dark:border-border">
          <Link
            to="/"
            aria-label={t('nav.home')}
            onClick={closeMenu}
            className="shrink-0 rounded-lg"
          >
            <Logo />
          </Link>
          <NavigationMenu.Link asChild>
            <a
              href="/#destinations"
              onClick={() => go('/#destinations')}
              aria-current={current('destinations')}
              className="ml-4 hidden min-h-11 items-center gap-2.5 rounded-full border border-border bg-surface/60 px-4 text-sm font-medium text-ink/70 transition-colors hover:border-transparent hover:bg-primary/7 hover:text-ink aria-[current=location]:border-transparent aria-[current=location]:bg-primary/8 aria-[current=location]:text-primary xl:inline-flex"
            >
              <Compass className="size-4 shrink-0" aria-hidden="true" />
              {t('landing.nav.exploreDestinations')}
            </a>
          </NavigationMenu.Link>
          <NavigationMenu.List className="ml-1 hidden items-center gap-0.5 lg:flex">
            <NavigationMenu.Item className="xl:hidden">
              <NavigationMenu.Link asChild>
                <a
                  href="/#destinations"
                  className={linkClass}
                  aria-current={current('destinations')}
                  onClick={() => go('/#destinations')}
                >
                  {t('landing.nav.destinations')}
                </a>
              </NavigationMenu.Link>
            </NavigationMenu.Item>
            <NavigationMenu.Item className="hidden xl:block">
              <NavigationMenu.Link asChild>
                <a
                  href="/#steps"
                  className={linkClass}
                  aria-current={current('steps')}
                  onClick={() => go('/#steps')}
                >
                  {t('landing.nav.steps')}
                </a>
              </NavigationMenu.Link>
            </NavigationMenu.Item>
            <NavigationMenu.Item value="features">
              <NavigationMenu.Trigger
                onPointerEnter={() => {
                  featureMenuDismissed.current = false;
                }}
                onClick={() => {
                  featureMenuDismissed.current = false;
                }}
                data-active={active === 'features' || undefined}
                className={cn(
                  linkClass,
                  'group gap-1.5 data-[active]:bg-primary/8 data-[active]:text-primary data-[state=open]:bg-primary/8 data-[state=open]:text-primary',
                )}
              >
                {t('landing.nav.features')}
                <ChevronDown
                  className="size-3.5 transition-transform group-data-[state=open]:rotate-180"
                  aria-hidden="true"
                />
              </NavigationMenu.Trigger>
              <NavigationMenu.Content className="w-full p-6 lg:p-7">
                <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-7 2xl:gap-10">
                  <FeatureLinks onNavigate={go} active={preview} onPreview={setPreview} />
                  <Spotlight feature={preview} onNavigate={go} />
                </div>
              </NavigationMenu.Content>
            </NavigationMenu.Item>
            <NavigationMenu.Item>
              <NavigationMenu.Link asChild>
                <a
                  href="/#faq"
                  className={linkClass}
                  aria-current={current('faq')}
                  onClick={() => go('/#faq')}
                >
                  {t('landing.nav.faq')}
                </a>
              </NavigationMenu.Link>
            </NavigationMenu.Item>
          </NavigationMenu.List>
          <div className="ml-auto flex shrink-0 items-center gap-0.5">
            <div className="mr-2 hidden items-center gap-1 md:flex">{actions()}</div>
            <ThemeToggle />
            <LanguageSwitcher showLabel />
            <Dialog open={menuOpen} onOpenChange={setMenuOpen}>
              <DialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="lg:hidden"
                  aria-label={t('nav.openMenu')}
                >
                  <Menu aria-hidden="true" />
                </Button>
              </DialogTrigger>
              <DialogContent title={t('nav.mainMenu')} className="sm:w-[min(92vw,38rem)]">
                <nav aria-label={t('nav.mainMenu')}>
                  <div className="mb-6 grid grid-cols-1 gap-1 border-b border-border pb-5 sm:grid-cols-3">
                    {SECTIONS.map((item) => (
                      <a
                        key={item.href}
                        href={item.href}
                        className={cn(linkClass, 'justify-start sm:justify-center')}
                        aria-current={
                          active && sectionOfHash(item.href) === active ? 'location' : undefined
                        }
                        onClick={() => go(item.href)}
                      >
                        {t(item.key)}
                      </a>
                    ))}
                  </div>
                  <FeatureLinks onNavigate={go} />
                  <div className="mt-6 grid gap-2 border-t border-border pt-5 sm:grid-cols-2">
                    {actions()}
                  </div>
                </nav>
              </DialogContent>
            </Dialog>
          </div>
        </div>
        <NavigationMenu.Viewport className="absolute inset-x-0 top-[calc(100%+0.75rem)] hidden h-[var(--radix-navigation-menu-viewport-height)] max-h-[calc(100dvh-7rem)] overflow-x-hidden overflow-y-auto rounded-[2rem] border border-border/60 bg-surface shadow-pop data-[state=open]:animate-fade-in lg:block" />
      </NavigationMenu.Root>
    </header>
  );
}
