import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Backpack, CheckCircle2, Shirt } from '@/components/brand/icons';
import { Skeleton } from '@/components/ui/card';
import { SuggestionsButton } from '@/features/plan/components/suggestions-dialog';
import { tripDates } from '@/features/plan/itinerary-model';
import type { Plan } from '@/features/plan/plan-repository';
import { preparationItems, type PreparationItem } from '../preparation-model';
import type { Trip } from '../trips-repository';
import { OverviewCard } from './overview-card';
import styles from './trip-overview.module.css';

/**
 * Before the trip: your packing and the group's dress code, each beside the server's ideas for it.
 * The other steps of the model already have their own place: the days planned in the progress
 * card, the forecast in the day bar.
 */
export function TripPreparation({
  trip,
  plan,
  loading,
}: {
  trip: Trip;
  plan: Plan | undefined;
  loading: boolean;
}) {
  const { t } = useTranslation();
  if (loading || !plan)
    return <Skeleton className="h-48 rounded-[22px]" aria-label={t('common.loading')} />;

  const line = ({ step, values }: PreparationItem) =>
    step === 'dress'
      ? values.count
        ? t('prepare.dress', { count: values.count })
        : t('prepare.dressNone')
      : values.items === 0
        ? t('prepare.packingNone')
        : values.total === 0
          ? t('prepare.packingNoneMine')
          : t('prepare.packing', { packed: values.packed, total: values.total });

  return (
    <OverviewCard title={t('prepare.title')} className={styles.grows}>
      <ul className={styles.prepare}>
        {preparationItems(trip, plan).map((item) => {
          if (item.step !== 'packing' && item.step !== 'dress') return null;
          const packing = item.step === 'packing';
          const Icon = packing ? Backpack : Shirt;
          return (
            <li key={item.step}>
              <Link to={`../${item.to}`} relative="path">
                <Icon aria-hidden="true" />
                <span className="grid min-w-0">
                  <span className="flex items-center gap-1.5 text-[15px] font-bold text-ink">
                    {t(`prepare.steps.${item.step}`)}
                    {item.done && (
                      <>
                        <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
                        <span className="sr-only">{t('prepare.doneLabel')}</span>
                      </>
                    )}
                  </span>
                  <span className="text-[13px] text-muted-foreground">{line(item)}</span>
                </span>
              </Link>
              <SuggestionsButton
                compact
                tripId={trip.id}
                kind={packing ? 'PACKING' : 'DRESS_CODE'}
                plan={plan}
                dates={tripDates(trip)}
                canWrite={
                  plan.permissions.can_edit &&
                  (packing ? plan.capabilities.packing_write : plan.capabilities.dress_codes_write)
                }
              />
            </li>
          );
        })}
      </ul>
    </OverviewCard>
  );
}
