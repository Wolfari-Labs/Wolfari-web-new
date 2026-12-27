import { useTranslation } from 'react-i18next';
import { AlertTriangle } from '@/components/brand/icons';
import { BouncingDots } from '@/components/brand/motion';
import { Button } from '@/components/ui/button';
import { Dialog, DialogActions, DialogContent } from '@/components/ui/dialog';
import type { Plan } from '../plan-repository';
import type { Page } from './api';

type Clash = Page['warnings'][number];
export type Prompt =
  { kind: 'checking' } | { kind: 'unavailable' } | { kind: 'clashes'; clashes: Clash[] };

/** Enough to see what is wrong; the itinerary itself lists the rest. */
const SHOWN = 4;

/** "These two times do not fit": save anyway, or go back to the form. */
export function SaveCheckDialog({
  prompt,
  plan,
  finish,
}: {
  prompt: Prompt;
  plan: Plan;
  finish: (ok: boolean) => void;
}) {
  const { t } = useTranslation();
  const nameOf = (id: string | undefined) => {
    const title = plan.activities.find((activity) => activity.id === id)?.title;
    return title ? `“${title}”` : t('planner.save.newVisit');
  };
  const words = ({ reason, activity_ids: ids, missing_ms: missing }: Clash) => {
    const pair = { first: nameOf(ids[0]), second: nameOf(ids[1]) };
    if (reason === 'OVERLAP') return t('planner.save.overlap', pair);
    return missing
      ? t('planner.save.travelMissing', { ...pair, minutes: Math.ceil(missing / 60_000) })
      : t('planner.save.travel', pair);
  };
  return (
    <Dialog open onOpenChange={(open) => !open && finish(false)}>
      <DialogContent title={t('planner.save.title')}>
        <div className="mb-5 text-[15px] leading-relaxed" aria-live="polite">
          {prompt.kind === 'checking' ? (
            <p role="status" className="flex items-center gap-3">
              <BouncingDots />
              {t('planner.save.checking')}
            </p>
          ) : prompt.kind === 'unavailable' ? (
            <p role="alert">{t('planner.save.unavailable')}</p>
          ) : (
            <>
              <p>{t('planner.save.found', { count: prompt.clashes.length })}</p>
              <ul className="mt-3 grid gap-2">
                {prompt.clashes.slice(0, SHOWN).map((clash, index) => (
                  <li key={index} className="flex items-start gap-2.5 font-medium text-ink">
                    <AlertTriangle className="mt-1 size-4 shrink-0" aria-hidden="true" />
                    {words(clash)}
                  </li>
                ))}
              </ul>
              {prompt.clashes.length > SHOWN && (
                <p className="mt-2 text-muted-foreground">
                  {t('planner.save.more', { count: prompt.clashes.length - SHOWN })}
                </p>
              )}
            </>
          )}
        </div>
        <DialogActions>
          <Button variant="ghost" onClick={() => finish(false)}>
            {t('planner.save.back')}
          </Button>
          {prompt.kind !== 'checking' && (
            <Button onClick={() => finish(true)}>{t('planner.save.save')}</Button>
          )}
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
