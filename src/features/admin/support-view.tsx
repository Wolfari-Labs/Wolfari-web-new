import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatVnd } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { FinanceSupportView, PlanSupportView, SupportView } from './admin-repository';
import { cell, Facts } from './components';
import { useWhen } from './use-when';

function Rows({
  title,
  columns,
  empty,
  children,
}: {
  title: string;
  columns: string[];
  empty: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <section className="border-t border-border">
      <h3 className="px-4 py-3 text-sm font-bold text-ink">{title}</h3>
      {empty ? (
        <p className="px-4 pb-4 text-sm text-muted-foreground">{t('admin.support.empty')}</p>
      ) : (
        <div
          role="group"
          aria-label={title}
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Keyboard users need focus here for native horizontal scrolling.
          tabIndex={0}
          className="relative overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        >
          <table
            aria-label={title}
            className={cn('w-full text-left text-sm', columns.length > 2 && 'min-w-[34rem]')}
          >
            <thead className="bg-surface-muted text-xs text-muted-foreground">
              <tr>
                {columns.map((column) => (
                  <th key={column} scope="col" className="px-4 py-2.5 font-semibold">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">{children}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Plan({ view }: { view: PlanSupportView }) {
  const { t } = useTranslation();
  const when = useWhen();
  return (
    <>
      <Rows
        title={t('admin.support.activities')}
        empty={!view.activities.length}
        columns={[t('admin.support.activity'), t('admin.audit.columns.at')]}
      >
        {view.activities.map((item) => (
          <tr key={item.id}>
            <td className={cell}>
              <span className="block font-semibold">{item.title}</span>
              {item.location_name && (
                <span className="block text-muted-foreground">{item.location_name}</span>
              )}
            </td>
            <td className={`${cell} tabular-nums`}>
              {item.starts_at && item.ends_at
                ? `${when(item.starts_at)} – ${when(item.ends_at)}`
                : item.scheduled_date
                  ? when(`${item.scheduled_date}T00:00:00+07:00`, false)
                  : t('admin.support.noTime')}
            </td>
          </tr>
        ))}
      </Rows>
      <Rows
        title={t('admin.support.members')}
        empty={!view.members.length}
        columns={[
          t('admin.users.columns.name'),
          t('admin.support.role'),
          t('admin.users.columns.joined'),
        ]}
      >
        {view.members.map((member) => (
          <tr key={member.user_id}>
            <td className={cell}>{member.name ?? member.user_id}</td>
            <td className={cell}>{t(`admin.support.roles.${member.role}`)}</td>
            <td className={`${cell} tabular-nums`}>{when(member.joined_at, false)}</td>
          </tr>
        ))}
      </Rows>
    </>
  );
}

function Finance({ view }: { view: FinanceSupportView }) {
  const { t, i18n } = useTranslation();
  const when = useWhen();
  const money = (amount: string) => formatVnd(amount, i18n.language);
  const { fund } = view;
  return (
    <>
      <Facts
        items={[
          [t('admin.support.balance'), money(fund.current_balance)],
          [
            t('admin.support.budget'),
            fund.budget_amount ? money(fund.budget_amount) : t('admin.support.notSet'),
          ],
          [t('admin.support.holder'), fund.holder_name ?? fund.holder_user_id],
        ]}
      />
      <Rows
        title={t('admin.support.contributions')}
        empty={!view.contributions.length}
        columns={[
          t('admin.users.columns.status'),
          t('admin.support.count'),
          t('admin.support.amount'),
        ]}
      >
        {view.contributions.map((row) => (
          <tr key={row.status}>
            <td className={cell}>{t(`admin.support.contribution.${row.status}`)}</td>
            <td className={`${cell} tabular-nums`}>{row.count}</td>
            <td className={`${cell} tabular-nums`}>{money(row.amount)}</td>
          </tr>
        ))}
      </Rows>
      <Rows
        title={t('admin.support.transactions')}
        empty={!view.transactions.length}
        columns={[
          t('admin.audit.columns.at'),
          t('admin.support.type'),
          t('admin.support.amount'),
          t('admin.support.after'),
        ]}
      >
        {view.transactions.map((row) => (
          <tr key={row.id}>
            <td className={`${cell} whitespace-nowrap tabular-nums`}>{when(row.created_at)}</td>
            <td className={cell}>{t(`admin.support.transaction.${row.transaction_type}`)}</td>
            <td className={`${cell} tabular-nums`}>
              {row.direction === 'IN' ? '+' : '−'}
              {money(row.amount)}
            </td>
            <td className={`${cell} tabular-nums`}>{money(row.balance_after)}</td>
          </tr>
        ))}
      </Rows>
      <Rows
        title={t('admin.support.destinations')}
        empty={!view.destinations.length}
        columns={[t('admin.support.account'), t('admin.users.columns.status')]}
      >
        {view.destinations.map((row, index) => (
          <tr key={index}>
            <td className={`${cell} tabular-nums`}>
              {row.bank_code ?? 'MoMo Sandbox'} {row.account_masked}
            </td>
            <td className={cell}>
              {t(row.active ? 'admin.support.inUse' : 'admin.support.notInUse')}
            </td>
          </tr>
        ))}
      </Rows>
    </>
  );
}

export function SupportViewResult({ view }: { view: SupportView }) {
  const { t } = useTranslation();
  return (
    <>
      {view.scope === 'PLAN' ? <Plan view={view} /> : <Finance view={view} />}
      {view.truncated && (
        <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
          {t('admin.support.truncated')}
        </p>
      )}
    </>
  );
}
