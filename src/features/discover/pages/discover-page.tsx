import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Leaf, Plus, Sun } from 'lucide-react';
import { CalendarRange, Compass, MapPin, Wallet } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Photo } from '@/features/landing/media';
import { CreateTripDialog } from '@/features/trips/components/create-trip-dialog';
import { formatCompactVnd } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  formatSeason,
  IDEAS,
  inSeason,
  sortForMonth,
  THEMES,
  type Theme,
  type TripIdea,
} from '../ideas';

const CHIP =
  'h-9 rounded-full border border-border px-3.5 text-sm font-semibold text-muted-foreground hover:text-foreground';
const CHIP_ON = 'border-primary/50 bg-primary-soft text-primary-soft-foreground';

function IdeaCard({
  idea,
  month,
  onPlan,
}: {
  idea: TripIdea;
  month: number;
  onPlan: (idea: TripIdea) => void;
}) {
  const { t, i18n } = useTranslation();
  const name = t(`discover.items.${idea.id}.name`);
  const highlights = t(`discover.items.${idea.id}.highlights`, { returnObjects: true });
  return (
    <li className="flex flex-col overflow-hidden rounded-[22px] border border-border bg-surface">
      <div className="relative aspect-[16/10]">
        <Photo
          name={idea.image}
          sizes="(min-width: 1280px) 30vw, (min-width: 640px) 45vw, 92vw"
          className="absolute inset-0 size-full"
        />
        <span className="absolute top-3 left-3 rounded-full bg-black/45 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur">
          {t(`discover.themes.${idea.theme}`)}
        </span>
        {inSeason(idea, month) && (
          <span className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-xs font-bold text-success">
            <Leaf className="size-3.5" aria-hidden="true" />
            {t('discover.inSeason')}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight text-ink">{name}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t(`discover.items.${idea.id}.blurb`)}
          </p>
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs font-semibold text-ink">
          <li className="inline-flex items-center gap-1.5">
            <CalendarRange className="size-3.5 text-primary" aria-hidden="true" />
            {t('discover.days', { count: idea.days })}
          </li>
          <li className="inline-flex items-center gap-1.5">
            <Wallet className="size-3.5 text-primary" aria-hidden="true" />
            {t('discover.cost', {
              amount: formatCompactVnd(String(idea.costPerPerson), i18n.language),
            })}
          </li>
          <li className="inline-flex items-center gap-1.5">
            <Sun className="size-3.5 text-primary" aria-hidden="true" />
            {t('discover.season', { months: formatSeason(idea.bestMonths, i18n.language) })}
          </li>
        </ul>
        <div>
          <h3 className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
            {t('discover.highlightsLabel')}
          </h3>
          <ul className="mt-1.5 grid gap-1 text-sm text-ink">
            {highlights.map((place) => (
              <li key={place} className="flex items-center gap-2">
                <MapPin className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                {place}
              </li>
            ))}
          </ul>
        </div>
        <Button
          className="mt-auto rounded-xl"
          aria-label={t('discover.planLabel', { place: name })}
          onClick={() => onPlan(idea)}
        >
          <Plus aria-hidden="true" />
          {t('discover.plan')}
        </Button>
      </div>
    </li>
  );
}

/**
 * Trip ideas to start from, behind the `discover` flag. The list is fixed content (there is no
 * destination catalogue on the backend); planning one opens the usual new-trip dialog with the
 * name and place filled in, and the trip itself is created through the trips API as always.
 */
export function DiscoverPage() {
  const { t, i18n } = useTranslation();
  const [theme, setTheme] = useState<Theme | 'all'>('all');
  const [seasonOnly, setSeasonOnly] = useState(false);
  const [picked, setPicked] = useState<TripIdea | null>(null);
  const month = new Date().getMonth() + 1;
  const shown = sortForMonth(IDEAS, month).filter(
    (idea) => (theme === 'all' || idea.theme === theme) && (!seasonOnly || inSeason(idea, month)),
  );
  const pickedName = picked ? t(`discover.items.${picked.id}.name`) : '';

  return (
    <div className="mx-auto w-full max-w-[1680px] px-4 pt-6 pb-16 sm:px-6 sm:pt-8 lg:px-10">
      <header className="mb-6 flex flex-wrap items-center gap-3">
        <span className="grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary">
          <Compass className="size-6" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-[28px] leading-tight font-extrabold tracking-[-0.03em] text-ink">
            {t('discover.title')}
          </h1>
          <p className="text-sm text-muted-foreground">{t('discover.intro')}</p>
        </div>
      </header>

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div
          role="radiogroup"
          aria-label={t('discover.themesLabel')}
          className="flex flex-wrap gap-1.5"
        >
          {(['all', ...THEMES] as const).map((item) => (
            <button
              key={item}
              type="button"
              role="radio"
              aria-checked={theme === item}
              onClick={() => setTheme(item)}
              className={cn(CHIP, theme === item && CHIP_ON)}
            >
              {t(`discover.themes.${item}`)}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-pressed={seasonOnly}
          onClick={() => setSeasonOnly((current) => !current)}
          className={cn(CHIP, 'inline-flex items-center gap-1.5', seasonOnly && CHIP_ON)}
        >
          <Leaf className="size-4" aria-hidden="true" />
          {t('discover.seasonOnly', { month: formatSeason([month], i18n.language) })}
        </button>
      </div>

      {shown.length === 0 ? (
        <p className="rounded-2xl bg-surface-muted px-4 py-10 text-center text-sm text-muted-foreground">
          {t('discover.empty')}
        </p>
      ) : (
        <ul
          aria-label={t('discover.listLabel')}
          className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3"
        >
          {shown.map((idea) => (
            <IdeaCard key={idea.id} idea={idea} month={month} onPlan={setPicked} />
          ))}
        </ul>
      )}
      <p className="mt-6 text-xs text-muted-foreground">{t('discover.note')}</p>

      {picked && (
        <CreateTripDialog
          key={picked.id}
          defaultOpen
          initialName={t('discover.tripName', { place: pickedName, days: picked.days })}
          initialDestinations={[pickedName]}
          onClosed={() => setPicked(null)}
        />
      )}
    </div>
  );
}
