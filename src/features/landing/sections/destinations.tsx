import { useTranslation } from 'react-i18next';
import { Sparkles } from 'lucide-react';
import { PANEL, PANEL_CONTAINER } from '@/components/layout/page-grid';
import { Photo, Reveal, ScrollButtons, ScrollTrack, useScroller, type ImageName } from '../media';
import { SectionHeading } from '../section-heading';
import { FRAME, STRAIGHTEN, tilt } from '../tilt';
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

export const DESTINATION_COUNT = DESTINATIONS.length;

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

export function Destinations() {
  const { t } = useTranslation();
  const places = useScroller();
  const guides = useScroller();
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
              <ScrollButtons
                scroller={places}
                previousLabel={t('landing.destinations.previous')}
                nextLabel={t('landing.destinations.next')}
              />
            }
          />
        </Reveal>
      </div>
      <ScrollTrack scroller={places} inPanel className="mt-8">
        {DESTINATIONS.map((id, index) => (
          <article
            key={id}
            className={cn(
              'group relative aspect-[3/4] w-[15.5rem] shrink-0 snap-start overflow-hidden rounded-[1.75rem] border-[6px] bg-surface sm:w-[17rem]',
              FRAME,
              STRAIGHTEN,
              tilt(index),
            )}
          >
            <Photo
              name={id}
              sizes="272px"
              className="absolute inset-0 size-full transition-transform duration-700 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 grid gap-1 p-5 text-white">
              <span className="w-fit rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-semibold backdrop-blur">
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
        ))}
      </ScrollTrack>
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
            <div className="ml-auto flex items-center gap-4">
              <span className="rounded-full bg-sun-soft px-3 py-1 text-sm font-semibold text-sun-soft-foreground">
                {t('landing.guides.soon')}
              </span>
              <ScrollButtons
                scroller={guides}
                previousLabel={t('landing.guides.previous')}
                nextLabel={t('landing.guides.next')}
              />
            </div>
          </div>
        </Reveal>
      </div>
      <ScrollTrack scroller={guides} inPanel className="mt-4 pb-4">
        {GUIDES.map(({ id, image }, index) => {
          const city = t(`landing.guides.items.${id}`);
          return (
            <article
              key={id}
              className={cn(
                'relative aspect-[3/4] w-[12.5rem] shrink-0 snap-start overflow-hidden rounded-[1.25rem] border-[5px] sm:w-[14rem]',
                FRAME,
                STRAIGHTEN,
                tilt(index + 1),
              )}
            >
              <Photo name={image} sizes="224px" className="absolute inset-0 size-full" />
              <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/75" />
              <div className="absolute inset-x-0 top-0 p-4 text-white">
                <p className="text-[0.6rem] font-bold tracking-[0.2em] uppercase opacity-85">
                  {t('landing.guides.issue')}
                </p>
                <h4 className="mt-1 font-serif text-[2.4rem] leading-[0.9] font-semibold tracking-tight uppercase">
                  {city}
                </h4>
              </div>
              <p className="absolute inset-x-0 bottom-0 p-4 text-sm leading-snug font-bold text-white">
                {t('landing.guides.cover', { city })}
              </p>
            </article>
          );
        })}
      </ScrollTrack>
    </section>
  );
}
