import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Landmark, Plus, Power, PowerOff, Star } from 'lucide-react';
import { BadgeCheck, Pencil, TriangleAlert } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { receivingState, type Viewer } from '../advanced-model';
import {
  isAccountNumber,
  normalizeAccountNumber,
  type DestinationPatch,
} from '../advanced-repository';
import type { Bank, Destination, Fund } from '../fund-repository';
import { useBanks, useHandovers } from '../queries';
import { ActionButton, ListState, Panel } from './advanced-shared';
import { StatusChip } from './fund-shared';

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
        <Field
          label={t('fund.enableForm.accountNumber')}
          hint={t('fundAdvanced.destinations.accountHint')}
          error={numberError}
        >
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
}: {
  tripId: string;
  banks: Bank[];
  loading: boolean;
  /** No usable default yet, so the new account most likely should be it. */
  suggestDefault: boolean;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [value, setValue] = useState(EMPTY);
  const [isDefault, setIsDefault] = useState(suggestDefault);
  return (
    <ActionButton
      tripId={tripId}
      icon={Plus}
      variant="primary"
      label={t('fundAdvanced.destinations.add')}
      title={t('fundAdvanced.destinations.addTitle')}
      description={t('fundAdvanced.destinations.addBody')}
      confirmLabel={t('fundAdvanced.destinations.save')}
      ready={validRecipient(value)}
      done={t('fundAdvanced.destinations.added')}
      onOpenChange={() => {
        setValue(EMPTY);
        setIsDefault(suggestDefault);
      }}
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
}: {
  tripId: string;
  destination: Destination;
  banks: Bank[];
  loading: boolean;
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
      icon={Pencil}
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
  bankNames,
  banks,
  banksLoading,
  viewer,
  open,
}: {
  tripId: string;
  destination: Destination;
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
  return (
    <li className="grid gap-3 rounded-2xl border border-border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-muted text-muted-foreground">
          <Landmark className="size-4" aria-hidden="true" />
        </span>
        <span className="min-w-[8rem] flex-1 text-sm font-bold text-ink">{title}</span>
        {destination.is_default && destination.active && (
          <StatusChip tone="info">{t('fundAdvanced.destinations.default')}</StatusChip>
        )}
        {!destination.active ? (
          <StatusChip tone="neutral">{t('fundAdvanced.destinations.inactive')}</StatusChip>
        ) : destination.confirmed_by_holder_at ? (
          <StatusChip tone="success">{t('fundAdvanced.destinations.confirmed')}</StatusChip>
        ) : (
          <StatusChip tone="warning">{t('fundAdvanced.destinations.unconfirmed')}</StatusChip>
        )}
      </div>
      <dl className="grid gap-2 pl-11 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted-foreground">
            {bank ? t('fund.enableForm.accountNumber') : t('fundAdvanced.destinations.phone')}
          </dt>
          <dd className="font-mono font-semibold break-all text-ink">
            {(bank ? destination.account_number : destination.momo_phone) ?? '—'}
          </dd>
        </div>
        {destination.account_name && (
          <div>
            <dt className="text-xs text-muted-foreground">{t('fund.enableForm.accountName')}</dt>
            <dd className="font-semibold text-ink">{destination.account_name}</dd>
          </div>
        )}
      </dl>
      {(owner || viewer.isHolder) && (
        <div className="flex flex-wrap justify-end gap-2">
          {open && viewer.isHolder && destination.active && !destination.confirmed_by_holder_at && (
            <ActionButton
              tripId={tripId}
              icon={BadgeCheck}
              variant="primary"
              label={t(`${action('confirm')}.label`)}
              title={t(`${action('confirm')}.title`)}
              description={t(`${action('confirm')}.body`)}
              done={t(`${action('confirm')}.done`)}
              run={(repository, fund) => repository.confirmDestination(fund, destination)}
            />
          )}
          {owner && bank && (
            <EditDestination
              tripId={tripId}
              destination={destination}
              banks={banks}
              loading={banksLoading}
            />
          )}
          {owner && destination.active && !destination.is_default && (
            <ActionButton
              tripId={tripId}
              icon={Star}
              label={t(`${action('setDefault')}.label`)}
              title={t(`${action('setDefault')}.title`)}
              description={t(`${action('setDefault')}.body`)}
              done={t(`${action('setDefault')}.done`)}
              run={(repository, fund) =>
                repository.updateDestination(fund, destination, { isDefault: true })
              }
            />
          )}
          {owner && destination.active && (
            <ActionButton
              tripId={tripId}
              icon={PowerOff}
              tone="danger"
              label={t(`${action('deactivate')}.label`)}
              title={t(`${action('deactivate')}.title`)}
              description={t(`${action('deactivate')}.body`)}
              done={t(`${action('deactivate')}.done`)}
              run={(repository, fund) =>
                repository.updateDestination(fund, destination, { active: false })
              }
            />
          )}
          {owner && !destination.active && (
            <ActionButton
              tripId={tripId}
              icon={Power}
              label={t(`${action('reactivate')}.label`)}
              title={t(`${action('reactivate')}.title`)}
              description={t(`${action('reactivate')}.body`)}
              done={t(`${action('reactivate')}.done`)}
              run={(repository, fund) =>
                repository.updateDestination(fund, destination, { active: true })
              }
            />
          )}
        </div>
      )}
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
}: {
  tripId: string;
  fund: Fund;
  destinations: Destination[];
  query: { isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown };
  viewer: Viewer;
}) {
  const { t } = useTranslation();
  const open = fund.status === 'OPEN' && !viewer.archived;
  const banks = useBanks(true);
  const bankNames = new Map((banks.data ?? []).map((bank) => [bank.code, bank.short_name]));
  const state = receivingState(destinations);
  return (
    <Panel
      headingId="fund-destinations"
      icon={Landmark}
      title={t('fundAdvanced.destinations.title')}
      description={t('fundAdvanced.destinations.intro')}
      actions={
        viewer.isOwner && open ? (
          <AddDestination
            tripId={tripId}
            banks={banks.data ?? []}
            loading={banks.isPending}
            suggestDefault={state !== 'ready'}
          />
        ) : null
      }
    >
      {destinations.length === 0 ? (
        <ListState query={query} icon="qr" empty={t('fundAdvanced.destinations.empty')} />
      ) : (
        <ul aria-label={t('fundAdvanced.destinations.title')} className="grid gap-3">
          {destinations.map((destination) => (
            <DestinationRow
              key={destination.id}
              tripId={tripId}
              destination={destination}
              bankNames={bankNames}
              banks={banks.data ?? []}
              banksLoading={banks.isPending}
              viewer={viewer}
              open={open}
            />
          ))}
        </ul>
      )}
    </Panel>
  );
}

/**
 * Tells the Owner or Holder what is missing before contributions can be collected, e.g. right
 * after a hand-over switched off the previous Holder's accounts.
 */
export function ReceivingPrompt({
  tripId,
  fund,
  destinations,
  viewer,
  onOpen,
}: {
  tripId: string;
  fund: Fund;
  destinations: Destination[];
  viewer: Viewer;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const handovers = useHandovers(tripId, fund.id);
  const state = receivingState(destinations);
  if (state === 'ready' || (state === 'noDefault' && fund.setup?.step === 'READY')) return null;
  const latest = (handovers.data ?? []).find((item) => item.status === 'COMPLETED');
  const handedToMe =
    viewer.isHolder && latest?.new_holder_user_id === viewer.me && state === 'none';
  const message =
    state === 'unconfirmed'
      ? viewer.isHolder
        ? 'confirmHolder'
        : 'waitHolder'
      : state === 'noDefault'
        ? viewer.isOwner
          ? 'setDefault'
          : 'askDefault'
        : viewer.isOwner && viewer.isHolder
          ? 'addSelf'
          : viewer.isOwner
            ? 'addForHolder'
            : 'askOwner';
  return (
    <div
      role="status"
      className="flex flex-wrap items-start gap-3 rounded-[20px] border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-foreground"
    >
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-bold text-ink">{t('fundAdvanced.destinations.prompt.title')}</p>
        <p className="mt-0.5">
          {handedToMe && <>{t('fundAdvanced.destinations.prompt.afterHandover')} </>}
          {t(`fundAdvanced.destinations.prompt.${message}`)}
        </p>
      </div>
      <Button size="sm" variant="outline" onClick={onOpen}>
        <Landmark aria-hidden="true" />
        {t('fundAdvanced.destinations.prompt.open')}
      </Button>
    </div>
  );
}
