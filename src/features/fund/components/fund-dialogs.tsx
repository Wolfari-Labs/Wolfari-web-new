import {
  useImperativeHandle,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, Landmark } from 'lucide-react';
import { MemberAvatar } from '@/features/account/components/profile-avatar';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { toast } from '@/components/ui/toaster';
import { cn } from '@/lib/utils';
import { isApiError } from '@/lib/api/client';
import type { Membership } from '@/features/trips/trips-repository';
import { zonedInstant } from '@/features/plan/itinerary-model';
import { BrandIcon } from '@/components/brand/brand-icon';
import { CATEGORIES, type CategoryId } from '../fund-model';
import { useBanks, useEnableFund, useFundWrite } from '../queries';
import { useFundMotion } from '../fund-motion';
import { BudgetPreview, type Outlook } from './budget-preview';
import { Money } from './fund-shared';
import styles from './fund.module.css';
import type { Destination } from '../fund-repository';
import { fundError, receiptError, useDialogFailure } from '../fund-helpers';
import {
  expenseAttempt,
  expenseTime,
  forgetExpense,
  pendingExpense,
  checkExpenseReference,
  uncertainExpense,
  type ExpenseAttempt,
} from '../expense-attempt';
import { ReceiptPicker } from './receipts';

/** Whole VND typed with separators ("1.250.000") to digits ("1250000"); empty when not a number. */
const digits = (value: string) => value.replace(/[^\d]/g, '').replace(/^0+(?=\d)/, '');

export function MoneyInput({
  value,
  onChange,
  ...control
}: {
  value: string;
  onChange: (digits: string) => void;
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}) {
  const { i18n } = useTranslation();
  return (
    <div className="relative">
      <Input
        {...control}
        inputMode="numeric"
        value={
          value ? BigInt(value).toLocaleString(i18n.language === 'en' ? 'en-GB' : 'vi-VN') : ''
        }
        onChange={(event) => onChange(digits(event.target.value).slice(0, 15))}
        className="pr-10 text-lg font-bold tabular-nums"
      />
      <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 font-bold text-muted-foreground">
        ₫
      </span>
    </div>
  );
}

