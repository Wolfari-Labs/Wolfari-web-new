import { useEffect, useState, type ReactNode } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownCircle,
  BookOpen,
  HandCoins,
  History,
  PiggyBank,
  Plus,
  ShieldCheck,
  Undo2,
  UserRoundCog,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Clock3, Info, Receipt, Wallet } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { EmptyScene } from '@/components/brand/empty-scene';
import { ErrorState } from '@/components/ui/states';
import { useSession } from '@/features/auth/session';
import { useTrip, useTripMembers } from '@/features/trips/queries';
import { cn } from '@/lib/utils';
import { ContributionList } from '../components/contribution-list';
import { EnableFundDialog, ExpenseDialog, RequestDialog } from '../components/fund-dialogs';
import { Money } from '../components/fund-shared';
import { makePeople } from '../fund-helpers';
import { FundSummary } from '../components/fund-summary';
import { ExpenseList } from '../components/expense-list';
import { HistoryList } from '../components/history-list';
import { LedgerList } from '../components/ledger-list';
import { NoteList } from '../components/note-list';
import { isOpen, sum } from '../fund-model';
import type { Viewer } from '../advanced-model';
import { ClosurePanel } from '../components/closure-panel';
import { DestinationPanel, ReceivingPrompt } from '../components/destination-panel';
import { HandoverPanel } from '../components/handover-panel';
import { ReconcilePanel } from '../components/reconcile-panel';
import { RefundPanel } from '../components/refund-panel';
import { PAYOS_RETURN_KEYS, readPayosReturn, type PayosReturnStatus } from '../payos-return';
import {
  fundKeys,
  useDestinations,
  useExpenses,
  useFund,
  useHandovers,
  useLedger,
  useRequests,
} from '../queries';

type Tab = 'expenses' | 'contributions' | 'refunds' | 'ledger' | 'history' | 'reconcile' | 'manage';
/** `managers`: only the Owner and the Holder may open it (the server refuses others). */
const TABS: { id: Tab; icon: LucideIcon; managers?: boolean }[] = [
  { id: 'expenses', icon: Receipt },
  { id: 'contributions', icon: HandCoins },
  { id: 'refunds', icon: Undo2 },
  { id: 'ledger', icon: BookOpen },
  { id: 'history', icon: History },
  { id: 'reconcile', icon: ShieldCheck, managers: true },
  { id: 'manage', icon: UserRoundCog },
];
const ADVANCED_TABS = new Set<Tab>(['refunds', 'reconcile', 'manage']);

