import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react';
import { Field, Input } from '@/components/ui/input';
import { receivingState, type Viewer } from '../advanced-model';
import {
  isAccountNumber,
  normalizeAccountNumber,
  type DestinationPatch,
} from '../advanced-repository';
import type { Bank, Destination, Fund } from '../fund-repository';
import { useBanks, type Loadable } from '../queries';
import { cn } from '@/lib/utils';
import { useFundMotion } from '../fund-motion';
import { ActionButton, ListState } from './advanced-shared';
import styles from './fund.module.css';

interface Recipient {
  bankCode: string;
  accountNumber: string;
  accountName: string;
}
const EMPTY: Recipient = { bankCode: '', accountNumber: '', accountName: '' };
const recipientOf = (destination: Destination): Recipient => ({
  bankCode: destination.bank_code ?? '',
  accountNumber: destination.account_number ?? '',
  accountName: destination.account_name ?? '',
});
const validRecipient = (value: Recipient) =>
  Boolean(value.bankCode) &&
  isAccountNumber(normalizeAccountNumber(value.accountNumber)) &&
  Boolean(value.accountName.trim());

/** Bank, account number and account holder, checked the way the server checks them. */
function RecipientFields({
  banks,
  loading,
  value,
  onChange,
}: {
  banks: Bank[];
  loading: boolean;
  value: Recipient;
  onChange: (value: Recipient) => void;
}) {
  const { t } = useTranslation();
  const number = normalizeAccountNumber(value.accountNumber);
  const numberError =
    value.accountNumber && !isAccountNumber(number)
      ? t('fundAdvanced.destinations.accountInvalid')
      : undefined;
  return (
    <div className="grid min-w-0 gap-3">
      <Field label={t('fund.enableForm.bank')}>
        {(control) => (
          <div className="relative min-w-0">
            <select
              {...control}
              value={value.bankCode}
              onChange={(event) => onChange({ ...value, bankCode: event.target.value })}
              className="h-11 w-full min-w-0 appearance-none truncate rounded-md border border-input bg-surface pr-10 pl-3.5 text-base text-foreground focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none"
            >
              <option value="">
                {loading ? t('common.loading') : t('fund.enableForm.pickBank')}
              </option>
              {banks.map((bank) => (
                <option key={bank.code} value={bank.code} title={bank.name}>
                  {bank.short_name}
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
        <Field label={t('fund.enableForm.accountNumber')} error={numberError}>
          {(control) => (
            <Input
              {...control}
              value={value.accountNumber}
              maxLength={30}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => onChange({ ...value, accountNumber: event.target.value })}
            />
          )}
        </Field>
        <Field label={t('fund.enableForm.accountName')}>
          {(control) => (
            <Input
              {...control}
              value={value.accountName}
              maxLength={150}
              autoComplete="off"
              onChange={(event) =>
                onChange({ ...value, accountName: event.target.value.toLocaleUpperCase('vi') })
              }
            />
          )}
        </Field>
      </div>
    </div>
  );
}

function AddDestination({
  tripId,
  banks,
  loading,
  suggestDefault,
  available,
  open,
  onOpenChange,
}: {
  tripId: string;
  banks: Bank[];
  loading: boolean;
  /** No usable default yet, so the new account most likely should be it. */
  suggestDefault: boolean;
  available: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [value, setValue] = useState(EMPTY);
  const [isDefault, setIsDefault] = useState(suggestDefault);
  // The task box opens this dialog as well, so it starts afresh whoever opened it.
  const [shown, setShown] = useState(open);
  if (shown !== open) {
    setShown(open);
    setValue(EMPTY);
    setIsDefault(suggestDefault);
  }
  return (
    <ActionButton
      tripId={tripId}
      available={available}
      open={open}
      label={t('fundAdvanced.destinations.add')}
      title={t('fundAdvanced.destinations.addTitle')}
      description={t('fundAdvanced.destinations.addBody')}
      confirmLabel={t('fundAdvanced.destinations.save')}
      ready={validRecipient(value)}
      done={t('fundAdvanced.destinations.added')}
      onOpenChange={onOpenChange}
      run={(repository, fund) => repository.createDestination(fund, { ...value, isDefault })}
    >
      <RecipientFields banks={banks} loading={loading} value={value} onChange={setValue} />
      <div className="flex items-start gap-3 text-sm">
        <input
          id={`${id}-default`}
          type="checkbox"
          checked={isDefault}
          aria-describedby={`${id}-default-hint`}
          onChange={(event) => setIsDefault(event.target.checked)}
          className="mt-0.5 size-4 accent-primary"
        />
        <div>
          <label htmlFor={`${id}-default`} className="font-semibold">
            {t('fundAdvanced.destinations.makeDefault')}
          </label>
          <p id={`${id}-default-hint`} className="text-xs text-muted-foreground">
            {t('fundAdvanced.destinations.makeDefaultHint')}
          </p>
        </div>
      </div>
    </ActionButton>
  );
}

function EditDestination({
  tripId,
  destination,
  banks,
  loading,
  available,
}: {
  tripId: string;
  destination: Destination;
  banks: Bank[];
  loading: boolean;
  available: boolean;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState(() => recipientOf(destination));
  const before = recipientOf(destination);
  // Only what changed is sent; an unchanged form has nothing to save.
  const patch: DestinationPatch = {
    ...(value.bankCode !== before.bankCode ? { bankCode: value.bankCode } : {}),
    ...(normalizeAccountNumber(value.accountNumber) !== before.accountNumber
      ? { accountNumber: value.accountNumber }
      : {}),
    ...(value.accountName.trim() !== before.accountName ? { accountName: value.accountName } : {}),
  };
  return (
    <ActionButton
      tripId={tripId}
      available={available}
      label={t('fundAdvanced.destinations.edit')}
      title={t('fundAdvanced.destinations.editTitle')}
      description={t('fundAdvanced.destinations.editBody')}
      confirmLabel={t('fundAdvanced.destinations.save')}
      ready={validRecipient(value) && Object.keys(patch).length > 0}
      done={t('fundAdvanced.destinations.saved')}
      onOpenChange={() => setValue(recipientOf(destination))}
      run={(repository, fund) => repository.updateDestination(fund, destination, patch)}
    >
      <RecipientFields banks={banks} loading={loading} value={value} onChange={setValue} />
    </ActionButton>
  );
}

function DestinationRow({
  tripId,
  destination,
  index,
  bankNames,
  banks,
  banksLoading,
  viewer,
  open,
}: {
  tripId: string;
  destination: Destination;
  index: number;
  bankNames: Map<string, string>;
  banks: Bank[];
  banksLoading: boolean;
  viewer: Viewer;
  open: boolean;
}) {
  const { t } = useTranslation();
  const bank = destination.destination_type === 'VIETQR';
  const title = bank
    ? `${bankNames.get(destination.bank_code ?? '') ?? destination.bank_code ?? ''} (${destination.bank_code ?? '—'})`
    : t('fundAdvanced.destinations.momo');
  const action = (key: 'setDefault' | 'deactivate' | 'reactivate' | 'confirm') =>
    `fundAdvanced.destinations.actions.${key}` as const;
  const owner = viewer.isOwner && open;
  const active = destination.active;
  const confirmed = Boolean(destination.confirmed_by_holder_at);
  const motion = useFundMotion();
  const card = useRef<HTMLDivElement>(null);
  // The card turns over when it is switched off, on, confirmed or made the default.
  const face = [active, confirmed, destination.is_default].join();
  const last = useRef(face);
  useLayoutEffect(() => {
    if (last.current === face) return;
    last.current = face;
    motion.go(
      card.current,
      [
        { transform: 'perspective(700px) rotateX(-70deg)', opacity: 0.4 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 420 },
    );
  }, [face, motion]);
  const number = (bank ? destination.account_number : destination.momo_phone) ?? '—';
  // Where the task box leads: the account the Holder confirms, or one the Owner may make the default.
  const todo =
    open &&
    active &&
    ((viewer.isHolder && !confirmed) || (owner && confirmed && !destination.is_default));
  return (
    <li data-part={todo ? 'account-todo' : undefined} className="rounded-[20px]">
      <div
        ref={card}
        className={cn(styles.bank, !active ? styles.off : index % 2 === 1 && styles.alt)}
      >
        <p className={styles.nm}>{title}</p>
        <p className={cn(styles.no, 'break-all tabular-nums')}>
          {number.replace(/(.{4})(?=.)/g, '$1 ')}
        </p>
        <div className={styles.ow}>
          {destination.account_name && <span>{destination.account_name}</span>}
          {destination.is_default && active && (
            <span className={styles.tagw}>{t('fundAdvanced.destinations.default')}</span>
          )}
          <span className={cn(styles.tagw, active && !confirmed && styles.wt)}>
            {t(
              !active
                ? 'fundAdvanced.destinations.inactive'
                : confirmed
                  ? 'fundAdvanced.destinations.confirmed'
                  : 'fundAdvanced.destinations.unconfirmed',
            )}
          </span>
        </div>
      </div>
      <div className={cn(styles.acts, 'empty:hidden')}>
        <ActionButton
          tripId={tripId}
          available={open && viewer.isHolder && active && !confirmed}
          variant="primary"
          label={t(`${action('confirm')}.label`)}
          title={t(`${action('confirm')}.title`)}
          description={t(`${action('confirm')}.body`)}
          basis={Object.values(recipientOf(destination)).join('|')}
          done={t(`${action('confirm')}.done`)}
          run={(repository, fund) => repository.confirmDestination(fund, destination)}
        />
        <EditDestination
          tripId={tripId}
          destination={destination}
          banks={banks}
          loading={banksLoading}
          available={owner && bank}
        />
        <ActionButton
          tripId={tripId}
          available={owner && active && !destination.is_default}
          label={t(`${action('setDefault')}.label`)}
          title={t(`${action('setDefault')}.title`)}
          description={t(`${action('setDefault')}.body`)}
          done={t(`${action('setDefault')}.done`)}
          run={(repository, fund) =>
            repository.updateDestination(fund, destination, { isDefault: true })
          }
        />
        <ActionButton
          tripId={tripId}
          available={owner && active}
          variant="ghost"
          tone="danger"
          label={t(`${action('deactivate')}.label`)}
          title={t(`${action('deactivate')}.title`)}
          description={t(`${action('deactivate')}.body`)}
          done={t(`${action('deactivate')}.done`)}
          run={(repository, fund) =>
            repository.updateDestination(fund, destination, { active: false })
          }
        />
        <ActionButton
          tripId={tripId}
          available={owner && !active}
          label={t(`${action('reactivate')}.label`)}
          title={t(`${action('reactivate')}.title`)}
          description={t(`${action('reactivate')}.body`)}
          done={t(`${action('reactivate')}.done`)}
          run={(repository, fund) =>
            repository.updateDestination(fund, destination, { active: true })
          }
        />
      </div>
    </li>
  );
}

/**
 * Receiving accounts (Thông tin nhận tiền): the Owner adds, edits, switches off or picks the
 * default account; the Holder confirms an account is theirs before money is collected into it.
 */
export function DestinationPanel({
  tripId,
  fund,
  destinations,
  query,
  viewer,
  adding,
  onAdding,
}: {
  tripId: string;
  fund: Fund;
  destinations: Destination[];
  query: Loadable;
  viewer: Viewer;
  /** The dialog for a new account is open. */
  adding: boolean;
  onAdding: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const open = fund.status === 'OPEN' && !viewer.archived;
  const banks = useBanks(true);
  const bankNames = new Map((banks.data ?? []).map((bank) => [bank.code, bank.short_name]));
  const state = receivingState(destinations);
  return (
    <section
      aria-labelledby="fund-destinations"
      className={styles.card}
      data-slide=""
      data-part="accounts"
    >
      <div className={styles.sh}>
        <h3 id="fund-destinations">{t('fundAdvanced.destinations.title')}</h3>
        <AddDestination
          tripId={tripId}
          banks={banks.data ?? []}
          loading={banks.isPending}
          suggestDefault={state !== 'ready'}
          available={viewer.isOwner && open}
          open={adding}
          onOpenChange={onAdding}
        />
      </div>
      {destinations.length === 0 ? (
        <ListState query={query} icon="qr" empty={t('fundAdvanced.destinations.empty')} />
      ) : (
        <ul aria-label={t('fundAdvanced.destinations.title')} className={styles.accs}>
          {destinations.map((destination, index) => (
            <DestinationRow
              key={destination.id}
              tripId={tripId}
              destination={destination}
              index={index}
              bankNames={bankNames}
              banks={banks.data ?? []}
              banksLoading={banks.isPending}
              viewer={viewer}
              open={open}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