const today = (timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

export function AdvancerField({
  members,
  value,
  onChange,
}: {
  members: Membership[];
  value: string;
  onChange: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <Field label={t('fundAdvanced.expense.advance')}>
      {(control) => (
        <select
          {...control}
          className="h-11 w-full rounded-md border border-input bg-surface px-3"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">{t('fundAdvanced.expense.noAdvance')}</option>
          {members.map((member) => (
            <option key={member.user_id} value={member.user_id}>
              {member.display_name ?? member.user_id.slice(0, 8)}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

/** Opens the dialog from anywhere on the page, with a category already chosen. */
export interface ExpenseDialogHandle {
  open: (category: CategoryId) => void;
}

export function ExpenseDialog({
  ref,
  tripId,
  members = [],
  recoveryKey,
  reviewExpenses,
  timeZone,
  trigger,
  outlook,
  blocked,
  onSaved,
}: {
  ref?: Ref<ExpenseDialogHandle>;
  tripId: string;
  recoveryKey: string;
  reviewExpenses: () => Promise<boolean>;
  members?: Membership[];
  timeZone: string;
  trigger: ReactNode;
  /** The Fund's figures, to show what the amount being typed does to them. */
  outlook?: Outlook;
  /** Why nothing new can be added now, said in the dialog when that starts while it is open. */
  blocked?: string | null;
  onSaved?: () => void;
}) {
  const { t } = useTranslation();
  const motion = useFundMotion();
  /** The button that opened the dialog, which gets the focus back. */
  const opener = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<CategoryId>('FOOD');
  const [date, setDate] = useState(() => today(timeZone));
  const [note, setNote] = useState('');
  const [submitNow, setSubmitNow] = useState(true);
  const [advancedBy, setAdvancedBy] = useState('');
  const [receipt, setReceipt] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const attempt = useRef<ExpenseAttempt | null>(null);
  const uploading = useRef(false);
  const sending = useRef(false);
  const [retry, setRetry] = useState(false);
  const [pending, setPending] = useState(() => pendingExpense(recoveryKey));
  const [checking, setChecking] = useState(false);
  const [listFailed, setListFailed] = useState(false);
  const [outcome, setOutcome] = useState<
    Awaited<ReturnType<typeof checkExpenseReference>> | 'draft' | null
  >(null);
  const create = useFundWrite(tripId, async (repo, fund, paidAt: string | null) => {
    if (!attempt.current) {
      uploading.current = Boolean(receipt);
      const staged = receipt ? await repo.uploadReceipt(fund.id, receipt) : null;
      uploading.current = false;
      attempt.current = expenseAttempt(
        recoveryKey,
        fund,
        {
          title,
          amount,
          category,
          paidAt,
          advancedByUserId: advancedBy || undefined,
          description: note || null,
          receiptObjectKey: staged?.object_key ?? null,
        },
        submitNow,
      );
    }
    const current = attempt.current;
    await repo.createExpense(current.fund, current.input, current.submit, current);
    clearAttempt();
  });

  function clearAttempt() {
    const current = attempt.current;
    if (current) forgetExpense(recoveryKey, current.draft ? current.submitKey : current.createKey);
    attempt.current = null;
    setRetry(false);
  }

  async function checkPrevious(id: string) {
    setChecking(true);
    setListFailed(false);
    setOutcome(await checkExpenseReference(recoveryKey, id, tripId));
    setChecking(false);
  }

  async function showExpenses(id: string) {
    setChecking(true);
    setListFailed(false);
    try {
      if (!(await reviewExpenses())) {
        setListFailed(true);
        return;
      }
      // Showing the list is useful during operator review, but it never resolves the operation.
      if (outcome !== 'review') {
        forgetExpense(recoveryKey, id);
        setPending(null);
        setOutcome(null);
      }
      setOpen(false);
    } catch {
      setListFailed(true);
    } finally {
      setChecking(false);
    }
  }

  function requireReview(current: ExpenseAttempt, reason: 'review' | 'draft') {
    // Drop the replayable form, but keep the operation for a reload before reviewing the list.
    if (reason === 'review') current.needsReview = true;
    current.remember(current.draft ? 'submit' : 'create');
    setPending(current.draft ? current.submitKey : current.createKey);
    setOutcome(reason);
    attempt.current = null;
    setRetry(false);
    setListFailed(false);
    reset();
  }

  function reset() {
    setAdvancedBy('');
    setTitle('');
    setAmount('');
    setNote('');
    setReceipt(null);
    setCategory('FOOD');
    setDate(today(timeZone));
    setError(null);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || !amount || amount === '0') {
      setError(t('fund.expenseForm.invalid'));
      return;
    }
    if (sending.current || pending) return;
    const paidAt = attempt.current ? attempt.current.input.paidAt : expenseTime(date, timeZone);
    if (paidAt === undefined) {
      setError(t('fund.expenseForm.future'));
      return;
    }
    sending.current = true;
    setError(null);
    create.mutate(paidAt, {
      onSettled: () => {
        sending.current = false;
      },
      onSuccess: () => {
        toast({
          title: t(submitNow ? 'fund.expenseForm.submitted' : 'fund.expenseForm.saved'),
          tone: 'success',
        });
        reset();
        setOpen(false);
        onSaved?.();
      },
      onError: (failure) => {
        if (
          attempt.current &&
          (attempt.current.needsReview || isApiError(failure, 'NEEDS_REVIEW'))
        ) {
          requireReview(attempt.current, 'review');
        } else if (attempt.current && uncertainExpense(failure)) {
          setRetry(true);
          setError(t('fund.expenseForm.retrySame'));
        } else if (attempt.current?.draft) {
          // A rejected submit leaves a real draft. Continue from that row, never recreate it.
          requireReview(attempt.current, 'draft');
        } else {
          clearAttempt();
          setError(t(uploading.current ? receiptError(failure) : fundError(failure)));
        }
        uploading.current = false;
      },
    });
  }

  function change(next: boolean) {
    if (sending.current || checking) return;
    setOpen(next);
    if (!next && !attempt.current) reset();
    if (next && pending && outcome !== 'draft') void checkPrevious(pending);
  }
  useImperativeHandle(ref, () => ({
    open(next) {
      opener.current = document.activeElement as HTMLElement | null;
      setCategory(next);
      change(true);
    },
  }));

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger asChild onClick={() => (opener.current = null)}>
        {trigger}
      </DialogTrigger>
      <DialogContent
        variant="card"
        title={t('fund.expenseForm.title')}
        onCloseAutoFocus={(event) => {
          if (!opener.current) return;
          event.preventDefault();
          opener.current.focus({ preventScroll: true });
        }}
      >
        {pending ? (
          <div className="grid gap-4">
            <p role="status" className="text-sm">
              {checking || !outcome
                ? t('common.loading')
                : t(`fund.expenseForm.recovery.${outcome}`)}
            </p>
            {listFailed && (
              <p role="alert" className="text-sm text-danger">
                {t('fund.kpi.incomplete')}
              </p>
            )}
            {outcome &&
              ['recorded', 'missing', 'failed', 'draft', 'review'].includes(outcome) &&
              !checking && (
                <Button onClick={() => void showExpenses(pending)}>
                  {t('fund.expenseForm.reviewList')}
                </Button>
              )}
            {(!outcome || ['unknown', 'pending', 'review'].includes(outcome)) && (
              <Button loading={checking} onClick={() => void checkPrevious(pending)}>
                {t('fund.expenseForm.checkStatus')}
              </Button>
            )}
          </div>
        ) : (
          <form onSubmit={submit} className="grid gap-4" noValidate>
            <fieldset disabled={create.isPending || retry} className="grid min-w-0 gap-4">
              <Field label={t('fund.expenseForm.name')}>
                {(control) => (
                  <Input
                    {...control}
                    value={title}
                    maxLength={200}
                    placeholder={t('fund.expenseForm.namePlaceholder')}
                    onChange={(event) => setTitle(event.target.value)}
                  />
                )}
              </Field>
              <Field label={t('fund.expenseForm.amount')}>
                {(control) => <MoneyInput {...control} value={amount} onChange={setAmount} />}
              </Field>
              {outlook && <BudgetPreview outlook={outlook} amount={BigInt(amount || '0')} />}
              <fieldset>
                <legend className="sr-only">{t('fund.expenseForm.category')}</legend>
                <div className={styles.cats}>
                  {CATEGORIES.map((item) => (
                    <label key={item.id}>
                      <input
                        type="radio"
                        name="category"
                        value={item.id}
                        checked={category === item.id}
                        onChange={(event) => {
                          setCategory(item.id);
                          motion.go(
                            event.currentTarget.nextElementSibling,
                            [
                              { transform: 'none' },
                              { transform: 'translateY(-9px) rotate(-10deg) scale(1.12)' },
                              { transform: 'translateY(0) rotate(5deg)', offset: 0.75 },
                              { transform: 'none' },
                            ],
                            { duration: 420, easing: 'ease-out' },
                          );
                        }}
                        className="sr-only"
                      />
                      <BrandIcon name={item.icon} className={styles.icon} />
                      {t(`fund.categories.${item.id}`)}
                    </label>
                  ))}
                </div>
              </fieldset>
              <details className="group">
                <summary className="flex min-h-9 w-fit cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-primary [&::-webkit-details-marker]:hidden">
                  {t('fund.expenseForm.more')}
                  <ChevronDown
                    className="size-4 transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <div className="mt-2 grid gap-4">
                  <Field label={t('fund.expenseForm.date')}>
                    {(control) => (
                      <DatePicker
                        {...control}
                        label={t('fund.expenseForm.date')}
                        value={date}
                        onChange={setDate}
                      />
                    )}
                  </Field>
                  {members.length > 0 && (
                    <AdvancerField members={members} value={advancedBy} onChange={setAdvancedBy} />
                  )}
                  <Field label={t('fund.expenseForm.note')}>
                    {(control) => (
                      <Textarea
                        {...control}
                        rows={2}
                        maxLength={1000}
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                      />
                    )}
                  </Field>
                  <ReceiptPicker file={receipt} onChange={setReceipt} />
                </div>
              </details>
              <div className={styles.tick}>
                <input
                  id="expense-submit-now"
                  type="checkbox"
                  checked={submitNow}
                  aria-describedby="expense-submit-now-hint"
                  onChange={(event) => setSubmitNow(event.target.checked)}
                />
                <div>
                  <label htmlFor="expense-submit-now" className="block font-semibold">
                    {t('fund.expenseForm.submitNow')}
                  </label>
                  <p id="expense-submit-now-hint" className="text-[13px] text-muted-foreground">
                    {t('fund.expenseForm.submitNowHint')}
                  </p>
                </div>
              </div>
            </fieldset>
            {error && (
              <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
                {error}
              </p>
            )}
            {blocked && !retry && !create.isPending && (
              <p role="status" className="rounded-xl bg-warning-soft px-3 py-2 text-sm">
                {blocked}
              </p>
            )}
            {/* Repeating an uncertain attempt only asks for its result, so it stays allowed. */}
            <Button type="submit" loading={create.isPending} disabled={Boolean(blocked) && !retry}>
              {t(retry ? 'common.retry' : 'fund.expenseForm.save')}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function RequestDialog({
  tripId,
  timeZone,
  members,
  destinations,
  allowed,
  blocked,
  trigger,
}: {
  tripId: string;
  timeZone: string;
  members: Membership[];
  destinations: Destination[];
  allowed: boolean;
  /** Why not, for those who may create one but cannot now. */
  blocked: string | null;
  trigger: ReactNode;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [due, setDue] = useState('');
  const [note, setNote] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [destinationId, setDestinationId] = useState('');
  const selected = members.filter((member) => picked.has(member.user_id));
  const validDestination = destinations.some((row) => row.id === destinationId);
  const { error, fail, clear, isVisible } = useDialogFailure(open);
  const create = useFundWrite(tripId, (repo, fund) =>
    repo.createRequest(fund, {
      title,
      note: note || null,
      dueAt: due ? zonedInstant(due, '23:59', timeZone) : null,
      destinationId,
      allocations: selected.map(({ user_id }) => ({ memberUserId: user_id, amount })),
    }),
  );

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (
      !allowed ||
      !validDestination ||
      !title.trim() ||
      !amount ||
      amount === '0' ||
      selected.length === 0
    ) {
      fail(t('fund.requestForm.invalid'));
      return;
    }
    clear();
    try {
      await create.mutateAsync(undefined);
      toast({ title: t('fund.requestForm.created'), tone: 'success' });
      if (isVisible()) setOpen(false);
      setTitle('');
      setAmount('');
      setNote('');
      setDue('');
    } catch (failure) {
      fail(t(fundError(failure)));
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setPicked(new Set(members.map((member) => member.user_id)));
          setDestinationId(destinations.find((row) => row.is_default)?.id ?? '');
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent
        variant="card"
        title={t('fund.requestForm.title')}
        description={t('fund.requestForm.description')}
      >
        <form onSubmit={(event) => void submit(event)} className="grid gap-4" noValidate>
          <Field label={t('fund.requestForm.name')}>
            {(control) => (
              <Input
                {...control}
                value={title}
                maxLength={200}
                placeholder={t('fund.requestForm.namePlaceholder')}
                onChange={(event) => setTitle(event.target.value)}
              />
            )}
          </Field>
          <Field label={t('fund.requestForm.amount')}>
            {(control) => <MoneyInput {...control} value={amount} onChange={setAmount} />}
          </Field>
          <Field label={t('fundAdvanced.contribution.destination')}>
            {(control) => (
              <select
                {...control}
                className="h-11 w-full rounded-md border border-input bg-surface px-3"
                value={validDestination ? destinationId : ''}
                onChange={(event) => setDestinationId(event.target.value)}
              >
                <option value="">{t('fundAdvanced.contribution.pickDestination')}</option>
                {destinations.map((row) => (
                  <option key={row.id} value={row.id}>
                    {[
                      row.bank_code ?? row.destination_type,
                      row.account_name,
                      row.account_number ?? row.momo_phone,
                      row.is_default && t('fundAdvanced.destinations.default'),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <fieldset>
            <legend className="mb-1.5 text-sm font-semibold">
              {t('fund.requestForm.members')}
            </legend>
            <ul className="grid gap-1 rounded-xl border border-border p-1.5">
              {members.map((member) => (
                <li key={member.user_id}>
                  <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-sm hover:bg-surface-muted">
                    <input
                      type="checkbox"
                      checked={picked.has(member.user_id)}
                      onChange={(event) =>
                        setPicked((current) => {
                          const next = new Set(current);
                          if (event.target.checked) next.add(member.user_id);
                          else next.delete(member.user_id);
                          return next;
                        })
                      }
                      className="size-4 accent-primary"
                    />
                    <span className="flex-1 font-medium">
                      {member.display_name ?? member.user_id.slice(0, 8)}
                    </span>
                    {amount && picked.has(member.user_id) && (
                      <Money value={amount} className="text-xs font-bold text-muted-foreground" />
                    )}
                  </label>
                </li>
              ))}
            </ul>
            {amount && selected.length > 0 && (
              <p className="mt-2 text-right text-sm">
                {t('fund.requestForm.total')}{' '}
                <Money
                  value={BigInt(amount) * BigInt(selected.length)}
                  className="font-extrabold"
                />
              </p>
            )}
          </fieldset>
          <Field label={t('fund.requestForm.due')}>
            {(control) => (
              <DatePicker
                {...control}
                label={t('fund.requestForm.due')}
                value={due}
                min={today(timeZone)}
                onChange={setDue}
              />
            )}
          </Field>
          <Field label={t('fund.requestForm.note')}>
            {(control) => (
              <Textarea
                {...control}
                rows={2}
                maxLength={500}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            )}
          </Field>
          {error && (
            <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}
          {!allowed && !create.isPending && (
            <p role="status" className="rounded-xl bg-warning-soft px-3 py-2 text-sm">
              {blocked ?? t('fundAdvanced.common.gone')}
            </p>
          )}
          <Button type="submit" loading={create.isPending} disabled={!allowed || !validDestination}>
            {t('fund.requestForm.save')}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EnableFundDialog({
  tripId,
  members,
  trigger,
}: {
  tripId: string;
  members: Membership[];
  trigger: ReactNode;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const owner = members.find((member) => member.role === 'OWNER');
  const [holder, setHolder] = useState(owner?.user_id ?? members[0]?.user_id ?? '');
  const [budget, setBudget] = useState('');
  const [bank, setBank] = useState('');
  const [account, setAccount] = useState('');
  const [accountName, setAccountName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const banks = useBanks(open);
  const enable = useEnableFund(tripId);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!holder || !bank || !account.trim() || !accountName.trim()) {
      setError(t('fund.enableForm.invalid'));
      return;
    }
    enable.mutate(
      {
        holderUserId: holder,
        budgetAmount: budget,
        bankCode: bank,
        accountNumber: account,
        accountName,
      },
      {
        onSuccess: () => {
          toast({ title: t('fund.enableForm.created'), tone: 'success' });
          setOpen(false);
        },
        onError: (failure) => setError(t(fundError(failure))),
      },
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent
        variant="card"
        title={t('fund.enableForm.title')}
        description={t('fund.enableForm.description')}
      >
        <form onSubmit={submit} className="grid min-w-0 gap-5" noValidate>
          <fieldset className="grid min-w-0 gap-2">
            <legend className="mb-1.5 text-sm font-semibold">{t('fund.enableForm.holder')}</legend>
            <div
              role="radiogroup"
              aria-label={t('fund.enableForm.holder')}
              className="grid max-h-52 gap-1.5 overflow-y-auto sm:grid-cols-2"
            >
              {members.map((member) => {
                const name = member.display_name ?? member.user_id.slice(0, 8);
                const checked = holder === member.user_id;
                return (
                  <label
                    key={member.user_id}
                    className={cn(
                      'flex min-w-0 cursor-pointer items-center gap-2.5 rounded-xl border border-border px-3 py-2.5 transition-colors hover:bg-surface-muted has-focus-visible:ring-3 has-focus-visible:ring-ring/25',
                      checked && 'border-primary bg-primary-soft hover:bg-primary-soft',
                    )}
                  >
                    <input
                      type="radio"
                      name="fund-holder"
                      value={member.user_id}
                      checked={checked}
                      onChange={() => setHolder(member.user_id)}
                      className="sr-only"
                    />
                    <span aria-hidden="true">
                      <MemberAvatar member={member} name={name} size="sm" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
                      {name}
                    </span>
                    {member.role === 'OWNER' && (
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {t('crew.badges.owner')}
                      </span>
                    )}
                    <Check
                      className={cn('size-4 shrink-0 text-primary', !checked && 'invisible')}
                      aria-hidden="true"
                    />
                  </label>
                );
              })}
            </div>
            <p className="text-sm text-muted-foreground">{t('fund.enableForm.holderHint')}</p>
          </fieldset>

          <Field label={t('fund.enableForm.budget')} hint={t('fund.enableForm.budgetHint')}>
            {(control) => <MoneyInput {...control} value={budget} onChange={setBudget} />}
          </Field>

          <fieldset className="grid min-w-0 gap-3 rounded-2xl bg-surface-muted p-4">
            <legend className="sr-only">{t('fund.enableForm.account')}</legend>
            <div className="flex items-start gap-3" aria-hidden="true">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface text-primary">
                <Landmark className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-ink">{t('fund.enableForm.account')}</p>
                <p className="text-xs text-muted-foreground">{t('fund.enableForm.accountHint')}</p>
              </div>
            </div>
            <Field label={t('fund.enableForm.bank')}>
              {(control) => (
                <div className="relative min-w-0">
                  <select
                    {...control}
                    value={bank}
                    onChange={(event) => setBank(event.target.value)}
                    className="h-11 w-full min-w-0 appearance-none truncate rounded-md border border-input bg-surface pr-10 pl-3.5 text-base text-foreground focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none"
                  >
                    <option value="">
                      {banks.isPending ? t('common.loading') : t('fund.enableForm.pickBank')}
                    </option>
                    {banks.data?.map((item) => (
                      <option key={item.code} value={item.code} title={item.name}>
                        {item.short_name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                </div>
              )}
            </Field>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <Field label={t('fund.enableForm.accountNumber')}>
                {(control) => (
                  <Input
                    {...control}
                    inputMode="numeric"
                    maxLength={80}
                    value={account}
                    onChange={(event) => setAccount(event.target.value)}
                  />
                )}
              </Field>
              <Field label={t('fund.enableForm.accountName')}>
                {(control) => (
                  <Input
                    {...control}
                    maxLength={150}
                    value={accountName}
                    onChange={(event) => setAccountName(event.target.value.toLocaleUpperCase('vi'))}
                  />
                )}
              </Field>
            </div>
          </fieldset>

          {error && (
            <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}
          <Button type="submit" loading={enable.isPending}>
            {t('fund.enableForm.save')}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
