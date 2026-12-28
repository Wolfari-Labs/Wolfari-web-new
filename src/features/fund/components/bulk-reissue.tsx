import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { toast } from '@/components/ui/toaster';
import { cn } from '@/lib/utils';
import { fundError, type People } from '../fund-helpers';
import type { Contribution } from '../fund-repository';
import { useReissueMany, type ReissueResult } from '../queries';
import { DialogAlert } from './advanced-shared';
import { Money, Person } from './fund-shared';

/**
 * After a change of Holder the Owner gives everyone who has not paid a new code in one go. The list
 * is the one that was on screen when the dialog opened: nobody is added to it behind the reader's
 * back, and whoever changed since is skipped.
 */
export function BulkReissue({
  tripId,
  candidates,
  people,
}: {
  tripId: string;
  candidates: Contribution[];
  people: People;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Contribution[]>([]);
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState('');
  const [results, setResults] = useState<ReissueResult[] | null>(null);
  const reissue = useReissueMany(tripId);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const chosen = rows.filter((row) => !skipped.has(row.id));
  const done = results?.filter((item) => item.state === 'done').length ?? 0;
  const failure = results?.find((item) => item.state === 'failed');

  const change = (next: boolean) => {
    // Closing half way would hide which codes were already replaced.
    if (reissue.isPending) return;
    setOpen(next);
    if (!next) return;
    setRows(candidates);
    setSkipped(new Set());
    setReason('');
    setResults(null);
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (reissue.isPending || chosen.length === 0 || !reason.trim()) return;
    const outcome = await reissue.mutateAsync({ rows: chosen, reason: reason.trim() });
    setResults(outcome);
    if (here.current) return;
    const sent = outcome.filter((item) => item.state === 'done').length;
    toast({
      title: t('fundAdvanced.bulk.summary', { done: sent, total: outcome.length }),
      tone: sent === outcome.length ? 'success' : 'warning',
    });
  }

  if (candidates.length === 0 && !open) return null;
  return (
    <Dialog open={open} onOpenChange={change}>
      {candidates.length > 0 && (
        <DialogTrigger asChild>
          <Button variant="secondary" className="max-w-full whitespace-normal">
            {t('fundAdvanced.bulk.open')}
          </Button>
        </DialogTrigger>
      )}
      <DialogContent
        variant="card"
        title={t('fundAdvanced.bulk.title')}
        description={t('fundAdvanced.bulk.body')}
        closeDisabled={reissue.isPending}
      >
        {results ? (
          <div className="grid gap-3">
            <p role="status" className="font-semibold text-ink">
              {t('fundAdvanced.bulk.summary', { done, total: results.length })}
            </p>
            {results.some((item) => item.state === 'unsent') && (
              <DialogAlert>{t('fundAdvanced.bulk.stopped')}</DialogAlert>
            )}
            <ul aria-label={t('fundAdvanced.bulk.results')} className="grid gap-2 text-sm">
              {results.map(({ contribution, state, error }) => (
                <li key={contribution.id} className="rounded-xl bg-surface-muted px-3 py-2">
                  <Person userId={contribution.member_user_id} people={people} size="xs" />
                  <p
                    className={cn(
                      'mt-0.5 text-[13px]',
                      state === 'done'
                        ? 'text-success'
                        : state === 'failed'
                          ? 'text-danger'
                          : 'text-muted-foreground',
                    )}
                  >
                    {state === 'failed'
                      ? t('fundAdvanced.bulk.state.failed', { reason: t(fundError(error)) })
                      : t(`fundAdvanced.bulk.state.${state}`)}
                  </p>
                </li>
              ))}
            </ul>
            <Button variant={failure ? 'outline' : 'primary'} onClick={() => change(false)}>
              {t('common.close')}
            </Button>
          </div>
        ) : (
          <form className="grid gap-4" onSubmit={(event) => void submit(event)} noValidate>
            <p className="rounded-xl bg-warning-soft px-3 py-2 text-sm">
              {t('fundAdvanced.bulk.warning')}
            </p>
            <fieldset disabled={reissue.isPending}>
              <legend className="mb-1.5 text-sm font-semibold">
                {t('fundAdvanced.bulk.people')}
              </legend>
              <ul className="grid gap-1 rounded-xl border border-border p-1.5">
                {rows.map((row) => (
                  <li key={row.id}>
                    <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-sm hover:bg-surface-muted">
                      <input
                        type="checkbox"
                        checked={!skipped.has(row.id)}
                        onChange={(event) =>
                          setSkipped((current) => {
                            const next = new Set(current);
                            if (event.target.checked) next.delete(row.id);
                            else next.add(row.id);
                            return next;
                          })
                        }
                        className="size-4 shrink-0 accent-primary"
                      />
                      <span className="min-w-0 flex-1 truncate font-medium">
                        {people.name(row.member_user_id)}
                      </span>
                      <Money
                        value={row.amount}
                        className="text-xs font-bold text-muted-foreground"
                      />
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
            <Field label={t('fundAdvanced.bulk.reason')}>
              {(control) => (
                <Input
                  {...control}
                  value={reason}
                  maxLength={1024}
                  disabled={reissue.isPending}
                  onChange={(event) => setReason(event.target.value)}
                />
              )}
            </Field>
            <Button
              type="submit"
              loading={reissue.isPending}
              disabled={chosen.length === 0 || !reason.trim()}
            >
              {t('fundAdvanced.bulk.submit')}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
