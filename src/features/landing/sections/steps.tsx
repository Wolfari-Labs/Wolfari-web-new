import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FileSpreadsheet,
  FileText,
  GripVertical,
  PiggyBank,
  QrCode,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import {
  Bell,
  CloudSun,
  Compass,
  Link2,
  ListChecks,
  Map as MapIcon,
  Route,
  Search,
  Wallet,
} from '@/components/brand/icons';
import { CONTAINER } from '@/components/layout/page-grid';
import { LoopVideo, Reveal, type VideoName } from '../media';
import { CrewScreen, DiscoverScreen, GoScreen, KeepScreen, PlanScreen } from '../mockups';
import { SectionHeading } from '../section-heading';
import { cn } from '@/lib/utils';

type StepId = 'discover' | 'plan' | 'crew' | 'go' | 'keep';
const STEPS: {
  id: StepId;
  video: VideoName;
  screen: ReactNode;
  panel: string;
  number: string;
  icons: [LucideIcon, LucideIcon, LucideIcon];
}[] = [
  {
    id: 'discover',
    video: 'step-discover',
    screen: <DiscoverScreen />,
    panel: 'bg-primary-soft',
    number: 'text-primary',
    icons: [Search, Compass, CloudSun],
  },
  {
    id: 'plan',
    video: 'step-plan',
    screen: <PlanScreen />,
    panel: 'bg-info-soft',
    number: 'text-info',
    icons: [ListChecks, MapIcon, GripVertical],
  },
  {
    id: 'crew',
    video: 'step-crew',
    screen: <CrewScreen />,
    panel: 'bg-accent-soft',
    number: 'text-accent-soft-foreground',
    icons: [Link2, PiggyBank, QrCode],
  },
  {
    id: 'go',
    video: 'step-go',
    screen: <GoScreen />,
    panel: 'bg-sun-soft',
    number: 'text-sun-soft-foreground',
    icons: [Sun, Wallet, Bell],
  },
  {
    id: 'keep',
    video: 'step-relive',
    screen: <KeepScreen />,
    panel: 'bg-success-soft',
    number: 'text-success',
    icons: [FileText, FileSpreadsheet, Route],
  },
];

/** Organic blob shapes, one per step, so the video frames do not look like plain boxes. */
const BLOBS = [
  '58% 42% 46% 54% / 52% 44% 56% 48%',
  '44% 56% 60% 40% / 48% 58% 42% 52%',
  '62% 38% 44% 56% / 40% 54% 46% 60%',
  '50% 50% 38% 62% / 58% 42% 58% 42%',
  '40% 60% 56% 44% / 46% 52% 48% 54%',
];

export function Steps() {
  const { t } = useTranslation();
  return (
    <section id="steps" className={cn(CONTAINER, 'scroll-mt-24 py-24 sm:py-32')}>
      <Reveal>
        <SectionHeading
          eyebrow={t('landing.steps.eyebrow')}
          lead={t('landing.steps.titleLead')}
          accent={t('landing.steps.titleAccent')}
          body={t('landing.steps.body')}
        />
      </Reveal>
      <ol className="mt-14 grid gap-20 sm:mt-20 sm:gap-28">
        {STEPS.map((step, index) => {
          const flip = index % 2 === 1;
          return (
            <li
              key={step.id}
              id={`step-${step.id}`}
              className="grid scroll-mt-28 grid-cols-1 items-center gap-10 lg:grid-cols-2 lg:gap-20"
            >
              <Reveal className={cn(flip && 'lg:order-2')}>
                <p className={cn('font-serif text-6xl leading-none sm:text-7xl', step.number)}>
                  {String(index + 1).padStart(2, '0')}
                </p>
                <h3 className="mt-3 text-4xl font-extrabold tracking-[-0.03em] text-ink sm:text-5xl">
                  {t(`landing.steps.items.${step.id}.title`)}
                </h3>
                <p className="mt-4 max-w-md text-lg text-muted-foreground">
                  {t(`landing.steps.items.${step.id}.body`)}
                </p>
                <ul className="mt-6 flex flex-wrap gap-2">
                  {(['a', 'b', 'c'] as const).map((key, featureIndex) => {
                    const Icon = step.icons[featureIndex] ?? Compass;
                    return (
                      <li
                        key={key}
                        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-1.5 text-sm font-semibold"
                      >
                        <Icon className={cn('size-4', step.number)} aria-hidden="true" />
                        {t(`landing.steps.items.${step.id}.features.${key}`)}
                      </li>
                    );
                  })}
                </ul>
              </Reveal>
              <Reveal delay={120} className={cn(flip && 'lg:order-1')}>
                {/* Same composition for every step: video blob on the left, screen on the right. */}
                <div
                  className={cn(
                    'relative h-[28rem] w-full overflow-hidden rounded-[2.5rem] sm:h-[32rem]',
                    step.panel,
                  )}
                >
                  <div
                    className="absolute top-1/2 left-[6%] h-[68%] w-[54%] -translate-y-1/2 overflow-hidden shadow-pop"
                    style={{ borderRadius: BLOBS[index] }}
                  >
                    <LoopVideo name={step.video} className="size-full" />
                  </div>
                  <div className="absolute top-1/2 right-[7%] -translate-y-1/2">{step.screen}</div>
                </div>
              </Reveal>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
