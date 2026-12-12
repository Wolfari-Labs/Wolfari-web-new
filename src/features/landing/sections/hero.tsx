import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Check, Plane, type LucideIcon } from 'lucide-react';
import { Backpack, FileDown, Users, Wallet } from '@/components/brand/icons';
import { CONTAINER } from '@/components/layout/page-grid';
import { useSession } from '@/features/auth/session';
import { cn } from '@/lib/utils';
import { AskBar, draftPath } from '../ask-bar';
import { LoopVideo } from '../media';

/** Hand-drawn underline under the accent words. */
export function Swoosh({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 400 24" preserveAspectRatio="none" aria-hidden="true" className={className}>
      <path
        d="M6 17 C 90 6, 210 4, 394 12"
        fill="none"
        stroke="currentColor"
        strokeWidth="7"
        strokeLinecap="round"
      />
    </svg>
  );
}

const CHIPS: {
  key: 'newTrip' | 'invite' | 'fund' | 'prices' | 'export';
  icon: LucideIcon;
  href: string;
}[] = [
  { key: 'newTrip', icon: Backpack, href: '' },
  { key: 'invite', icon: Users, href: '#step-crew' },
  { key: 'fund', icon: Wallet, href: '#fund' },
  { key: 'prices', icon: Plane, href: '#price-watch' },
  { key: 'export', icon: FileDown, href: '#export' },
];

export function Hero() {
  const { t } = useTranslation();
  const { status } = useSession();
  const signedIn = status === 'authenticated';
  return (
    <section className="relative isolate -mt-20 flex min-h-[min(100svh,64rem)] items-center overflow-hidden pt-32 pb-20 sm:pt-36">
      <LoopVideo name="hero" eager className="absolute inset-0 -z-20 size-full" />
      {/* Soft wash keeps the headline readable over the moving bay. */}
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-background/80 via-background/55 to-background" />
      <div className={cn(CONTAINER, 'flex flex-col items-center text-center')}>
        <h1 className="max-w-full font-serif text-[clamp(1.625rem,8vw,5.75rem)] leading-[1.14] font-semibold tracking-[-0.035em] text-ink">
          <span className="block">{t('landing.hero.titleLead')}</span>{' '}
          <span className="mt-1 block font-normal text-primary italic sm:mt-2">
            {t('landing.hero.titleAccent')}
          </span>
        </h1>
        <p className="mt-6 max-w-2xl text-base leading-relaxed text-balance text-foreground/85 sm:mt-7 sm:text-lg">
          {t('landing.hero.body')}
        </p>
        <AskBar className="mt-9 w-full max-w-3xl" />
        <ul className="mt-5 flex flex-wrap justify-center gap-2">
          {CHIPS.map(({ key, icon: Icon, href }) => (
            <li key={key}>
              {href ? (
                <a
                  href={href}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-surface/85 px-4 text-sm font-semibold text-foreground shadow-sm backdrop-blur transition-colors hover:bg-surface"
                >
                  <Icon className="size-4 text-primary" aria-hidden="true" />
                  {t(`landing.hero.chips.${key}`)}
                </a>
              ) : (
                <Link
                  to={draftPath(t('landing.hero.askPlaceholder').replace(/…$/, ''), signedIn)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-surface/85 px-4 text-sm font-semibold text-foreground shadow-sm backdrop-blur transition-colors hover:bg-surface"
                >
                  <Icon className="size-4 text-primary" aria-hidden="true" />
                  {t(`landing.hero.chips.${key}`)}
                </Link>
              )}
            </li>
          ))}
        </ul>
        <ul className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm font-medium text-muted-foreground">
          {(['free', 'languages', 'web'] as const).map((key) => (
            <li key={key} className="inline-flex items-center gap-1.5">
              <Check className="size-4 text-success" aria-hidden="true" />
              {t(`landing.hero.proof.${key}`)}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
