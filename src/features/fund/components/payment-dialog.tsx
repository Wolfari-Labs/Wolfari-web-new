import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy } from 'lucide-react';
import { Wallet } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { isApiError } from '@/lib/api/client';
import { formatVnd } from '@/lib/format';
import type { PaymentProvider } from '../advanced-repository';
import type { Contribution } from '../fund-repository';
import { fundError, useDialogFailure } from '../fund-helpers';
import { payosReturnUrl } from '../payos-return';
import { useFundWrite, usePaymentInstruction } from '../queries';
import { still, useFundMotion } from '../fund-motion';
import { Money } from './fund-shared';
import styles from './fund.module.css';
import { DialogAlert, WhyNot } from './advanced-shared';
import { PaymentAttemptCard } from './payment-attempt';
import { ReceiptPicker } from './receipts';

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
    <div className="flex items-center gap-1">
      <dt className="sr-only">{label}</dt>
      <dd className="min-w-0 text-[13px] font-semibold break-all text-ink select-all">{value}</dd>
      <button
        type="button"
        onClick={copy}
        aria-label={copyLabel}
        title={copyLabel}
        className="-my-1.5 grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-surface hover:text-foreground"
      >
        <Copy className="size-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

const TILES = Array.from({ length: 25 }, (_, index) => ({
  index,
  x: (index % 5) - 2,
  y: Math.floor(index / 5) - 2,
}));
/** The tiles stand in for the code only while they move; at rest it is one untouched image. */
const ASSEMBLED_MS = 90 + 4 * 45 + 520;

