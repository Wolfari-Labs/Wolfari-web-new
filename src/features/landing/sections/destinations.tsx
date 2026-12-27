import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pause, Play, Sparkles } from 'lucide-react';
import { PANEL, PANEL_CONTAINER } from '@/components/layout/page-grid';
import { Photo, Reveal, ScrollButtons, type ImageName } from '../media';
import { SectionHeading } from '../section-heading';
import { FRAME, tilt } from '../tilt';
import { useDestinationMarquee } from '../use-destination-marquee';
import { cn } from '@/lib/utils';

const DESTINATIONS = [
  'halong',
  'hoian',
  'hagiang',
  'dalat',
  'ninhbinh',
  'phuquoc',
  'hue',
  'danang',
  'caobang',
  'hanoi',
] as const satisfies readonly ImageName[];

/** Proper names shown as plain chips; the same in both languages. */
const ALSO_POPULAR = ['Sa Pa', 'Côn Đảo', 'Quy Nhơn', 'Mũi Né', 'Nha Trang', 'Mộc Châu'];

const GUIDES: {
  id: 'hanoi' | 'hoian' | 'hue' | 'dalat' | 'saigon' | 'danang';
  image: ImageName;
}[] = [
  { id: 'hanoi', image: 'hanoi-night' },
  { id: 'hoian', image: 'hoian-street' },
  { id: 'hue', image: 'hue' },
  { id: 'dalat', image: 'dalat-street' },
  { id: 'saigon', image: 'saigon' },
  { id: 'danang', image: 'danang' },
];

/** Shared look of the cards in both strips: same size, frame, tilt and hover lift. */
const CARD =
  'relative aspect-[3/4] w-[15.5rem] shrink-0 snap-start overflow-hidden rounded-[1.75rem] border-[6px] bg-surface sm:w-[17rem] lg:w-[18.5rem] 2xl:w-[20rem] transition-[rotate,translate,scale,box-shadow] hover:z-10 hover:shadow-[0_18px_44px_rgb(var(--shadow-color)/0.22)] motion-safe:hover:-translate-y-1 motion-safe:hover:scale-[1.03] motion-safe:hover:rotate-0';
const CARD_SIZES =
  '(min-width: 1536px) 320px, (min-width: 1024px) 296px, (min-width: 640px) 272px, 248px';

function DestinationCards() {
  const { t } = useTranslation();
  return DESTINATIONS.map((id, index) => (
    <article key={id} className={cn(CARD, FRAME, tilt(index))}>
      <Photo name={id} sizes={CARD_SIZES} className="absolute inset-0 size-full" />
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 grid gap-1 p-5 text-white">
        {/* No backdrop blur here: the strip moves, so it would be recomputed on every frame. */}
        <span className="w-fit rounded-full bg-black/45 px-2.5 py-0.5 text-xs font-semibold">
          {t(`landing.destinations.items.${id}.tag`)}
        </span>
        <h3 className="text-2xl font-extrabold tracking-tight">
          {t(`landing.destinations.items.${id}.name`)}
        </h3>
        <p className="min-h-[2lh] text-sm text-white/85">
          {t(`landing.destinations.items.${id}.blurb`)}
        </p>
        <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#9ff0d6]">
          <Sparkles className="size-4" aria-hidden="true" />
          {t('landing.destinations.pairedWith', {
            place: t(`landing.destinations.items.${id}.pair`),
          })}
        </p>
      </div>
    </article>
  ));
}

function GuideCards() {
  const { t } = useTranslation();
  return GUIDES.map(({ id, image }, index) => {
    const city = t(`landing.guides.items.${id}`);
    return (
      <article key={id} className={cn(CARD, FRAME, tilt(index + 1))}>
        <Photo name={image} sizes={CARD_SIZES} className="absolute inset-0 size-full" />
        <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/75" />
        <div className="absolute inset-x-0 top-0 p-5 text-white">
          <p className="text-[0.65rem] font-bold tracking-[0.2em] uppercase opacity-85">
            {t('landing.guides.issue')}
          </p>
          <h4 className="mt-1 font-serif text-[2.6rem] leading-[0.9] font-semibold tracking-tight uppercase lg:text-[3rem]">
            {city}
          </h4>
        </div>
        <p className="absolute inset-x-0 bottom-0 p-5 text-base leading-snug font-bold text-white">
          {t('landing.guides.cover', { city })}
        </p>
      </article>
    );
  });
}

type Marquee = ReturnType<typeof useDestinationMarquee>;

