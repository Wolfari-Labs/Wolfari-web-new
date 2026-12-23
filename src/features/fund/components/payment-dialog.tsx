import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Landmark, Send } from 'lucide-react';
import { Wallet } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { formatVnd } from '@/lib/format';
import type { PaymentProvider } from '../advanced-repository';
import type { Contribution } from '../fund-repository';
import { fundError } from '../fund-helpers';
import { payosReturnUrl } from '../payos-return';
import { useFundWrite, usePaymentInstruction } from '../queries';
import { Money } from './fund-shared';
import { PaymentAttemptCard } from './payment-attempt';

const svgSource = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

function CopyRow({ label, value, copyLabel }: { label: string; value: string; copyLabel: string }) {
  const { t } = useTranslation();
  const copy = () => {
    if (!navigator.clipboard?.writeText) {
      toast({ title: t('fundAdvanced.pay.copyFailed'), tone: 'error' });
      return;
    }
    void navigator.clipboard.writeText(value).then(
      () => toast({ title: t('fundAdvanced.pay.copied'), tone: 'success', variant: 'pill' }),
      () => toast({ title: t('fundAdvanced.pay.copyFailed'), tone: 'error' }),
    );
  };
  return (
    <div className="flex items-center gap-2 py-2">
      <dt className="w-32 shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 flex-1 font-mono font-semibold break-all text-ink select-all">
        {value}
      </dd>
      <button
        type="button"
        onClick={copy}
        aria-label={copyLabel}
        title={copyLabel}
        className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none"
      >
        <Copy className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * How a member pays their own PENDING contribution: the VietQR transfer the server prepared, and
 * an online checkout when the server offers one for this exact receiving account.
 */
export function PaymentDialog({
  tripId,
  contribution,
  trigger,
  attemptId,
  inFlight,
  isHolder,
  timeZone,
  onStarted,
  onReport,
  reporting,
}: {
  tripId: string;
  contribution: Contribution;
  trigger: ReactNode;
  /** The last online payment this browser started for the contribution. */
  attemptId: string | null;
  /** That payment is still running or waits for reconciliation. */
  inFlight: boolean;
  isHolder: boolean;
  timeZone: string;
  onStarted: (attemptId: string) => void;
  onReport?: () => void;
  reporting: boolean;
}) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const vietqr = contribution.destination_type === 'VIETQR';
  const instruction = usePaymentInstruction(tripId, contribution.id, open && vietqr && !inFlight);
  const returnUrl = payosReturnUrl(window.location.pathname);
  const start = useFundWrite(tripId, (repository, fund, provider: PaymentProvider) =>
    repository.createPayment(fund, contribution, provider, returnUrl),
  );
  const amount = formatVnd(contribution.amount, i18n.language);
  const offersPayos =
    vietqr &&
    !instruction.isFetching &&
    !instruction.isError &&
    Boolean(instruction.data?.online_payment_providers.includes('PAYOS'));
  const offersMomo = __WOLFARI_DEMO__ && contribution.destination_type === 'MOMO_SANDBOX';

  const pay = (provider: PaymentProvider) => {
    setError(null);
    start.mutate(provider, {
      onSuccess: (attempt) => {
        onStarted(attempt.id);
        toast({ title: t('fundAdvanced.pay.started'), tone: 'success' });
      },
      onError: (failure) => setError(t(fundError(failure))),
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setError(null);
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent
        title={t('fundAdvanced.pay.title', { amount })}
        badge={{ icon: 'qr' }}
        description={t('fundAdvanced.pay.description')}
      >
        <div className="grid gap-5">
          {inFlight ? (
            <p className="text-sm text-muted-foreground">{t('fundAdvanced.pay.qrHidden')}</p>
          ) : vietqr ? (
            instruction.isPending || instruction.isFetching ? (
              <Skeleton className="h-64 rounded-2xl" />
            ) : instruction.isError ? (
              <ErrorState error={instruction.error} onRetry={() => void instruction.refetch()} />
            ) : (
              <section aria-label={t('fundAdvanced.pay.reference')} className="grid gap-3">
                <div className="flex flex-col items-center gap-3 rounded-2xl bg-surface-muted p-4 sm:flex-row sm:items-start">
                  <img
                    src={svgSource(instruction.data.qr_svg)}
                    alt={t('fundAdvanced.pay.qrAlt', {
                      amount,
                      bank: instruction.data.bank_name,
                    })}
                    width={176}
                    height={176}
                    className="size-44 shrink-0 rounded-xl bg-white p-2"
                  />
                  <div className="grid min-w-0 gap-1 text-center sm:text-left">
                    <p className="text-xs font-bold tracking-[0.08em] text-muted-foreground uppercase">
                      {t('fundAdvanced.pay.amount')}
                    </p>
                    <Money
                      value={instruction.data.amount}
                      className="text-2xl font-extrabold tracking-[-0.02em] text-ink"
                    />
                    <p className="mt-2 flex items-center justify-center gap-1.5 text-sm font-semibold text-ink sm:justify-start">
                      <Landmark className="size-4 text-muted-foreground" aria-hidden="true" />
                      {instruction.data.bank_name} ({instruction.data.bank_code})
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {t('fundAdvanced.pay.recipient')}: {instruction.data.recipient_name}
                    </p>
                  </div>
                </div>
                <dl className="divide-y divide-border text-sm">
                  <CopyRow
                    label={t('fundAdvanced.pay.account')}
                    value={instruction.data.account_number}
                    copyLabel={t('fundAdvanced.pay.copyAccount')}
                  />
                  <CopyRow
                    label={t('fundAdvanced.pay.reference')}
                    value={instruction.data.reference}
                    copyLabel={t('fundAdvanced.pay.copyReference')}
                  />
                </dl>
                <p className="text-xs text-muted-foreground">{t('fundAdvanced.pay.qrHint')}</p>
              </section>
            )
          ) : (
            <p className="rounded-2xl bg-surface-muted px-4 py-3 text-sm text-muted-foreground">
              {t('fundAdvanced.pay.qrUnavailable')}
            </p>
          )}

          {(attemptId || offersPayos || offersMomo || inFlight) && (
            <section aria-labelledby={`pay-online-${contribution.id}`} className="grid gap-3">
              <h3
                id={`pay-online-${contribution.id}`}
                className="text-[11px] font-extrabold tracking-[0.12em] text-muted-foreground uppercase"
              >
                {t('fundAdvanced.pay.online')}
              </h3>
              {attemptId && (
                <PaymentAttemptCard
                  tripId={tripId}
                  attemptId={attemptId}
                  timeZone={timeZone}
                  canReconcile={isHolder}
                />
              )}
              {!inFlight && offersPayos && (
                <div className="grid gap-2">
                  {returnUrl ? (
                    <Button onClick={() => pay('PAYOS')} loading={start.isPending}>
                      <Wallet aria-hidden="true" />
                      {t('fundAdvanced.pay.payos')}
                    </Button>
                  ) : null}
                  <p className="text-xs text-muted-foreground">
                    {t(returnUrl ? 'fundAdvanced.pay.payosNote' : 'fundAdvanced.pay.payosNoReturn')}
                  </p>
                </div>
              )}
              {!inFlight && offersMomo && (
                <div className="grid gap-2">
                  <Button onClick={() => pay('MOMO_SANDBOX')} loading={start.isPending}>
                    <Wallet aria-hidden="true" />
                    {t('fundAdvanced.pay.momo')}
                  </Button>
                  <p className="text-xs text-muted-foreground">{t('fundAdvanced.pay.momoNote')}</p>
                </div>
              )}
              {inFlight && (
                <p className="text-xs text-muted-foreground">{t('fundAdvanced.pay.busy')}</p>
              )}
            </section>
          )}

          {error && (
            <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {t('common.close')}
            </Button>
            {onReport && (
              <Button
                variant="outline"
                onClick={onReport}
                loading={reporting}
                disabled={inFlight}
                title={inFlight ? t('fundAdvanced.pay.reportBlocked') : undefined}
              >
                <Send aria-hidden="true" />
                {t('fund.contributions.report')}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
