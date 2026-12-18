import { useTranslation } from 'react-i18next';
import { ExternalLink, SearchCheck } from 'lucide-react';
import { RefreshCw } from '@/components/brand/icons';
import { Button, buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/states';
import { isApiError } from '@/lib/api/client';
import { cn } from '@/lib/utils';
import { PAYMENT_TONE, formatWhen, isTerminalPayment, paymentLinkOpen } from '../advanced-model';
import { usePaymentAttempt } from '../queries';
import { ActionButton } from './advanced-shared';
import { Money, StatusChip } from './fund-shared';

/**
 * What the server says about one online payment. The status only ever comes from the attempt the
 * server returns, never from the payOS return page.
 */
export function PaymentAttemptCard({
  tripId,
  attemptId,
  timeZone,
  canReconcile,
}: {
  tripId: string;
  attemptId: string;
  timeZone: string;
  /** Current Holder of an OPEN Fund. */
  canReconcile: boolean;
}) {
  const { t, i18n } = useTranslation();
  const attempt = usePaymentAttempt(tripId, attemptId);

  if (attempt.isPending) return <Skeleton className="h-28 rounded-2xl" />;
  if (attempt.isError)
    return isApiError(attempt.error) && attempt.error.status === 404 ? (
      <p className="rounded-2xl bg-surface-muted px-4 py-3 text-sm text-muted-foreground">
        {t('fundAdvanced.attempt.missing')}
      </p>
    ) : (
      <ErrorState error={attempt.error} onRetry={() => void attempt.refetch()} />
    );

  const row = attempt.data;
  const payos = row.provider === 'PAYOS';
  const open = !isTerminalPayment(row);
  const when = (value: string) => formatWhen(value, timeZone, i18n.language);
  return (
    <article
      aria-label={t('fundAdvanced.attempt.label')}
      className="grid gap-2 rounded-2xl border border-border bg-surface-muted/50 p-4 text-sm"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold text-ink">
          {t(`fundAdvanced.attempt.provider.${row.provider}`)}
        </span>
        <span role="status">
          <StatusChip tone={PAYMENT_TONE[row.status]}>
            {t(`fundAdvanced.attempt.status.${row.provider}.${row.status}`)}
          </StatusChip>
        </span>
        <Money value={row.amount} className="ml-auto font-extrabold text-ink" />
      </div>
      <p className="text-xs text-muted-foreground">
        {t('fundAdvanced.attempt.updated', { time: when(row.updated_at) })}
        {row.expires_at && open && (
          <> · {t('fundAdvanced.attempt.expires', { time: when(row.expires_at) })}</>
        )}
      </p>
      {row.needs_reconciliation && (
        <p className="font-semibold text-warning">
          {t('fundAdvanced.attempt.needsReconciliation')}
        </p>
      )}
      {row.error_code && (
        <p className="text-danger">
          {row.error_code === 'PAYOS_ACCOUNT_MISMATCH'
            ? t('fundAdvanced.errors.accountMismatch')
            : t('fundAdvanced.attempt.errorCode', { code: row.error_code })}
        </p>
      )}
      {open && (
        <p className="text-xs text-muted-foreground">
          {t(payos ? 'fundAdvanced.attempt.liveNote' : 'fundAdvanced.attempt.sandboxNote')}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        {t('fundAdvanced.attempt.id')}:{' '}
        <code className="font-mono break-all text-ink select-all">{row.id}</code>
      </p>
      <div className="mt-1 flex flex-wrap gap-2">
        {(__WOLFARI_DEMO__ || payos) && paymentLinkOpen(row) && row.payment_url && (
          <a
            href={row.payment_url}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ size: 'sm' })}
          >
            <ExternalLink aria-hidden="true" />
            {t(payos ? 'fundAdvanced.attempt.openPayos' : 'fundAdvanced.attempt.openMomo')}
            <span className="sr-only"> {t('fundAdvanced.attempt.newTab')}</span>
          </a>
        )}
        <Button
          size="sm"
          variant="outline"
          onClick={() => void attempt.refetch()}
          disabled={attempt.isFetching}
        >
          <RefreshCw className={cn(attempt.isFetching && 'animate-spin')} aria-hidden="true" />
          {t('fundAdvanced.attempt.refresh')}
        </Button>
        {canReconcile && row.status !== 'SUCCEEDED' && (
          <ActionButton
            tripId={tripId}
            icon={SearchCheck}
            label={t('fundAdvanced.attempt.reconcile')}
            title={t('fundAdvanced.attempt.reconcileTitle')}
            description={t('fundAdvanced.attempt.reconcileBody')}
            reason={{ label: t('fundAdvanced.common.reason') }}
            done={t('fundAdvanced.attempt.reconcileDone')}
            run={async (repository, _fund, reason) => {
              await repository.reconcilePayment(row.id, reason);
              await attempt.refetch();
            }}
          />
        )}
      </div>
    </article>
  );
}
