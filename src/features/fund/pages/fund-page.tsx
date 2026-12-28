import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Plus, X } from 'lucide-react';
import { BrandIcon } from '@/components/brand/brand-icon';
import { EmptyScene } from '@/components/brand/empty-scene';
import { Info } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Glide } from '@/components/ui/glide';
import { ErrorState } from '@/components/ui/states';
import { useSession } from '@/features/auth/session';
import { useTrip, useTripMembers } from '@/features/trips/queries';
import { formatVnd } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Viewer } from '../advanced-model';
import { WhyNot } from '../components/advanced-shared';
import { BulkReissue } from '../components/bulk-reissue';
import { ClosurePanel, type ClosureTarget } from '../components/closure-panel';
import { ContributionList } from '../components/contribution-list';
import { DestinationPanel } from '../components/destination-panel';
import { ExpenseList } from '../components/expense-list';
import { FundCards, Stage, type Look } from '../components/fund-cards';
import {
  EnableFundDialog,
  ExpenseDialog,
  RequestDialog,
  type ExpenseDialogHandle,
} from '../components/fund-dialogs';
import { HolderSummary, MemberSummary } from '../components/fund-summary';
import styles from '../components/fund.module.css';
import { HandoverPanel } from '../components/handover-panel';
import { HistoryList } from '../components/history-list';
import { LedgerList } from '../components/ledger-list';
import { NoteList } from '../components/note-list';
import { ReconcilePanel } from '../components/reconcile-panel';
import { JarSummary, RefundPanel } from '../components/refund-panel';
import { SpendingRing } from '../components/spending-ring';
import { TodoBox } from '../components/todo-box';
import { useFundBlocks } from '../fund-blocks';
import { makePeople, useWho } from '../fund-helpers';
import { CATEGORIES, isOpen, receivingAccount, sum } from '../fund-model';
import { FundMotion, FundMotionProvider, useHeld } from '../fund-motion';
import type { Expense } from '../fund-repository';
import { PAYOS_RETURN_KEYS, readPayosReturn, type PayosReturnStatus } from '../payos-return';
import {
  failedToLoad,
  fundKeys,
  useClosures,
  useDestinations,
  useExpenses,
  useFund,
  useFundLive,
  useHandovers,
  useLedger,
  useRefunds,
  useRequests,
  type Loadable,
} from '../queries';
import { fundTodo, needNewCode, type Task } from '../todo-model';

type Tab = 'expenses' | 'contributions' | 'refunds' | 'ledger' | 'history' | 'reconcile' | 'manage';
/** The three everyone comes for stay in sight; the rest wait in the menu beside them. */
const MAIN_TABS = ['expenses', 'contributions', 'refunds'] as const satisfies Tab[];
/** `managers`: only the Owner and the Holder may open it (the server refuses others). */
const MORE_TABS: { id: Tab; managers?: boolean }[] = [
  { id: 'ledger' },
  { id: 'history' },
  { id: 'reconcile', managers: true },
  { id: 'manage' },
];
/** Which side a tab's content comes in from depends on where the tabs stand to each other. */
const PLACE: Tab[] = [
  'expenses',
  'contributions',
  'refunds',
  'ledger',
  'history',
  'reconcile',
  'manage',
];
/** These have a column beside them. */
const ASIDE = new Set<Tab>(['expenses', 'contributions', 'refunds']);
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

/** Totals of one kind of expense, as they were while money is still on its way between cards. */
const totalOf = (expenses: Expense[], status: Expense['status']) => {
  const items = expenses.filter((item) => item.status === status);
  return { total: sum(items.map((item) => item.amount)), count: items.length };
};

export function FundPage() {
  const [motion] = useState(() => new FundMotion());
  return (
    <FundMotionProvider value={motion}>
      <FundContent motion={motion} />
    </FundMotionProvider>
  );
}

