import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Loader2, Plus, Sparkles } from 'lucide-react';
import { Info } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { EmptyState, errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { isApiError } from '@/lib/api/client';
import { formatPlanDay } from '../format';
import type { Plan } from '../plan-repository';
import { useApplySuggestions, useIgnoreSuggestions, usePreviewSuggestions } from '../queries';
import { canAdd, type SuggestionItem, type SuggestionKind } from '../suggestions-model';

const KNOWN_WARNINGS = [
  'WEATHER_UNAVAILABLE',
  'DAY_LOCATION_UNKNOWN',
  'FORECAST_OUT_OF_RANGE',
  'ALREADY_IN_PLAN',
  'MANUAL_DRESS_CODE',
  'ACTIVITY_REMOVED',
] as const;
type KnownWarning = (typeof KNOWN_WARNINGS)[number];
const known = (warning: string): warning is KnownWarning =>
  (KNOWN_WARNINGS as readonly string[]).includes(warning);

/**
 * Packing or dress code suggestions from the server, for the whole trip or one day, each with its
 * reason. Any member can look; Plan editors add one item with one click (or all at once). Adding
 * saves the item as a normal packing item or activity dress code, marked as a suggestion.
 */
export function SuggestionsButton({
  tripId,
  kind,
  plan,
  dates,
  canWrite,
  compact = false,
}: {
  tripId: string;
  kind: SuggestionKind;
  plan: Plan;
  /** Every trip day. */
  dates: string[];
  /** This member may add suggestions (Plan editor, and the server offers the writer). */
  canWrite: boolean;
  /** A small button of words only, for the end of a row. */
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState('');
  const preview = usePreviewSuggestions(tripId);
  const copy = kind === 'PACKING' ? 'packing' : 'dress';

  function refresh(day: string) {
    setDate(day);
    preview.mutate({ kind, date: day || null });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // Ask when the dialog opens; later only on request or after adding.
        if (next) refresh('');
        else preview.reset();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size={compact ? 'sm' : 'md'}>
          {!compact && <Sparkles aria-hidden="true" />}
          {t(`planTools.suggest.${copy}.open`)}
        </Button>
      </DialogTrigger>
      <DialogContent
        title={t(`planTools.suggest.${copy}.title`)}
        description={t('planTools.suggest.description')}
        className="sm:w-[min(94vw,36rem)]"
      >
        <SuggestionsPanel
          tripId={tripId}
          kind={kind}
          plan={plan}
          dates={dates}
          canWrite={canWrite}
          date={date}
          preview={preview}
          onRefresh={refresh}
          onClose={() => {
            setOpen(false);
            preview.reset();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function SuggestionsPanel({
  tripId,
  kind,
  plan,
  dates,
  canWrite,
  date,
  preview,
  onRefresh,
  onClose,
}: {
  tripId: string;
  kind: SuggestionKind;
  plan: Plan;
  dates: string[];
  canWrite: boolean;
  /** The day asked about ('' for the whole trip). */
  date: string;
  preview: ReturnType<typeof usePreviewSuggestions>;
  onRefresh: (date: string) => void;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const apply = useApplySuggestions(tripId);
  const ignore = useIgnoreSuggestions(tripId);
  const [adding, setAdding] = useState<string[]>([]);
  const result = preview.data;
  const activities = new Map(plan.activities.map((activity) => [activity.id, activity]));
  const refresh = () => onRefresh(date);

  const fresh = result?.status === 'PREVIEWED' && result.basePlanVersion === plan.plan_version;
  const addable = fresh && result.canApply && canWrite;
  const open = (result?.items ?? []).filter((item) => canAdd(item) && !item.condition);

  function add(items: SuggestionItem[]) {
    if (
      !addable ||
      !result ||
      !items.length ||
      apply.isPending ||
      items.some((item) => !canAdd(item))
    )
      return;
    const ids = items.map((item) => item.id);
    setAdding(ids);
    apply.mutate(
      { id: result.id, itemIds: ids },
      {
        onSuccess: (done) => {
          const created = done.applied?.created ?? ids.length;
          const skipped = done.applied?.skipped ?? 0;
          toast({
            title:
              items.length === 1 && created === 1
                ? t('planTools.suggest.addedOne', { title: items[0]?.title ?? '' })
                : t('planTools.suggest.added', { count: created }),
            description: skipped ? t('planTools.suggest.skipped', { count: skipped }) : undefined,
            tone: 'success',
          });
        },
        onError: (error) => {
          // An expired preview or a changed Plan: a fresh preview is asked for below.
          if (!isApiError(error) || error.status !== 409)
            toast({ title: t(errorMessageKey(error)), tone: 'error' });
        },
        // The preview is used up (or stale) either way: ask again so the list stays current.
        onSettled: () => {
          setAdding([]);
          refresh();
        },
      },
    );
  }

  const context = (item: SuggestionItem) => {
    const activity = item.activityId ? activities.get(item.activityId) : undefined;
    const day = item.date ? dates.indexOf(item.date) : -1;
    return [
      day >= 0
        ? `${t('tripMap.dayNumber', { number: day + 1 })} · ${formatPlanDay(item.date ?? '', i18n.language)}`
        : null,
      activity?.title ?? null,
      item.quantity && item.quantity !== '1'
        ? t('planTools.suggest.quantity', { quantity: item.quantity })
        : null,
    ]
      .filter(Boolean)
      .join(' · ');
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid min-w-0 flex-1 gap-1 text-sm font-semibold text-foreground">
          {t('planTools.suggest.scope')}
          <select
            value={date}
            onChange={(event) => onRefresh(event.target.value)}
            className="h-11 rounded-md border border-input bg-surface px-3 text-base font-normal focus-visible:border-primary focus-visible:outline-none"
          >
            <option value="">{t('planTools.suggest.wholeTrip')}</option>
            {dates.map((day, index) => (
              <option key={day} value={day}>
                {t('tripMap.dayNumber', { number: index + 1 })} ·{' '}
                {formatPlanDay(day, i18n.language)}
              </option>
            ))}
          </select>
        </label>
        {addable && open.length > 1 && (
          <Button
            loading={apply.isPending && adding.length > 1}
            disabled={apply.isPending}
            onClick={() => add(open)}
          >
            {t('planTools.suggest.addAll', { count: open.length })}
          </Button>
        )}
      </div>

      {preview.isPending ? (
        <p role="status" className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          {t('planTools.suggest.loading')}
        </p>
      ) : preview.isError ? (
        <div role="alert" className="grid justify-items-start gap-2 py-4 text-sm">
          <p className="text-danger">{t(errorMessageKey(preview.error))}</p>
          <Button variant="outline" size="sm" onClick={refresh}>
            {t('common.retry')}
          </Button>
        </div>
      ) : result ? (
        <>
          {result.warnings.map((warning) => (
            <p
              key={warning}
              className="flex items-start gap-2 rounded-xl bg-info-soft px-3 py-2 text-xs text-info"
            >
              <Info className="mt-px size-3.5 shrink-0" aria-hidden="true" />
              {known(warning)
                ? t(`planTools.suggest.warnings.${warning}`)
                : t('planTools.suggest.warnings.other')}
            </p>
          ))}
          {!fresh && result.status === 'PREVIEWED' && (
            <p
              role="status"
              className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"
            >
              {t('planTools.suggest.stale')}
              <Button variant="outline" size="sm" onClick={refresh}>
                {t('planTools.suggest.refresh')}
              </Button>
            </p>
          )}
          {result.items.length === 0 ? (
            <EmptyState
              scene="ideas"
              titleAs="p"
              title={t(`planTools.suggest.${kind === 'PACKING' ? 'packing' : 'dress'}.empty`)}
            />
          ) : (
            <ul aria-label={t('planTools.suggest.list')} className="grid gap-2">
              {result.items.map((item) => {
                const usable = canAdd(item);
                const line = context(item);
                return (
                  <li
                    key={item.id}
                    className="flex items-start gap-3 rounded-xl border border-border bg-surface p-3"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold text-ink">{item.title}</span>
                      {line && <span className="block text-xs text-muted-foreground">{line}</span>}
                      {item.description && (
                        <span className="mt-1 block text-xs text-ink">{item.description}</span>
                      )}
                      {item.condition && (
                        <span className="mt-1 block text-xs font-medium text-warning">
                          {item.condition}
                        </span>
                      )}
                      {item.reasons.map((reason) => (
                        <span key={reason} className="mt-1 block text-xs text-muted-foreground">
                          {reason}
                        </span>
                      ))}
                      {item.warnings.map((warning) => (
                        <span key={warning} className="mt-1 block text-xs font-medium text-warning">
                          {known(warning)
                            ? t(`planTools.suggest.warnings.${warning}`)
                            : t('planTools.suggest.warnings.other')}
                        </span>
                      ))}
                    </span>
                    {addable &&
                      (usable ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={apply.isPending && adding.includes(item.id)}
                          disabled={apply.isPending}
                          aria-label={t('planTools.suggest.add', { title: item.title })}
                          onClick={() => add([item])}
                        >
                          <Plus aria-hidden="true" />
                          {t('planTools.suggest.addShort')}
                        </Button>
                      ) : (
                        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-muted-foreground">
                          <Check className="size-3.5" aria-hidden="true" />
                          {t('planTools.suggest.have')}
                        </span>
                      ))}
                  </li>
                );
              })}
            </ul>
          )}
          {!canWrite && (
            <p className="text-sm text-muted-foreground">{t('planTools.suggest.readOnly')}</p>
          )}
          {result.sources.some(
            (source) => source.credits.length || source.isMock || source.stale,
          ) && (
            <p className="text-[11px] text-muted-foreground">
              {t('planTools.suggest.sources')}{' '}
              {result.sources
                .flatMap((source) => source.credits)
                .map((credit, index) => (
                  <span key={credit.url}>
                    {index > 0 && ' · '}
                    <a
                      href={credit.url}
                      target="_blank"
                      rel="noreferrer"
                      className="underline underline-offset-2 hover:text-foreground"
                    >
                      {credit.text}
                    </a>
                  </span>
                ))}
              {result.sources.some((source) => source.isMock) && (
                <> {t('planTools.suggest.mock')}</>
              )}
              {result.sources.some((source) => source.stale) && (
                <> {t('planTools.suggest.staleWeather')}</>
              )}
            </p>
          )}
        </>
      ) : null}

      <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
        {result?.status === 'PREVIEWED' && (
          <Button
            variant="ghost"
            loading={ignore.isPending}
            onClick={() => ignore.mutate(result.id, { onSettled: onClose })}
          >
            {t('planTools.suggest.ignore')}
          </Button>
        )}
        <Button variant="outline" onClick={onClose}>
          {t('planTools.suggest.done')}
        </Button>
      </div>
    </div>
  );
}
