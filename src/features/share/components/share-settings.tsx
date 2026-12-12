import { useTranslation } from 'react-i18next';
import { Check, ExternalLink, Link2Off, X } from 'lucide-react';
import { Info, RefreshCw, Share2 } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { errorMessageKey, ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { CopyField } from '@/features/crew/components/crew-dialogs';
import type { Trip } from '@/features/trips/trips-repository';
import { formatShortDate } from '@/lib/format';
import { useShareLink, useShareWrites } from '../queries';
import { shareUrl } from '../share-repository';

/** The Owner's public link for a trip: make it, copy it, refresh what it shows, or turn it off. */
export function ShareSettings({ trip }: { trip: Trip }) {
  const { t, i18n } = useTranslation();
  const link = useShareLink(trip.id);
  const { publish, revoke } = useShareWrites(trip.id);
  const fail = (error: unknown) => toast({ title: t(errorMessageKey(error)), tone: 'error' });
  const shared = t('share.shared', { returnObjects: true });
  const kept = t('share.kept', { returnObjects: true });

  if (link.isPending) return <Skeleton className="h-40 rounded-2xl" />;
  if (link.isError) return <ErrorState error={link.error} onRetry={() => void link.refetch()} />;

  return (
    <div className="grid grid-cols-1 gap-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-border p-4">
          <p className="text-sm font-bold text-ink">{t('share.sharedTitle')}</p>
          <ul className="mt-2 grid gap-1.5 text-sm text-ink">
            {shared.map((item) => (
              <li key={item} className="flex gap-2">
                <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl border border-border p-4">
          <p className="text-sm font-bold text-ink">{t('share.keptTitle')}</p>
          <ul className="mt-2 grid gap-1.5 text-sm text-ink">
            {kept.map((item) => (
              <li key={item} className="flex gap-2">
                <X className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {link.data ? (
        <div className="grid grid-cols-1 gap-3 rounded-2xl border border-primary/30 bg-primary-soft/30 p-4">
          <CopyField label={t('share.linkLabel')} value={shareUrl(link.data.share_id)} />
          <p className="text-xs text-muted-foreground">
            {t('share.updated', {
              date: formatShortDate(link.data.updated_at, trip.timezone, i18n.language),
            })}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="outline">
              <a href={shareUrl(link.data.share_id)} target="_blank" rel="noreferrer">
                <ExternalLink aria-hidden="true" />
                {t('share.open')}
              </a>
            </Button>
            <Button
              size="sm"
              variant="outline"
              loading={publish.isPending}
              onClick={() =>
                publish.mutate(undefined, {
                  onSuccess: () => toast({ title: t('share.refreshed'), tone: 'success' }),
                  onError: fail,
                })
              }
            >
              <RefreshCw aria-hidden="true" />
              {t('share.refresh')}
            </Button>
            <Button
              size="sm"
              variant="danger"
              loading={revoke.isPending}
              onClick={() =>
                revoke.mutate(undefined, {
                  onSuccess: () => toast({ title: t('share.revoked'), tone: 'success' }),
                  onError: fail,
                })
              }
            >
              <Link2Off aria-hidden="true" />
              {t('share.revoke')}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          className="w-fit rounded-xl"
          loading={publish.isPending}
          onClick={() =>
            publish.mutate(undefined, {
              onSuccess: () => toast({ title: t('share.created'), tone: 'success' }),
              onError: fail,
            })
          }
        >
          <Share2 aria-hidden="true" />
          {t('share.create')}
        </Button>
      )}

      <p className="flex gap-2 rounded-2xl bg-surface-muted px-4 py-3 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {t('share.localOnly')}
      </p>
    </div>
  );
}
