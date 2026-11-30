import { useTranslation } from 'react-i18next';
import { Sparkles } from 'lucide-react';
import { Photo, Reveal, ScrollRow, type ImageName } from '../media';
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

export function SectionHeading({
  eyebrow,
  lead,
  accent,
  body,
  align = 'left',
}: {
  eyebrow?: string;
  lead: string;
  accent?: string;
  body?: string;
  align?: 'left' | 'center';
}) {
  return (
    <div className={cn('max-w-3xl', align === 'center' && 'mx-auto text-center')}>
      {eyebrow && (
        <p className="text-sm font-bold tracking-[0.14em] text-primary uppercase">{eyebrow}</p>
      )}
      <h2 className="mt-3 text-[clamp(2.1rem,5vw,3.6rem)] leading-[1.02] font-extrabold tracking-[-0.035em] text-ink">
        {lead}
        {accent && (
          <span className="block font-serif font-normal tracking-[-0.01em] text-primary italic">
            {accent}
          </span>
        )}
      </h2>
      {body && <p className="mt-4 text-lg text-muted-foreground">{body}</p>}
    </div>
  );
}

export function Destinations() {
  const { t } = useTranslation();
  return (
    <section
      id="destinations"
      className="mx-2 scroll-mt-24 overflow-hidden rounded-[2.5rem] bg-cream pt-16 pb-6 sm:mx-4 sm:pt-20"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Reveal>
          <SectionHeading
            eyebrow={t('landing.destinations.eyebrow')}
            lead={t('landing.destinations.titleLead')}
            accent={t('landing.destinations.titleAccent')}
            body={t('landing.destinations.body')}
          />
        </Reveal>
      </div>
      <ScrollRow
        previousLabel={t('landing.destinations.previous')}
        nextLabel={t('landing.destinations.next')}
        className="mt-8"
      >
        {DESTINATIONS.map((id, index) => (
          <article
            key={id}
            className={cn(
              'group relative aspect-[3/4] w-[15.5rem] shrink-0 snap-start overflow-hidden rounded-[1.75rem] border-[6px] border-surface bg-surface shadow-pop transition-transform duration-300 hover:-translate-y-1 hover:rotate-0 sm:w-[17rem]',
              index % 2 ? 'rotate-[1.4deg]' : '-rotate-[1.4deg]',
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
              <p className="text-sm text-white/85">{t(`landing.destinations.items.${id}.blurb`)}</p>
              <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-[#9ff0d6]">
                <Sparkles className="size-4" aria-hidden="true" />
                {t('landing.destinations.pairedWith', {
                  place: t(`landing.destinations.items.${id}.pair`),
                })}
              </p>
            </div>
          </article>
        ))}
      </ScrollRow>
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 sm:px-6">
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

      <div className="mx-auto mt-16 max-w-6xl px-4 sm:px-6">
        <Reveal>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 className="text-2xl font-extrabold tracking-tight text-ink">
                {t('landing.guides.title')}
              </h3>
              <p className="mt-1 text-muted-foreground">{t('landing.guides.body')}</p>
            </div>
            <span className="rounded-full bg-sun-soft px-3 py-1 text-sm font-semibold text-sun-soft-foreground">
              {t('landing.guides.soon')}
            </span>
          </div>
        </Reveal>
      </div>
      <ScrollRow
        previousLabel={t('landing.destinations.previous')}
        nextLabel={t('landing.destinations.next')}
        className="mt-4"
      >
        {GUIDES.map(({ id, image }, index) => {
          const city = t(`landing.guides.items.${id}`);
          return (
            <article
              key={id}
              className={cn(
                'relative aspect-[3/4] w-[12.5rem] shrink-0 snap-start overflow-hidden rounded-[1.25rem] shadow-pop sm:w-[14rem]',
                index % 2 ? 'rotate-[1.8deg]' : '-rotate-[1.8deg]',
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
      </ScrollRow>
    </section>
  );
}
