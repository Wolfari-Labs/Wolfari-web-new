import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Wand2 } from 'lucide-react';
import { Clock3, MapPin } from '@/components/brand/icons';
import { useRepositories } from '@/app/repositories';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { isApiError } from '@/lib/api/client';
import { cn } from '@/lib/utils';
import {
  draftActivity,
  draftPlan,
  PACE_SLOTS,
  type DraftStop,
  type Pace,
} from '../auto-plan-model';
import { formatPlanDay } from '../format';
import type { Plan } from '../plan-repository';
import { planKeys } from '../queries';
import { PlaneProgress } from '@/components/brand/motion';

const PACES: Pace[] = ['relaxed', 'balanced', 'packed'];

/**
 * Drafts the itinerary from the places the group picked and adds the visits the user keeps.
 * Shown to Plan editors when the `aiPlanner` flag is on. Each visit is its own Plan write,
 * chained on the version the previous one returned.
 */
export function AutoPlanButton({
  tripId,
  plan,
  dates,
  timeZone,
}: {
  tripId: string;
  plan: Plan;
  dates: string[];
  timeZone: string;
}) {
  const { t, i18n } = useTranslation();
  const { plan: repository } = useRepositories();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [pace, setPace] = useState<Pace>('balanced');
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const draft = draftPlan(plan, dates, timeZone, pace);
  const chosen = draft.filter((stop) => !skipped.has(stop.key));

  const add = useMutation({
    mutationFn: async (stops: DraftStop[]) => {
      let version = plan.plan_version;
      let position = plan.activities.length;
      for (const stop of stops) {
        const created = await repository.createActivity(
          tripId,
          version,
          draftActivity(stop, timeZone, t('autoPlan.visit', { place: stop.name }), position++),
        );
        version = created.plan_version;
      }
      return stops.length;
    },
    onSuccess: (count) => {
      toast({ title: t('autoPlan.added', { count }), tone: 'success' });
      setOpen(false);
    },
    onError: (error) => {
      if (isApiError(error) && error.status === 409)
        queryClient.setQueryData(planKeys.writeConflict(tripId), true);
      toast({ title: t(errorMessageKey(error)), tone: 'error' });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: planKeys.plan(tripId) }),
  });

  const byDay = new Map<string, DraftStop[]>();
  for (const stop of draft) byDay.set(stop.date, [...(byDay.get(stop.date) ?? []), stop]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setSkipped(new Set());
      }}
    >
      <DialogTrigger asChild>
        <button
          type="button"
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-sm font-semibold text-ink hover:bg-surface-muted"
        >
          <Wand2 className="size-4 text-primary" aria-hidden="true" />
          {t('autoPlan.open')}
        </button>
      </DialogTrigger>
      <DialogContent
        title={t('autoPlan.title')}
        description={t('autoPlan.description')}
        className="sm:w-[min(94vw,36rem)]"
      >
        <div className="grid gap-4">
          <div role="radiogroup" aria-label={t('autoPlan.pace')} className="grid grid-cols-3 gap-2">
            {PACES.map((item) => (
              <button
                key={item}
                type="button"
                role="radio"
                aria-checked={pace === item}
                onClick={() => {
                  setPace(item);
                  setSkipped(new Set());
                }}
                className={cn(
                  'grid gap-0.5 rounded-2xl border border-border px-3 py-2.5 text-left hover:bg-surface-muted',
                  pace === item && 'border-primary/60 bg-primary-soft/50',
                )}
              >
                <span className="text-sm font-bold text-ink">{t(`autoPlan.paces.${item}`)}</span>
                <span className="text-xs text-muted-foreground">
                  {t('autoPlan.perDay', { count: PACE_SLOTS[item].length })}
                </span>
              </button>
            ))}
          </div>

          {draft.length === 0 ? (
            <p className="rounded-2xl bg-surface-muted px-4 py-6 text-center text-sm text-muted-foreground">
              {plan.selected_locations.length === 0
                ? t('autoPlan.noPlaces')
                : t('autoPlan.allPlanned')}
            </p>
          ) : (
            <div className="grid max-h-[50vh] gap-3 overflow-y-auto pr-1">
              {[...byDay].map(([date, stops]) => (
                <fieldset key={date} className="grid gap-1.5">
                  <legend className="mb-1 text-xs font-bold tracking-wide text-muted-foreground uppercase">
                    {t('autoPlan.day', {
                      day: dates.indexOf(date) + 1,
                      date: formatPlanDay(date, i18n.language),
                    })}
                  </legend>
                  {stops.map((stop) => (
                    <label
                      key={stop.key}
                      className="flex items-center gap-3 rounded-xl border border-border px-3 py-2.5 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={!skipped.has(stop.key)}
                        onChange={() =>
                          setSkipped((current) => {
                            const next = new Set(current);
                            if (next.has(stop.key)) next.delete(stop.key);
                            else next.add(stop.key);
                            return next;
                          })
                        }
                        className="size-4 accent-primary"
                      />
                      <span className="inline-flex w-14 items-center gap-1 text-xs font-bold text-muted-foreground tabular-nums">
                        <Clock3 className="size-3" aria-hidden="true" />
                        {stop.time}
                      </span>
                      <span className="inline-flex min-w-0 flex-1 items-center gap-1 font-semibold text-ink">
                        <MapPin className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                        <span className="truncate">{stop.name}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>
          )}

          <p className="text-xs text-muted-foreground">{t('autoPlan.note')}</p>
          {add.isPending && <PlaneProgress className="mx-auto max-w-xs" />}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {draft.length ? t('common.cancel') : t('common.close')}
            </Button>
            {/* Nothing to add: closing is the only thing left to do. */}
            {draft.length > 0 && (
              <Button disabled={!chosen.length || add.isPending} onClick={() => add.mutate(chosen)}>
                {add.isPending ? t('autoPlan.adding') : t('autoPlan.add', { count: chosen.length })}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