function FundContent({ motion }: { motion: FundMotion }) {
  const { t, i18n } = useTranslation();
  const { tripId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const requested = params.get('tab');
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
  const refunds = useRefunds(tripId, fundId);
  const closures = useClosures(tripId, fund.data?.status === 'CLOSING' ? fundId : undefined);
  useFundLive(tripId);
  const counted = useHeld('spending', expenses.data);
  const adding = useRef<ExpenseDialogHandle>(null);
  const [look, setLook] = useState<Look | null>(null);
  const [addingAccount, setAddingAccount] = useState(false);

  const isOwner = fund.data?.viewer?.is_owner ?? trip.data?.current_membership.role === 'OWNER';
  const me = profile?.id ?? trip.data?.current_membership.user_id ?? null;
  const isHolder =
    fund.data?.viewer?.is_holder ?? (me !== null && fund.data?.holder_user_id === me);
  const moreTabs = MORE_TABS.filter((item) => !item.managers || isOwner || isHolder);
  const tab: Tab =
    [...MAIN_TABS, ...moreTabs.map((item) => item.id)].find((id) => id === requested) ?? 'expenses';

  // Content slides in from the side of the tab it belongs to, then does what it was opened for.
  const shown = useRef(tab);
  const next = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    const from = shown.current;
    if (from === tab) return;
    shown.current = tab;
    motion.arrive(PLACE.indexOf(tab) > PLACE.indexOf(from) ? 1 : -1);
    next.current?.();
    next.current = null;
  }, [tab, motion]);
  const openTab = (id: Tab, then?: () => void) => {
    if (id === tab) return then?.();
    next.current = then ?? null;
    motion.leave(PLACE.indexOf(id) > PLACE.indexOf(tab) ? 1 : -1, () =>
      setParams(id === 'expenses' ? {} : { tab: id }, { replace: true }),
    );
  };
  const people = makePeople(members.data ?? [], me, t('fund.member'), t('fund.you'));
  const who = useWho(people);
  const ownerId =
    members.data?.find((member) => member.role === 'OWNER' && member.left_at === null)?.user_id ??
    (isOwner ? me : null);
  const blocks = useFundBlocks({
    fund: fund.data,
    archived: trip.data?.lifecycle === 'ARCHIVED',
    handovers: handovers.data ?? [],
    closures: closures.data ?? [],
    destinations: destinations.data,
    ownerId,
    people,
  });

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
      <div role="status" aria-label={t('common.loading')} className="grid gap-5 p-4 sm:p-6">
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-36 rounded-[24px]" />
        ))}
      </div>
    );
  if (fund.data === undefined)
    return (
      <div className="p-6">
        <ErrorState error={fund.error} onRetry={() => void fund.refetch()} />
      </div>
    );
  if (!trip.data)
    return (
      <div className="p-6">
        <ErrorState error={trip.error} onRetry={() => void trip.refetch()} />
      </div>
    );

  if (!fund.data)
    return <NoFund tripId={tripId} canEnable={isOwner && trip.data.lifecycle !== 'ARCHIVED'} />;

  const current = fund.data;
  const recoveryKey = ['wolfari.expense', me, tripId, current.id].join(':');
  const timeZone = trip.data.timezone;
  const open = current.status === 'OPEN' && trip.data.lifecycle !== 'ARCHIVED';
  const activeMembers = (members.data ?? []).filter((member) => member.left_at === null);
  const viewer: Viewer = {
    archived: trip.data.lifecycle === 'ARCHIVED',
    me,
    isOwner,
    isHolder,
    holderId: current.holder_user_id,
    memberCount: activeMembers.length,
  };
  const inMore = moreTabs.some((item) => item.id === tab);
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
  const waiting = totalOf(counted ?? [], 'SUBMITTED');
  const paid = totalOf(counted ?? [], 'CONFIRMED');
  const available = BigInt(current.available_balance);
  const budget = current.budget_amount === null ? null : BigInt(current.budget_amount);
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
  // The account only needs a look here while the holder has not confirmed it.
  const accountReady = Boolean(receivingAccount(destinations.data ?? [])?.confirmed_by_holder_at);
  const canCreateRequest =
    (current.viewer?.can_create_contribution_request ?? Boolean(destination)) &&
    (!current.setup || current.setup.step === 'READY') &&
    confirmed.length > 0 &&
    activeMembers.length > 0 &&
    !blocks.request;
  const unavailable = (query: Loadable) =>
    query.data !== undefined ? null : query.isError ? (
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
  const part = (query: Loadable) =>
    failedToLoad(query) ? (
      <ErrorState error={query.error} onRetry={() => void query.refetch()} />
    ) : query.isPending ? (
      <div className="grid gap-3">
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-24 rounded-[20px]" />
        ))}
      </div>
    ) : null;

  const see = (kind: Look) => {
    const chosen = look === kind;
    setLook(chosen && tab === 'expenses' ? null : kind);
    openTab('expenses');
  };
  /** The amount owed flies from its card down to the line where it is paid. */
  const guide = () => {
    const [first] = mine.filter((item) => item.status === 'PENDING');
    const card = motion.one('[data-num="owe"]');
    const from = card && motion.box(card);
    openTab('contributions', () => {
      if (first) motion.guide(formatVnd(myDue, i18n.language), from, first.id);
    });
  };
  const openCondition = (target: ClosureTarget) =>
    target === 'reconcile' && !isOwner && !isHolder
      ? undefined
      : () =>
          openTab(target, () => {
            // The checklist is on this very tab: only moving there would do nothing.
            if (target === 'manage') motion.reveal('[data-part="handover"]');
          });
  /** Takes the reader to the thing itself, also when its tab is the one already open. */
  const goTo = (task: Task) =>
    openTab(task.tab, () => {
      switch (task.kind) {
        case 'addOwnAccount':
        case 'addHolderAccount':
          motion.reveal('[data-part="accounts"]', false);
          return setAddingAccount(true);
        case 'confirmAccount':
        case 'pickDefault':
          return motion.reveal('[data-part="account-todo"]');
        case 'newCodes':
          return motion.reveal('[data-part="codes"]');
        case 'review':
          return motion.reveal('[data-part="review"]');
        case 'takeBack':
        case 'answerReversal':
          return motion.reveal(`[data-row="${task.refund.id}"]`);
        case 'closure':
          return motion.reveal('[data-part="closure"]');
        default:
          return motion.reveal('[data-part="handover"]');
      }
    });

  const holderCard = (
    <HolderSummary
      tripId={tripId}
      fund={current}
      destinations={destinations.data ?? []}
      destinationStatus={unavailable(destinations)}
      people={people}
      isHolder={isHolder && open}
    />
  );

  const { tasks, waiting: awaited } = fundTodo({
    fund: current,
    viewer,
    handovers: handovers.data,
    destinations: destinations.data,
    requests: requests.data,
    refunds: refunds.data,
    closures: closures.data,
  });

  return (
    <div className={styles.page}>
      <Stage>
        <div className={styles.wrap}>
          <div className={styles.hd}>
            <BrandIcon name="fund" className="size-8.5" />
            <h2>{t('fund.title')}</h2>
            <span className="rounded-full bg-surface-muted px-3 py-1 text-[13px] leading-5 font-semibold text-muted-foreground">
              {isHolder
                ? t('fund.role.holder')
                : t('fund.role.other', { name: who(current.holder_user_id) })}
            </span>
            {current.status !== 'OPEN' && (
              <span className="rounded-full bg-warning-soft px-3 py-1 text-[13px] leading-5 font-bold text-warning">
                {t(`fund.status.${current.status}`)}
              </span>
            )}
            {!viewer.archived && (
              <ExpenseDialog
                key={`${me}:${current.id}`}
                ref={adding}
                members={activeMembers}
                reviewExpenses={async () => {
                  setParams({}, { replace: true });
                  return (await expenses.refetch()).isSuccess;
                }}
                recoveryKey={recoveryKey}
                tripId={tripId}
                timeZone={timeZone}
                blocked={blocks.write}
                outlook={{ budget, paid: paid.total, waiting: waiting.total, available }}
                onSaved={() => {
                  setLook(null);
                  openTab('expenses');
                }}
                trigger={
                  <Button
                    className={styles.new}
                    disabled={Boolean(blocks.write)}
                    aria-describedby={blocks.write ? 'fund-blocked' : undefined}
                  >
                    <Plus aria-hidden="true" />
                    {t('fund.expenseForm.open')}
                  </Button>
                }
              />
            )}
          </div>
          {blocks.write && <WhyNot id="fund-blocked">{blocks.write}</WhyNot>}

          <TodoBox
            tasks={tasks}
            waiting={awaited}
            people={people}
            holderId={current.holder_user_id}
            ownerId={ownerId}
            onGo={goTo}
          />

          <FundCards
            balance={BigInt(current.current_balance)}
            reserved={BigInt(current.reserved_refund)}
            mine={{
              due: myDue,
              awaiting: totals ? BigInt(totals.awaiting_confirmation.amount) : 0n,
              paid: totals ? BigInt(totals.confirmed.amount) : myPaid,
            }}
            mineStatus={totals ? null : requestStatus}
            waiting={waiting}
            paid={paid}
            expenseStatus={expenseStatus}
            look={look}
            onLook={see}
            onGuide={guide}
          />

          {returned && <PayosReturnNotice status={returned} onDismiss={() => setReturned(null)} />}

          <div className={styles.tabs}>
            <div
              role="tablist"
              aria-label={t('fund.tabs.label')}
              className="relative isolate flex rounded-full bg-surface-muted p-1"
            >
              <Glide className="rounded-full bg-surface shadow-[0_1px_3px_rgb(31_27_20/0.14)] data-moving:duration-320! dark:bg-primary-soft" />
              {MAIN_TABS.map((id) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  onClick={() => openTab(id)}
                  className={cn(
                    'min-h-9 rounded-full px-3 font-semibold whitespace-nowrap text-muted-foreground sm:px-4',
                    tab === id && 'text-primary',
                  )}
                >
                  {tabLabel(id)}
                </button>
              ))}
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant={inMore ? 'secondary' : 'ghost'}
                  aria-label={inMore ? t('fund.tabs.moreAt', { name: tabLabel(tab) }) : undefined}
                  className="text-[15px] [&[data-state=open]>svg]:rotate-180"
                >
                  {inMore ? tabLabel(tab) : t('fund.tabs.more')}
                  <ChevronDown className="transition-transform" aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className={cn(
                  styles.menu,
                  'animate-pop-in rounded-[20px] motion-reduce:animate-none',
                )}
              >
                <DropdownMenuRadioGroup value={tab} onValueChange={(id) => openTab(id as Tab)}>
                  {moreTabs.map((item, index) => (
                    <DropdownMenuRadioItem
                      key={item.id}
                      value={item.id}
                      style={{ '--i': index } as CSSProperties}
                    >
                      {tabLabel(item.id)}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <div className={cn(styles.two, !ASIDE.has(tab) && styles.one)} data-panel="">
            <div role="tabpanel" aria-label={tabLabel(tab)} className={styles.stack}>
              {tab === 'expenses' && (
                <>
                  {!viewer.archived && (
                    <section
                      aria-label={t('fund.quick.title')}
                      className={styles.quick}
                      data-slide=""
                    >
                      <p aria-hidden="true">{t('fund.quick.title')}</p>
                      <ul>
                        {CATEGORIES.map((category) => (
                          <li key={category.id}>
                            <button
                              type="button"
                              disabled={Boolean(blocks.write)}
                              aria-describedby={blocks.write ? 'fund-quick-blocked' : undefined}
                              aria-label={t('fund.quick.add', {
                                category: t(`fund.categories.${category.id}`),
                              })}
                              onClick={() => adding.current?.open(category.id)}
                            >
                              <BrandIcon name={category.icon} className={styles.icon} />
                              {t(`fund.categories.${category.id}`)}
                            </button>
                          </li>
                        ))}
                      </ul>
                      {blocks.write && <WhyNot id="fund-quick-blocked">{blocks.write}</WhyNot>}
                    </section>
                  )}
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
                      available={available}
                      look={look}
                    />
                  )}
                </>
              )}
              {tab === 'contributions' && (
                <>
                  {isOwner && !viewer.archived && (
                    <div className={styles.sh} data-slide="">
                      <h3>{tabLabel('contributions')}</h3>
                      <RequestDialog
                        tripId={tripId}
                        timeZone={timeZone}
                        members={activeMembers}
                        destinations={confirmed}
                        allowed={canCreateRequest}
                        blocked={blocks.request}
                        trigger={
                          <Button
                            disabled={!canCreateRequest}
                            aria-describedby={canCreateRequest ? undefined : 'fund-request-blocked'}
                          >
                            <Plus aria-hidden="true" />
                            {t('fund.requestForm.open')}
                          </Button>
                        }
                      />
                      {!canCreateRequest && (
                        <div className="w-full">
                          <WhyNot id="fund-request-blocked">
                            {blocks.request ?? t('fundAdvanced.blocked.notReady')}
                          </WhyNot>
                        </div>
                      )}
                      <div data-part="codes" className="rounded-full empty:hidden">
                        <BulkReissue
                          tripId={tripId}
                          candidates={open ? needNewCode(allRequests) : []}
                          people={people}
                        />
                      </div>
                    </div>
                  )}
                  {part(requests) ?? (
                    <ContributionList
                      tripId={tripId}
                      requests={allRequests}
                      people={people}
                      isHolder={isHolder && open}
                      canPay={open}
                      timeZone={timeZone}
                    />
                  )}
                </>
              )}
              {tab === 'refunds' && (
                <RefundPanel
                  tripId={tripId}
                  fund={current}
                  members={activeMembers}
                  people={people}
                  viewer={viewer}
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
                <div className={styles.mg}>
                  {(isOwner || isHolder) && (
                    <DestinationPanel
                      tripId={tripId}
                      fund={current}
                      destinations={destinations.data ?? []}
                      query={destinations}
                      viewer={viewer}
                      adding={addingAccount}
                      onAdding={setAddingAccount}
                    />
                  )}
                  <HandoverPanel
                    tripId={tripId}
                    fund={current}
                    members={activeMembers}
                    people={people}
                    viewer={viewer}
                    timeZone={timeZone}
                    wide={!isOwner && !isHolder}
                  />
                  <ClosurePanel
                    tripId={tripId}
                    fund={current}
                    people={people}
                    viewer={viewer}
                    ownerId={ownerId}
                    onOpen={openCondition}
                  />
                </div>
              )}
              {tab === 'ledger' &&
                (part(ledger) ?? (
                  <LedgerList
                    entries={ledger.data ?? []}
                    expenses={allExpenses}
                    requests={allRequests}
                    refunds={refunds.data ?? []}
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
            {ASIDE.has(tab) && (
              <aside className={cn(styles.stack, styles.side)} aria-label={t('fund.summary.label')}>
                {tab === 'expenses' && (
                  <>
                    {!expenseStatus && (
                      <SpendingRing
                        expenses={counted ?? []}
                        budget={budget}
                        look={look}
                        onLook={see}
                      />
                    )}
                    {!accountReady && destinations.data && holderCard}
                    <NoteList
                      tripId={tripId}
                      fundId={current.id}
                      open={open}
                      isOwner={isOwner}
                      members={activeMembers}
                      people={people}
                    />
                  </>
                )}
                {tab === 'contributions' && (
                  <>
                    <MemberSummary
                      requests={allRequests}
                      requestStatus={requestStatus}
                      people={people}
                    />
                    {holderCard}
                  </>
                )}
                {tab === 'refunds' && <JarSummary fund={current} />}
              </aside>
            )}
          </div>
        </div>
      </Stage>
    </div>
  );
}