/** Play/pause for a looping strip; only shown while it can animate. */
function PauseButton({ marquee }: { marquee: Marquee }) {
  const { t } = useTranslation();
  if (!marquee.canAnimate) return null;
  return (
    <button
      type="button"
      onClick={marquee.togglePaused}
      aria-label={t(marquee.paused ? 'landing.destinations.resume' : 'landing.destinations.pause')}
      aria-pressed={marquee.paused}
      className="inline-flex size-12 shrink-0 items-center justify-center rounded-full border border-ink/15 bg-surface text-ink shadow-card transition-colors hover:bg-ink hover:text-background"
    >
      {marquee.paused ? (
        <Play className="size-4" aria-hidden="true" />
      ) : (
        <Pause className="size-4" aria-hidden="true" />
      )}
    </button>
  );
}

/** Full-width card strip that loops on wide screens (a second, hidden copy closes the loop). */
function MarqueeTrack({
  marquee: {
    scroller: { setTrack, update },
    canAnimate,
    interactionProps,
  },
  label,
  className,
  children,
}: {
  marquee: Marquee;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      ref={setTrack}
      onScroll={update}
      role="region"
      aria-label={label}
      aria-live="off"
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Keyboard users need focus here for native horizontal scrolling.
      tabIndex={0}
      {...interactionProps}
      className={cn(
        'relative flex [scrollbar-width:none] gap-5 overflow-x-auto overscroll-x-contain px-3 pt-8 pb-12 [&::-webkit-scrollbar]:hidden',
        canAnimate ? 'snap-none scroll-auto' : 'snap-x snap-mandatory scroll-smooth',
        className,
      )}
    >
      <div className="flex shrink-0 gap-5">{children}</div>
      {canAnimate && (
        <div aria-hidden="true" className="flex shrink-0 gap-5">
          {children}
        </div>
      )}
    </div>
  );
}

export function Destinations() {
  const { t } = useTranslation();
  const places = useDestinationMarquee();
  const guides = useDestinationMarquee();
  return (
    <section id="destinations" className={cn(PANEL, 'scroll-mt-24 bg-cream pt-16 pb-12 sm:pt-24')}>
      <div className={PANEL_CONTAINER}>
        <Reveal>
          <SectionHeading
            eyebrow={t('landing.destinations.eyebrow')}
            lead={t('landing.destinations.titleLead')}
            accent={t('landing.destinations.titleAccent')}
            body={t('landing.destinations.body')}
            actions={
              <div className="flex items-center gap-2">
                <PauseButton marquee={places} />
                <ScrollButtons
                  scroller={places.scroller}
                  previousLabel={t('landing.destinations.previous')}
                  nextLabel={t('landing.destinations.next')}
                />
              </div>
            }
          />
        </Reveal>
      </div>
      <MarqueeTrack marquee={places} label={t('landing.destinations.eyebrow')} className="mt-6">
        <DestinationCards />
      </MarqueeTrack>
      <div className={cn(PANEL_CONTAINER, 'flex flex-wrap items-center gap-2')}>
        <span className="mr-1 text-sm font-semibold text-muted-foreground">
          {t('landing.destinations.alsoPopular')}
        </span>
        {ALSO_POPULAR.map((place) => (
          <span
            key={place}
            className="rounded-full border border-border bg-surface px-3.5 py-1.5 text-sm font-medium"
          >
            {place}
          </span>
        ))}
      </div>

      <div className={cn(PANEL_CONTAINER, 'mt-20')}>
        <Reveal className="border-t border-ink/10 pt-12">
          <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
            <div className="max-w-2xl">
              <p className="text-sm font-bold tracking-[0.14em] text-primary uppercase">
                {t('landing.guides.eyebrow')}
              </p>
              <h3 className="mt-2 text-[clamp(1.6rem,3vw,2.25rem)] leading-tight font-extrabold tracking-[-0.03em] text-ink">
                {t('landing.guides.title')}
              </h3>
              <p className="mt-2 text-muted-foreground">{t('landing.guides.body')}</p>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <span className="mr-2 rounded-full bg-sun-soft px-3 py-1 text-sm font-semibold text-sun-soft-foreground">
                {t('landing.guides.soon')}
              </span>
              <PauseButton marquee={guides} />
              <ScrollButtons
                scroller={guides.scroller}
                previousLabel={t('landing.guides.previous')}
                nextLabel={t('landing.guides.next')}
              />
            </div>
          </div>
        </Reveal>
      </div>
      <MarqueeTrack marquee={guides} label={t('landing.guides.eyebrow')} className="mt-4">
        <GuideCards />
      </MarqueeTrack>
    </section>
  );
}
