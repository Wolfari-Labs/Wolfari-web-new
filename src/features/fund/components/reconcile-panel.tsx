import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { CreditCard, EyeOff, Landmark, ShieldCheck } from 'lucide-react';
import { Eye, Search } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import {
  EXCEPTION_TONE,
  TRANSFER_TONE,
  exceptionReasonCode,
  formatWhen,
  shortId,
} from '../advanced-model';
import type {
  BankTransfer,
  BankTransferResolution,
  PaymentException,
} from '../advanced-repository';
import type { Fund } from '../fund-repository';
import type { People } from '../fund-helpers';
import { useBankTransfers, usePaymentExceptions } from '../queries';
import { ActionButton, ListState, Panel, ReloadButton } from './advanced-shared';
import { Money, StatusChip } from './fund-shared';
import { PaymentAttemptCard } from './payment-attempt';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RESOLUTIONS: BankTransferResolution[] = ['RETURNED_TO_SENDER', 'HANDLED_IN_APP', 'NOT_OURS'];

function ExceptionRow({
  tripId,
  exception,
  canResolve,
  canReadAttempt,
  timeZone,
}: {
  tripId: string;
  exception: PaymentException;
  /** Current Holder of an OPEN Fund. */
  canResolve: boolean;
  canReadAttempt: boolean;
  timeZone: string;
}) {
  const { t, i18n } = useTranslation();
  const [showAttempt, setShowAttempt] = useState(false);
  const [linked, setLinked] = useState(exception.payment_attempt_id ?? '');
  const [previousHolder, setPreviousHolder] = useState(false);
  const code = exceptionReasonCode(exception.review_reason);
  const attemptId = exception.payment_attempt_id;
  const checkboxId = `previous-holder-${exception.id}`;
  return (
    <li className="grid gap-2 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <StatusChip tone={EXCEPTION_TONE[exception.processing_status]}>
          {t(`fundAdvanced.reconcile.exceptions.status.${exception.processing_status}`)}
        </StatusChip>
        <span className="min-w-0 flex-1 text-sm font-semibold text-ink">
          {code ? t(`fundAdvanced.reconcile.exceptions.reason.${code}`) : exception.review_reason}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        {t('fundAdvanced.reconcile.exceptions.received', {
          time: formatWhen(exception.received_at, timeZone, i18n.language),
        })}{' '}
        ·{' '}
        {attemptId
          ? t('fundAdvanced.reconcile.exceptions.attempt', { id: shortId(attemptId) })
          : t('fundAdvanced.reconcile.exceptions.noAttempt')}
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        {attemptId && canReadAttempt && (
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={showAttempt}
            onClick={() => setShowAttempt((value) => !value)}
          >
            {showAttempt ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
            {t('fundAdvanced.reconcile.exceptions.viewAttempt')}
          </Button>
        )}
        {canResolve && exception.processing_status === 'NEEDS_REVIEW' && (
          <>
            <ActionButton
              tripId={tripId}
              variant="primary"
              label={t('fundAdvanced.reconcile.exceptions.link')}
              title={t('fundAdvanced.reconcile.exceptions.linkTitle')}
              description={t('fundAdvanced.reconcile.exceptions.linkBody')}
              reason={{ label: t('fundAdvanced.common.reason') }}
              ready={
                UUID.test(linked.trim()) &&
                (code !== 'PREVIOUS_HOLDER_REVIEW_REQUIRED' || previousHolder)
              }
              done={t('fundAdvanced.reconcile.exceptions.linked')}
              onOpenChange={(open) => {
                if (!open) {
                  setLinked(exception.payment_attempt_id ?? '');
                  setPreviousHolder(false);
                }
              }}
              run={(repository, fund, reason) =>
                repository.resolvePaymentException(fund, exception, {
                  resolution: 'LINKED',
                  linkedAttemptId: linked,
                  reason,
                  previousHolderTransferConfirmed: previousHolder,
                })
              }
            >
              <Field label={t('fundAdvanced.reconcile.exceptions.linkedAttempt')}>
                {(control) => (
                  <Input
                    {...control}
                    value={linked}
                    spellCheck={false}
                    autoComplete="off"
                    className="font-mono text-sm"
                    onChange={(event) => {
                      setLinked(event.target.value);
                      setPreviousHolder(false);
                    }}
                  />
                )}
              </Field>
              <div className="flex items-start gap-3 text-sm">
                <input
                  id={checkboxId}
                  type="checkbox"
                  checked={previousHolder}
                  onChange={(event) => setPreviousHolder(event.target.checked)}
                  className="mt-0.5 size-4 accent-primary"
                />
                <label htmlFor={checkboxId}>
                  {t('fundAdvanced.reconcile.exceptions.previousHolder')}
                </label>
              </div>
            </ActionButton>
            <ActionButton
              tripId={tripId}
              label={t('fundAdvanced.reconcile.exceptions.dismiss')}
              title={t('fundAdvanced.reconcile.exceptions.dismissTitle')}
              description={t('fundAdvanced.reconcile.exceptions.dismissBody')}
              reason={{ label: t('fundAdvanced.common.reason') }}
              done={t('fundAdvanced.reconcile.exceptions.dismissed')}
              run={(repository, fund, reason) =>
                repository.resolvePaymentException(fund, exception, {
                  resolution: 'NO_FINANCIAL_EFFECT',
                  reason,
                })
              }
            />
          </>
        )}
      </div>
      {showAttempt && attemptId && (
        <PaymentAttemptCard
          tripId={tripId}
          attemptId={attemptId}
          timeZone={timeZone}
          canReconcile={canResolve}
        />
      )}
    </li>
  );
}

function TransferRow({
  tripId,
  transfer,
  canResolve,
  people,
  timeZone,
}: {
  tripId: string;
  transfer: BankTransfer;
  canResolve: boolean;
  people: People;
  timeZone: string;
}) {
  const { t, i18n } = useTranslation();
  const [outcome, setOutcome] = useState<BankTransferResolution | ''>('');
  const incoming = transfer.transfer_type === 'IN';
  return (
    <li className="grid gap-2 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <StatusChip tone={TRANSFER_TONE[transfer.processing_status]}>
          {t(`fundAdvanced.reconcile.transfers.status.${transfer.processing_status}`)}
        </StatusChip>
        <span className="min-w-0 flex-1 text-sm font-semibold text-ink">
          {transfer.review_reason
            ? t(`fundAdvanced.reconcile.transfers.reason.${transfer.review_reason}`)
            : t(`fundAdvanced.reconcile.transfers.direction.${transfer.transfer_type}`)}
        </span>
        <Money
          value={transfer.amount}
          signed={transfer.transfer_type}
          className={cn('text-sm font-extrabold', incoming ? 'text-success' : 'text-danger')}
        />
      </div>
      <div className="grid gap-0.5 text-xs text-muted-foreground">
        <p className="break-all">
          {t('fundAdvanced.reconcile.transfers.content', { content: transfer.content })}
        </p>
        <p>
          {transfer.bank_gateway} ·{' '}
          {t('fundAdvanced.reconcile.transfers.account', {
            account: transfer.account_number_masked,
          })}{' '}
          · {formatWhen(transfer.transaction_at ?? transfer.received_at, timeZone, i18n.language)}
        </p>
        {transfer.resolution && (
          <p className="text-foreground">
            {t('fundAdvanced.reconcile.transfers.resolvedBy', {
              resolution: t(`fundAdvanced.reconcile.transfers.resolution.${transfer.resolution}`),
              name: people.name(transfer.resolved_by_user_id),
              note: transfer.resolution_note ?? '',
            })}
          </p>
        )}
      </div>
      {canResolve && transfer.processing_status === 'NEEDS_REVIEW' && (
        <div className="flex justify-end">
          <ActionButton
            tripId={tripId}
            variant="primary"
            label={t('fundAdvanced.reconcile.transfers.resolve')}
            title={t('fundAdvanced.reconcile.transfers.resolveTitle')}
            description={t('fundAdvanced.reconcile.transfers.resolveBody')}
            reason={{ label: t('fundAdvanced.common.note'), maxLength: 500 }}
            ready={Boolean(outcome)}
            done={t('fundAdvanced.reconcile.transfers.resolved')}
            onOpenChange={(open) => {
              if (!open) setOutcome('');
            }}
            run={(repository, fund, note) =>
              repository.resolveBankTransfer(fund, transfer, outcome || 'HANDLED_IN_APP', note)
            }
          >
            <fieldset className="grid gap-2">
              <legend className="mb-1.5 text-sm font-semibold">
                {t('fundAdvanced.reconcile.transfers.outcome')}
              </legend>
              {RESOLUTIONS.map((item) => (
                <label
                  key={item}
                  className="flex cursor-pointer items-center gap-3 rounded-xl border border-border px-3 py-2.5 text-sm has-checked:border-primary has-checked:bg-primary-soft/50 has-focus-visible:ring-2 has-focus-visible:ring-ring"
                >
                  <input
                    type="radio"
                    name={`resolution-${transfer.id}`}
                    value={item}
                    checked={outcome === item}
                    onChange={() => setOutcome(item)}
                    className="size-4 accent-primary"
                  />
                  {t(`fundAdvanced.reconcile.transfers.resolution.${item}`)}
                </label>
              ))}
            </fieldset>
          </ActionButton>
        </div>
      )}
    </li>
  );
}

/** A payment ID a member shared: the Holder reads it and may ask for reconciliation. */
function AttemptLookup({
  tripId,
  timeZone,
  canReconcile,
}: {
  tripId: string;
  timeZone: string;
  canReconcile: boolean;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState('');
  const [shown, setShown] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  function submit(event: FormEvent) {
    event.preventDefault();
    const id = value.trim().toLowerCase();
    if (!UUID.test(id)) {
      setError(t('fundAdvanced.reconcile.lookup.invalid'));
      return;
    }
    setError(null);
    setShown(id);
  }
  return (
    <Panel
      headingId="fund-lookup"
      icon={Search}
      title={t('fundAdvanced.reconcile.lookup.title')}
      description={t('fundAdvanced.reconcile.lookup.body')}
    >
      <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={submit} noValidate>
        <Field label={t('fundAdvanced.reconcile.lookup.field')} error={error} className="flex-1">
          {(control) => (
            <Input
              {...control}
              value={value}
              spellCheck={false}
              autoComplete="off"
              className="font-mono text-sm"
              onChange={(event) => setValue(event.target.value)}
            />
          )}
        </Field>
        <Button type="submit" variant="outline" className="sm:mb-0">
          <Search aria-hidden="true" />
          {t('fundAdvanced.reconcile.lookup.submit')}
        </Button>
      </form>
      {shown && (
        <div className="mt-4">
          <PaymentAttemptCard
            tripId={tripId}
            attemptId={shown}
            timeZone={timeZone}
            canReconcile={canReconcile}
          />
        </div>
      )}
    </Panel>
  );
}

/** Owner and Holder see what providers reported; only the Holder records how it was handled. */
export function ReconcilePanel({
  open,
  tripId,
  fund,
  people,
  isHolder,
  timeZone,
}: {
  tripId: string;
  fund: Fund;
  open: boolean;
  people: People;
  isHolder: boolean;
  timeZone: string;
}) {
  const { t } = useTranslation();
  const exceptions = usePaymentExceptions(tripId, fund.id, true);
  const transfers = useBankTransfers(tripId, fund.id, true);
  const canResolve = isHolder && open;
  const exceptionRows = exceptions.data ?? [];
  const transferRows = transfers.data ?? [];
  return (
    <div className="grid gap-5">
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        {isHolder ? t('fundAdvanced.reconcile.intro') : t('fundAdvanced.reconcile.holderOnly')}
      </p>
      <Panel
        headingId="fund-exceptions"
        icon={CreditCard}
        title={t('fundAdvanced.reconcile.exceptions.title')}
        actions={
          <ReloadButton onClick={() => void exceptions.refetch()} busy={exceptions.isFetching} />
        }
      >
        {exceptionRows.length === 0 ? (
          <ListState
            query={exceptions}
            icon="success"
            empty={t('fundAdvanced.reconcile.exceptions.empty')}
          />
        ) : (
          <ul
            aria-label={t('fundAdvanced.reconcile.exceptions.title')}
            className="divide-y divide-border"
          >
            {exceptionRows.map((exception) => (
              <ExceptionRow
                key={exception.id}
                tripId={tripId}
                exception={exception}
                canResolve={canResolve}
                canReadAttempt={isHolder}
                timeZone={timeZone}
              />
            ))}
          </ul>
        )}
      </Panel>
      <Panel
        headingId="fund-transfers"
        icon={Landmark}
        title={t('fundAdvanced.reconcile.transfers.title')}
        actions={
          <ReloadButton onClick={() => void transfers.refetch()} busy={transfers.isFetching} />
        }
      >
        {transferRows.length === 0 ? (
          <ListState
            query={transfers}
            icon="export"
            empty={t('fundAdvanced.reconcile.transfers.empty')}
          />
        ) : (
          <ul
            aria-label={t('fundAdvanced.reconcile.transfers.title')}
            className="divide-y divide-border"
          >
            {transferRows.map((transfer) => (
              <TransferRow
                key={transfer.id}
                tripId={tripId}
                transfer={transfer}
                canResolve={canResolve}
                people={people}
                timeZone={timeZone}
              />
            ))}
          </ul>
        )}
      </Panel>
      {isHolder && <AttemptLookup tripId={tripId} timeZone={timeZone} canReconcile={canResolve} />}
    </div>
  );
}