/** The payer came back from payOS. The hint proves nothing; the page reads the server again. */
function PayosReturnNotice({
  status,
  onDismiss,
}: {
  status: PayosReturnStatus;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-[20px] border border-info/30 bg-info-soft px-4 py-3 text-sm text-foreground"
    >
      <Info className="mt-0.5 size-4 shrink-0 text-info" aria-hidden="true" />
      <p className="flex-1">
        {status === 'PAID' || status === 'CANCELLED'
          ? t(`fundAdvanced.payosReturn.${status}`)
          : t('fundAdvanced.payosReturn.other')}
      </p>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={t('fundAdvanced.payosReturn.dismiss')}
        className="-m-1 grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-surface hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}

function Kpi({
  icon: Icon,
  title,
  note,
  value,
  tone,
  footer,
}: {
  icon: LucideIcon;
  title: string;
  note: string;
  value: bigint | string | null;
  tone: 'danger' | 'success' | 'warning' | 'primary';
  footer: ReactNode;
}) {
  const tones = {
    danger: ['bg-danger-soft/60 text-danger', 'text-danger'],
    success: ['bg-success-soft/60 text-success', 'text-success'],
    warning: ['bg-warning-soft/60 text-warning', 'text-warning'],
    primary: ['bg-primary-soft/60 text-primary', 'text-ink'],
  } as const;
  return (
    <div className="@container/metric min-w-0 overflow-hidden rounded-[22px] border border-border bg-surface">
      <div className={cn('flex items-center gap-3 px-4 py-3', tones[tone][0])}>
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-surface/80">
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-bold text-ink">{title}</span>
          <span className="block text-[11px] text-muted-foreground">{note}</span>
        </span>
      </div>
      <div className="px-4 pt-4 pb-4">
        {value === null ? (
          <span className="block text-3xl leading-none text-muted-foreground">—</span>
        ) : (
          <Money
            value={value}
            className={cn(
              'block leading-tight font-extrabold tracking-[-0.035em] [overflow-wrap:anywhere]',
              String(value).length > 10
                ? 'text-[clamp(1rem,6cqi,1.625rem)]'
                : 'text-[clamp(1.125rem,11cqi,1.875rem)]',
              tones[tone][1],
            )}
          />
        )}
        <div className="mt-3 min-h-5 text-xs text-muted-foreground">{footer}</div>
      </div>
    </div>
  );
}

function NoFund({ tripId, canEnable }: { tripId: string; canEnable: boolean }) {
  const { t } = useTranslation();
  const members = useTripMembers(tripId);
  return (
    <div className="mx-auto max-w-xl px-5 py-10 text-center [--scene-gap:var(--background)]">
      <EmptyScene name="fund" size={240} className="mx-auto" />
      <h2 className="mt-5 text-2xl font-extrabold text-ink">{t('fund.none.title')}</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        {t(canEnable ? 'fund.none.bodyOwner' : 'fund.none.bodyMember')}
      </p>
      <ul className="mx-auto mt-6 grid max-w-sm gap-2 text-left text-sm">
        {(['collect', 'approve', 'track'] as const).map((step, index) => (
          <li key={step} className="flex gap-3 rounded-2xl bg-surface p-3">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
              {index + 1}
            </span>
            {t(`fund.none.steps.${step}`)}
          </li>
        ))}
      </ul>
      {canEnable && members.data && (
        <EnableFundDialog
          tripId={tripId}
          members={members.data}
          trigger={
            <Button className="mt-7">
              <Plus aria-hidden="true" />
              {t('fund.none.enable')}
            </Button>
          }
        />
      )}
    </div>
  );
}

export function FundPage() {
  const { t } = useTranslation();
  const { tripId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const requested: Tab = TABS.some((item) => item.id === params.get('tab'))
    ? (params.get('tab') as Tab)
    : 'expenses';
  const queryClient = useQueryClient();
  // Read once on arrival (the Gateway return page lands here with a full page load).
  const [returned, setReturned] = useState(() => readPayosReturn(params));
  const { profile } = useSession();
  const trip = useTrip(tripId);
  const members = useTripMembers(tripId);
  const fund = useFund(tripId);
  const fundId = fund.data?.id;
  const expenses = useExpenses(tripId, fundId);
  const requests = useRequests(tripId, fundId);
  const ledger = useLedger(tripId, fundId);
  const destinations = useDestinations(tripId, fundId);
  const handovers = useHandovers(tripId, fundId);

  // Drop the payOS hint from the address bar so a reload or a shared link does not repeat it,
  // and read the Fund again: only the server says whether the money arrived.
  const arrivedFromPayos = Boolean(readPayosReturn(params));
  useEffect(() => {
    if (!arrivedFromPayos) return;
    const rest = new URLSearchParams(params);
    for (const key of PAYOS_RETURN_KEYS) rest.delete(key);
    rest.set('tab', 'contributions');
    setParams(rest, { replace: true });
    void queryClient.invalidateQueries({ queryKey: fundKeys.fund(tripId) });
  }, [arrivedFromPayos, params, setParams, queryClient, tripId]);

  if (fund.isPending || trip.isPending)
    return (
      <div role="status" aria-label={t('common.loading')} className="grid gap-4 p-6 lg:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <Skeleton key={index} className="h-36 rounded-[22px]" />
        ))}
      </div>
    );
  if (fund.isError)
    return (
      <div className="p-6">
        <ErrorState error={fund.error} onRetry={() => void fund.refetch()} />
      </div>
    );
  if (trip.isError)
    return (
      <div className="p-6">
        <ErrorState error={trip.error} onRetry={() => void trip.refetch()} />
      </div>
    );

  const isOwner = fund.data?.viewer?.is_owner ?? trip.data.current_membership.role === 'OWNER';
  if (!fund.data)
    return <NoFund tripId={tripId} canEnable={isOwner && trip.data.lifecycle !== 'ARCHIVED'} />;

  const current = fund.data;
  const me = profile?.id ?? trip.data.current_membership.user_id;
  const recoveryKey = ['wolfari.expense', me, tripId, current.id].join(':');
  const people = makePeople(members.data ?? [], me, t('fund.member'));
  const isHolder = current.viewer?.is_holder ?? current.holder_user_id === me;
  const timeZone = trip.data.timezone;
  const open = current.status === 'OPEN' && trip.data.lifecycle !== 'ARCHIVED';
  const handoverAccepted = handovers.data?.some((row) => row.status === 'ACCEPTED');
  const activeMembers = (members.data ?? []).filter((member) => member.left_at === null);
  const viewer: Viewer = {
    archived: trip.data.lifecycle === 'ARCHIVED',
    me,
    isOwner,
    isHolder,
    holderId: current.holder_user_id,
    memberCount: activeMembers.length,
  };
  const tabs = TABS.filter((item) => !item.managers || isOwner || isHolder);
  const tab: Tab = tabs.some((item) => item.id === requested) ? requested : 'expenses';
  const tabLabel = (id: Tab) =>
    id === 'history'
      ? t('fundHistory.tab')
      : ADVANCED_TABS.has(id)
        ? t(`fundAdvanced.tabs.${id as 'refunds' | 'reconcile' | 'manage'}`)
        : t(`fund.tabs.${id as 'expenses' | 'contributions' | 'ledger'}`);
  const allExpenses = expenses.data ?? [];
  const allRequests = requests.data ?? [];
  const mine = allRequests.flatMap((request) =>
    request.contributions.filter((item) => item.member_user_id === me && isOpen(item)),
  );
  const totals = current.my_contributions;
  const myDue = totals ? BigInt(totals.to_transfer.amount) : sum(mine.map((item) => item.amount));
  const awaiting = allExpenses.filter((item) => item.status === 'SUBMITTED');
  const spent = sum(
    allExpenses.filter((item) => item.status === 'CONFIRMED').map((item) => item.amount),
  );
  const myPaid = sum(
    allRequests
      .flatMap((request) => request.contributions)
      .filter((item) => item.member_user_id === me && item.status === 'CONFIRMED')
      .map((item) => item.amount),
  );
  const confirmed = (destinations.data ?? []).filter(
    (item) => item.active && item.confirmed_by_holder_at,
  );
  const destination = confirmed.find((item) => item.is_default);
  const canCreateRequest =
    (current.viewer?.can_create_contribution_request ?? Boolean(destination)) &&
    (!current.setup || current.setup.step === 'READY') &&
    confirmed.length > 0 &&
    activeMembers.length > 0;
  const unavailable = (query: { isError: boolean; isSuccess: boolean; refetch: () => unknown }) =>
    query.isSuccess ? null : query.isError ? (
      <span role="status">
        {t('fund.kpi.incomplete')}{' '}
        <button
          type="button"
          className="font-semibold text-primary underline"
          onClick={() => void query.refetch()}
        >
          {t('common.retry')}
        </button>
      </span>
    ) : (
      <span role="status">{t('common.loading')}</span>
    );
  const requestStatus = unavailable(requests);
  const expenseStatus = unavailable(expenses);
  const part = (query: {
    isPending: boolean;
    isError: boolean;
    error: unknown;
    refetch: () => unknown;
  }) =>
    query.isError ? (
      <ErrorState error={query.error} onRetry={() => void query.refetch()} />
    ) : query.isPending ? (
      <div className="grid gap-3">
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-24 rounded-[20px]" />
        ))}
      </div>
    ) : null;

  return (
    <div className="h-full overflow-y-auto">
      <div className="@container/fund mx-auto grid max-w-[1500px] grid-cols-1 gap-5 p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-3 rounded-[22px] border border-border bg-surface px-5 py-3.5">
          <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-[-0.02em] text-ink">
            <Wallet className="size-5 text-primary" aria-hidden="true" />
            {t('fund.title')}
          </h2>
          {current.status !== 'OPEN' && (
            <span className="rounded-full bg-surface-muted px-3 py-1 text-xs font-bold text-muted-foreground">
              {t(`fund.status.${current.status}`)}
            </span>
          )}
          <span className="rounded-full border border-border px-3 py-1 text-xs font-semibold text-muted-foreground">
            {isHolder
              ? t('fund.role.holder')
              : isOwner
                ? t('fund.role.owner')
                : t('fund.role.member')}
          </span>
          <div className="ml-auto flex flex-wrap gap-2">
            {isOwner && open && (
              <RequestDialog
                tripId={tripId}
                timeZone={timeZone}
                members={activeMembers}
                destinations={confirmed}
                allowed={canCreateRequest}
                trigger={
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!canCreateRequest}
                    title={
                      canCreateRequest
                        ? undefined
                        : t(
                            confirmed.length === 0
                              ? 'fund.requestForm.needsDestination'
                              : 'fund.errors.locked',
                          )
                    }
                  >
                    <HandCoins aria-hidden="true" />
                    {t('fund.requestForm.open')}
                  </Button>
                }
              />
            )}
            {open && (
              <ExpenseDialog
                members={activeMembers}
                key={me + ':' + current.id}
                reviewExpenses={async () => {
                  setParams({}, { replace: true });
                  return (await expenses.refetch()).isSuccess;
                }}
                recoveryKey={recoveryKey}
                tripId={tripId}
                timeZone={timeZone}
                trigger={
                  <Button
                    size="sm"
                    disabled={handoverAccepted}
                    title={handoverAccepted ? t('fund.errors.locked') : undefined}
                  >
                    <Plus aria-hidden="true" />
                    {t('fund.expenseForm.open')}
                  </Button>
                }
              />
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi
            icon={ArrowDownCircle}
            tone="danger"
            title={t('fund.kpi.owe')}
            note={t(totals ? 'fundAdvanced.contribution.toTransfer' : 'fund.kpi.oweNote')}
            value={totals || requests.isSuccess ? myDue : null}
            footer={
              totals && totals.awaiting_confirmation.count > 0 ? (
                <>
                  {t('fundAdvanced.contribution.awaiting')}{' '}
                  <Money value={totals.awaiting_confirmation.amount} />
                </>
              ) : (
                ((totals ? null : requestStatus) ??
                (myDue > 0n
                  ? t('fund.kpi.oweCount', { count: totals?.to_transfer.count ?? mine.length })
                  : t('fund.kpi.settled')))
              )
            }
          />
          <Kpi
            icon={PiggyBank}
            tone="success"
            title={t('fund.kpi.balance')}
            note={t('fund.kpi.balanceNote')}
            value={current.current_balance}
            footer={
              <>
                {t('fund.kpi.available')}{' '}
                <Money value={current.available_balance} className="font-bold text-ink" />
              </>
            }
          />
          <Kpi
            icon={Clock3}
            tone="warning"
            title={t('fund.kpi.awaiting')}
            note={t('fund.kpi.awaitingNote')}
            value={expenses.isSuccess ? sum(awaiting.map((item) => item.amount)) : null}
            footer={expenseStatus ?? t('fund.kpi.awaitingCount', { count: awaiting.length })}
          />
          <Kpi
            icon={Receipt}
            tone="primary"
            title={t('fund.kpi.spent')}
            note={t('fund.kpi.spentNote')}
            value={expenses.isSuccess ? spent : null}
            footer={
              expenseStatus ??
              requestStatus ?? (
                <>
                  {t('fund.kpi.youPaid')}{' '}
                  <Money
                    value={totals?.confirmed.amount ?? myPaid}
                    className="font-bold text-ink"
                  />
                </>
              )
            }
          />
        </div>

        <div className="grid grid-cols-1 items-start gap-5 @min-[69rem]/fund:grid-cols-[minmax(0,1fr)_22rem] @min-[80rem]/fund:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="@container/ledger min-w-0">
            {returned && (
              <div className="mb-5">
                <PayosReturnNotice status={returned} onDismiss={() => setReturned(null)} />
              </div>
            )}
            {open && (isOwner || isHolder) && destinations.isSuccess && (
              <div className="mb-5">
                <ReceivingPrompt
                  tripId={tripId}
                  fund={current}
                  destinations={destinations.data}
                  viewer={viewer}
                  onOpen={() => setParams({ tab: 'manage' }, { replace: true })}
                />
              </div>
            )}
            <div
              role="tablist"
              aria-label={t('fund.tabs.label')}
              className="mb-5 flex flex-wrap gap-1 rounded-2xl border border-border bg-surface-muted p-1"
            >
              {tabs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === item.id}
                  title={tabLabel(item.id)}
                  onClick={() =>
                    setParams(item.id === 'expenses' ? {} : { tab: item.id }, { replace: true })
                  }
                  className={cn(
                    'inline-flex min-h-10 flex-auto items-center justify-center gap-1.5 rounded-xl px-2 py-1.5 text-xs font-semibold whitespace-nowrap text-muted-foreground transition-colors hover:bg-surface/60 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none @min-[54rem]/ledger:text-sm',
                    tab === item.id &&
                      'bg-surface text-primary shadow-sm ring-1 ring-border hover:bg-surface hover:text-primary',
                  )}
                >
                  <item.icon className="size-4 shrink-0" aria-hidden="true" />
                  <span>{tabLabel(item.id)}</span>
                </button>
              ))}
            </div>
            <div role="tabpanel" aria-label={tabLabel(tab)}>
              {tab === 'expenses' && (
                <div className="grid gap-8">
                  {part(expenses) ?? (
                    <ExpenseList
                      members={activeMembers}
                      open={open}
                      recoveryKey={recoveryKey}
                      tripId={tripId}
                      expenses={allExpenses}
                      timeZone={timeZone}
                      people={people}
                      isHolder={isHolder && open}
                      isOwner={isOwner && open}
                    />
                  )}
                  <NoteList
                    tripId={tripId}
                    fundId={current.id}
                    open={open}
                    isOwner={isOwner}
                    members={activeMembers}
                    people={people}
                    timeZone={timeZone}
                  />
                </div>
              )}
              {tab === 'contributions' &&
                (part(requests) ?? (
                  <ContributionList
                    tripId={tripId}
                    requests={allRequests}
                    destination={destination}
                    people={people}
                    isHolder={isHolder && open}
                    canPay={open}
                    timeZone={timeZone}
                  />
                ))}
              {tab === 'refunds' && (
                <RefundPanel
                  tripId={tripId}
                  fund={current}
                  members={activeMembers}
                  people={people}
                  viewer={viewer}
                  timeZone={timeZone}
                />
              )}
              {tab === 'reconcile' && (
                <ReconcilePanel
                  open={open}
                  tripId={tripId}
                  fund={current}
                  people={people}
                  isHolder={isHolder}
                  timeZone={timeZone}
                />
              )}
              {tab === 'manage' && (
                <div className="grid gap-5">
                  {(isOwner || isHolder) && (
                    <DestinationPanel
                      tripId={tripId}
                      fund={current}
                      destinations={destinations.data ?? []}
                      query={destinations}
                      viewer={viewer}
                    />
                  )}
                  <HandoverPanel
                    tripId={tripId}
                    fund={current}
                    members={activeMembers}
                    people={people}
                    viewer={viewer}
                    timeZone={timeZone}
                  />
                  <ClosurePanel
                    tripId={tripId}
                    fund={current}
                    people={people}
                    viewer={viewer}
                    timeZone={timeZone}
                  />
                </div>
              )}
              {tab === 'ledger' &&
                (part(ledger) ?? (
                  <LedgerList
                    entries={ledger.data ?? []}
                    expenses={allExpenses}
                    requests={allRequests}
                    people={people}
                    timeZone={timeZone}
                  />
                ))}
              {tab === 'history' && (
                <HistoryList
                  tripId={tripId}
                  fundId={current.id}
                  expenses={allExpenses}
                  requests={allRequests}
                  people={people}
                  timeZone={timeZone}
                />
              )}
            </div>
          </div>
          <FundSummary
            expenseStatus={expenseStatus}
            requestStatus={requestStatus}
            destinationStatus={unavailable(destinations)}
            tripId={tripId}
            fund={current}
            expenses={allExpenses}
            requests={allRequests}
            destinations={destinations.data ?? []}
            people={people}
            isHolder={isHolder && open}
          />
        </div>
      </div>
    </div>
  );
}