/** The QR code, put together from 25 pieces when it appears. */
function QrCode({
  svg,
  alt,
  ref,
}: {
  svg: string;
  alt: string;
  ref: (box: Element | null) => void;
}) {
  const source = svgSource(svg);
  const assemble = (box: HTMLDivElement | null) => {
    ref(box);
    if (!box || still() || box.dataset.ready) return;
    box.dataset.ready = '';
    box.dataset.moving = '';
    const tiles = box.querySelectorAll('span');
    TILES.forEach(({ index, x, y }) => {
      tiles[index]?.animate(
        [
          {
            opacity: 0,
            transform: `translate(${x * 24}px,${y * 24 + 14}px) rotate(${((index * 47) % 90) - 45}deg) scale(.6)`,
          },
          { opacity: 1, transform: 'none' },
        ],
        {
          duration: 520,
          delay: 90 + (Math.abs(x) + Math.abs(y)) * 45,
          easing: 'cubic-bezier(.2,.9,.25,1)',
          fill: 'backwards',
        },
      );
    });
    window.setTimeout(() => delete box.dataset.moving, ASSEMBLED_MS);
  };
  return (
    <div ref={assemble} className={styles.tiles}>
      <img src={source} alt={alt} width={175} height={175} />
      {TILES.map(({ index, x, y }) => (
        <span
          key={index}
          aria-hidden="true"
          style={
            {
              left: 10 + (x + 2) * 35,
              top: 10 + (y + 2) * 35,
              backgroundImage: `url("${source}")`,
              backgroundPosition: `${-(x + 2) * 35}px ${-(y + 2) * 35}px`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

/** The pieces gather in the middle and are gone. */
function fold(box: HTMLElement) {
  box.dataset.moving = '';
  const tiles = box.querySelectorAll('span');
  TILES.forEach(({ index, x, y }) => {
    tiles[index]?.animate(
      [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: `translate(${-x * 33}px,${-y * 33}px) rotate(60deg) scale(.4)` },
      ],
      {
        duration: 330,
        delay: (4 - Math.abs(x) - Math.abs(y)) * 12,
        easing: 'cubic-bezier(.5,0,.8,.4)',
        fill: 'forwards',
      },
    );
  });
}

/**
 * How a member pays their own PENDING contribution: the VietQR transfer the server prepared, and
 * an online checkout when the server offers one for this exact receiving account.
 */
export function PaymentDialog({
  tripId,
  contribution,
  available,
  notice,
  trigger,
  attemptId,
  inFlight,
  isHolder,
  timeZone,
  onStarted,
  onReport,
}: {
  tripId: string;
  contribution: Contribution;
  /** It can be paid now. If that ends while the window is open, `notice` says what to do. */
  available: boolean;
  notice: string;
  trigger: ReactNode;
  /** The last online payment this browser started for the contribution. */
  attemptId: string | null;
  /** That payment is still running or waits for reconciliation. */
  inFlight: boolean;
  isHolder: boolean;
  timeZone: string;
  onStarted: (attemptId: string) => void;
  /** Tells the Holder the transfer was made, with a photo of it if there is one. */
  onReport?: (file: File | null) => Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [openedAt, setOpenedAt] = useState(0);
  const { error, fail, clear } = useDialogFailure(open);
  const [file, setFile] = useState<File | null>(null);
  const [reporting, setReporting] = useState(false);
  const motion = useFundMotion();
  const code = useRef<HTMLElement | null>(null);
  const vietqr = contribution.destination_type === 'VIETQR';
  // Once reported there is nothing left to pay: the code on screen folds up and is not read again.
  const [reported, setReported] = useState(false);
  const instruction = usePaymentInstruction(
    tripId,
    contribution.id,
    open && vietqr && !inFlight && !reported,
  );
  const returnUrl = payosReturnUrl(window.location.pathname);
  const start = useFundWrite(tripId, (repository, fund, provider: PaymentProvider) =>
    repository.createPayment(fund, contribution, provider, returnUrl),
  );
  const amount = formatVnd(contribution.amount, i18n.language);
  // Read again on every opening; later background reads replace the code without hiding it.
  const reading =
    instruction.isPending || (instruction.isFetching && instruction.dataUpdatedAt < openedAt);
  // The server refused the code (it is no longer valid), which a lost connection does not mean.
  const refused =
    instruction.isError &&
    (instruction.data === undefined ||
      (isApiError(instruction.error) &&
        instruction.error.status >= 400 &&
        instruction.error.status < 500));
  const offersPayos =
    vietqr &&
    !reading &&
    !refused &&
    Boolean(instruction.data?.online_payment_providers.includes('PAYOS'));
  const offersMomo = __WOLFARI_DEMO__ && contribution.destination_type === 'MOMO_SANDBOX';

  const pay = (provider: PaymentProvider) => {
    clear();
    start.mutate(provider, {
      onSuccess: (attempt) => {
        onStarted(attempt.id);
        toast({ title: t('fundAdvanced.pay.started'), tone: 'success' });
      },
      onError: (failure) => fail(t(fundError(failure))),
    });
  };

  const report = async () => {
    if (!onReport) return;
    clear();
    setReporting(true);
    setReported(true);
    try {
      await onReport(file);
    } catch (failure) {
      setReported(false);
      return fail(t(fundError(failure)));
    } finally {
      setReporting(false);
    }
    const box = code.current;
    if (!box || still()) {
      setOpen(false);
      motion.release('requests');
      return;
    }
    fold(box);
    motion.later(300, () => {
      motion.plane(box, contribution.id);
      setOpen(false);
      motion.later(720, () => motion.release('requests'));
    });
  };

  // The money arrived while the window was open: there is nothing left to do in it.
  if (open && contribution.status === 'CONFIRMED') setOpen(false);
  if (!available && !open) return null;
  const over = !available && !reported;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        clear();
        if (!next) return;
        setReported(false);
        setFile(null);
        setOpenedAt(Date.now());
      }}
    >
      {available && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent variant="card" title={t('fundAdvanced.pay.title', { amount })}>
        <div className="grid gap-4.5">
          {over ? (
            <p role="alert" className="rounded-2xl bg-warning-soft px-4 py-3 text-sm">
              {notice}
            </p>
          ) : inFlight ? (
            <p className="text-sm text-muted-foreground">{t('fundAdvanced.pay.qrHidden')}</p>
          ) : vietqr ? (
            reading ? (
              <Skeleton className="h-64 rounded-2xl" />
            ) : refused || !instruction.data ? (
              isApiError(instruction.error, 'STATE_CONFLICT') ? (
                <DialogAlert>{t(fundError(instruction.error))}</DialogAlert>
              ) : (
                <ErrorState error={instruction.error} onRetry={() => void instruction.refetch()} />
              )
            ) : (
              <section aria-label={t('fundAdvanced.pay.reference')} className="grid gap-2">
                <div className={styles.qr}>
                  <QrCode
                    svg={instruction.data.qr_svg}
                    alt={t('fundAdvanced.pay.qrAlt', {
                      amount,
                      bank: instruction.data.bank_name,
                    })}
                    ref={(box) => {
                      code.current = box as HTMLElement | null;
                    }}
                  />
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-muted-foreground">
                      {t('fundAdvanced.pay.amount')}
                    </p>
                    <Money
                      value={instruction.data.amount}
                      className="block text-2xl leading-8 font-extrabold text-ink"
                    />
                    <p className="mt-2 text-sm">
                      {t('fundAdvanced.pay.recipient')}: {instruction.data.recipient_name}
                    </p>
                    <p className="text-[13px] font-medium text-muted-foreground">
                      {instruction.data.bank_name} ({instruction.data.bank_code})
                    </p>
                    <dl>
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
                  </div>
                </div>
              </section>
            )
          ) : (
            <p className="rounded-2xl bg-surface-muted px-4 py-3 text-sm text-muted-foreground">
              {t('fundAdvanced.pay.qrUnavailable')}
            </p>
          )}

          {!over && (attemptId || offersPayos || offersMomo || inFlight) && (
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
                    <Button
                      variant="secondary"
                      onClick={() => pay('PAYOS')}
                      loading={start.isPending}
                    >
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

          {(onReport || reported) && !inFlight && (
            <ReceiptPicker
              file={file}
              onChange={setFile}
              label={t('fundAdvanced.evidence.field')}
              hint={t('fundAdvanced.evidence.hint')}
            />
          )}
          {error && <DialogAlert>{error}</DialogAlert>}

          {(onReport || reported) && (
            <div className="grid gap-2">
              <Button
                onClick={() => void report()}
                loading={reporting}
                disabled={inFlight || !onReport}
                aria-describedby={inFlight ? `pay-blocked-${contribution.id}` : undefined}
              >
                {t('fund.contributions.report')}
              </Button>
              {inFlight && (
                <WhyNot id={`pay-blocked-${contribution.id}`}>
                  {t('fundAdvanced.pay.reportBlocked')}
                </WhyNot>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
