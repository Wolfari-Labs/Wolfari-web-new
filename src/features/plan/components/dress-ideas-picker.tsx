import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Lightbulb } from 'lucide-react';
import {
  DRESS_WEATHERS,
  dressIdeas,
  dressRegion,
  dressWeather,
  ideaText,
  type DressWeather,
} from '../dress-ideas';
import { localDate } from '../itinerary-model';
import type { DressScope, Plan } from '../plan-repository';

/**
 * Quick outfit ideas for the dress code form, from the region and month of travel and the kinds
 * of places planned. Worked out on this device; picking one only fills the form.
 */
export function DressIdeasPicker({
  trip,
  plan,
  scope,
  planDate,
  activityId,
  onPick,
}: {
  trip: { name: string; start_at: string; timezone: string };
  plan: Pick<Plan, 'activities' | 'selected_locations'>;
  scope: DressScope;
  planDate: string;
  activityId: string;
  onPick: (value: { label: string; description: string }) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [chosen, setChosen] = useState<DressWeather | null>(null);
  const places = [
    trip.name,
    ...plan.selected_locations.flatMap((place) => [place.name, place.address ?? '']),
  ];
  const latitudes = plan.selected_locations
    .map((place) => Number(place.latitude ?? Number.NaN))
    .filter(Number.isFinite);
  const latitude = latitudes.length
    ? latitudes.reduce((sum, value) => sum + value, 0) / latitudes.length
    : null;
  const day = scope === 'DAY' && planDate ? planDate : localDate(trip.start_at, trip.timezone);
  const guessed = dressWeather(dressRegion(places, latitude), Number(day.slice(5, 7)));
  const weather = chosen ?? guessed;
  // An activity's dress code is matched against that activity only; others use the whole plan.
  const activity = plan.activities.find((item) => item.id === activityId);
  const placeOf = (locationId: string | null) =>
    plan.selected_locations.find((place) => place.id === locationId)?.name ?? '';
  const texts =
    scope === 'ACTIVITY'
      ? activity
        ? [activity.title, placeOf(activity.selected_location_id)]
        : []
      : [...places, ...plan.activities.map((item) => item.title)];

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="grid gap-3 rounded-2xl border border-border bg-surface-muted/60 p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 id={`${id}-title`} className="flex items-center gap-1.5 text-sm font-bold text-ink">
          <Lightbulb className="size-4 text-sun" aria-hidden="true" />
          {t('planTools.ideas.title')}
        </h3>
        <label className="ml-auto flex items-center gap-2 text-xs font-semibold text-muted-foreground">
          {t('planTools.ideas.weatherLabel')}
          <select
            value={weather}
            onChange={(event) =>
              setChosen(DRESS_WEATHERS.find((value) => value === event.target.value) ?? null)
            }
            className="h-8 rounded-lg border border-border bg-surface px-2 text-xs text-ink focus:border-primary focus:outline-none"
          >
            {DRESS_WEATHERS.map((value) => (
              <option key={value} value={value}>
                {value === guessed
                  ? t('planTools.ideas.guessed', {
                      weather: t(`planTools.ideas.weather.${value}`),
                    })
                  : t(`planTools.ideas.weather.${value}`)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="-mt-1 text-xs text-muted-foreground">{t('planTools.ideas.hint')}</p>
      <ul className="grid gap-1.5 sm:grid-cols-2">
        {dressIdeas(weather, texts).map((idea) => {
          const text = ideaText(t, idea);
          return (
            <li key={idea.id}>
              <button
                type="button"
                onClick={() => onPick(text)}
                aria-label={t('planTools.ideas.use', { label: text.label })}
                className="flex w-full items-center gap-2.5 rounded-xl border border-border bg-surface p-2 text-left transition-colors hover:border-primary hover:bg-primary-soft/40"
              >
                <span className="flex shrink-0 -space-x-1.5" aria-hidden="true">
                  {idea.colors.map((color) => (
                    <span
                      key={color.id}
                      // The swatch is the garment colour itself (data), not a theme colour.
                      style={{ backgroundColor: color.hex }}
                      className="size-5 rounded-full border border-border ring-2 ring-surface"
                    />
                  ))}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-ink">
                    {text.label}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {idea.colors
                      .map((color) => t(`planTools.ideas.colors.${color.id}`))
                      .join(' · ')}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
