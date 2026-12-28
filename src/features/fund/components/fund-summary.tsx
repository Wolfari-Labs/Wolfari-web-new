import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toaster';
import { cn } from '@/lib/utils';
import { useFailureToast, useWho, type People } from '../fund-helpers';
import { memberTotals, ratio, receivingAccount } from '../fund-model';
import type { ContributionRequest, Destination, Fund } from '../fund-repository';
import { useFundWrite } from '../queries';
import { Face, Money } from './fund-shared';
import styles from './fund.module.css';

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.card} data-slide="">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

/** What each member put in, over every contribution request. */
export function MemberSummary({
  requests,
  requestStatus,
  people,
}: {
  requests: ContributionRequest[];
  requestStatus: ReactNode;
  people: People;
}) {
  const { t } = useTranslation();
  const who = useWho(people);
  const totals = memberTotals(requests);
  const top = totals.reduce((max, item) => (item.paid > max ? item.paid : max), 0n);
  return (
    <Card title={t('fund.summary.members')}>
      {requestStatus ??
        (totals.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{t('fund.summary.noMembers')}</p>
        ) : (
          <ul>
            {totals.map((item) => (
              <li key={item.userId} className={styles.cat}>
                <Face userId={item.userId} people={people} />
                <div>
                  <p>
                    <span className="truncate">{who(item.userId)}</span>
                    <b>
                      <Money value={item.paid} />
                    </b>
                  </p>
                  <span className={styles.cb} aria-hidden="true">
                    <i
                      style={{
                        background: 'var(--success)',
                        transform: `scaleX(${ratio(item.paid, top)})`,
                      }}
                    />
                  </span>
                </div>
              </li>
            ))}
          </ul>
        ))}
    </Card>
  );
}

/** Who keeps the money and the account it goes to. */
export function HolderSummary({
  tripId,
  fund,
  destinations,
  destinationStatus,
  people,
  isHolder,
}: {
  tripId: string;
  fund: Fund;
  destinations: Destination[];
  destinationStatus: ReactNode;
  people: People;
  isHolder: boolean;
}) {
  const { t } = useTranslation();
  const who = useWho(people);
  const failed = useFailureToast();
  const confirmDestination = useFundWrite(tripId, (repo, current, destination: Destination) =>
    repo.confirmDestination(current, destination),
  );
  const destination = receivingAccount(destinations);
  return (
    <Card title={t('fund.summary.holder')}>
      <p className="mt-2 font-semibold">{who(fund.holder_user_id)}</p>
      {destinationStatus}
      {!destinationStatus && !destination && (
        <p className="mt-3 rounded-2xl bg-surface-muted p-3 text-sm text-muted-foreground">
          {t('fundAdvanced.destinations.noneActive')}
        </p>
      )}
      {!destinationStatus && destination && (
        <div className="mt-3 rounded-2xl bg-surface-muted p-3 text-sm">
          <p className="font-semibold break-all text-ink">
            {destination.destination_type === 'VIETQR'
              ? `${destination.bank_code ?? ''} · ${destination.account_number ?? '•••'}`
              : `MoMo · ${destination.momo_phone ?? '•••'}`}
          </p>
          {destination.account_name && (
            <p className="text-[13px] text-muted-foreground">{destination.account_name}</p>
          )}
          {destination.confirmed_by_holder_at ? (
            <p className={cn(styles.full, 'mt-1.5')}>
              <Check className="size-4" aria-hidden="true" />
              {t('fund.summary.destinationConfirmed')}
            </p>
          ) : (
            <div className="mt-2 grid gap-2">
              <p className="text-[13px] font-semibold text-warning">
                {t('fund.summary.destinationPending')}
              </p>
              {isHolder && (
                <Button
                  size="sm"
                  loading={confirmDestination.isPending}
                  onClick={() =>
                    void confirmDestination
                      .mutateAsync(destination)
                      .then(
                        () => toast({ title: t('fund.summary.destinationDone'), tone: 'success' }),
                        failed,
                      )
                  }
                >
                  {t('fund.summary.confirmDestination')}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
