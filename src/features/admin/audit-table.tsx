import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { AuditFilter } from './admin-repository';
import { cell, PagedTable } from './components';
import { useWhen } from './use-when';
import { useAdminAudit } from './queries';

export function AuditTable({ filter, empty }: { filter: AuditFilter; empty: string }) {
  const { t } = useTranslation();
  const when = useWhen();
  const audit = useAdminAudit(filter);
  return (
    <PagedTable
      label={t('admin.audit.title')}
      columns={[
        t('admin.audit.columns.at'),
        t('admin.audit.columns.action'),
        t('admin.audit.columns.actor'),
        t('admin.audit.columns.reason'),
      ]}
      query={audit}
      empty={empty}
      row={(entry) => (
        <tr key={entry.id}>
          <td className={`${cell} align-top whitespace-nowrap tabular-nums`}>
            {when(entry.occurred_at)}
          </td>
          <td className={`${cell} align-top`}>
            <span className="block font-semibold">{t(`admin.audit.actions.${entry.action}`)}</span>
            <Link
              to={`/admin/${entry.target.type === 'TRIP' ? 'trips' : 'users'}/${entry.target.id}`}
              className="text-muted-foreground underline underline-offset-4 hover:text-foreground"
            >
              {entry.target.name ?? entry.target.id}
            </Link>
          </td>
          <td className={`${cell} align-top`}>
            {entry.actor.type === 'SYSTEM'
              ? t('admin.audit.server')
              : (entry.actor.name ?? entry.actor.id)}
          </td>
          <td className={`${cell} max-w-md align-top`}>
            <span className="block break-words whitespace-pre-wrap">{entry.reason}</span>
            {entry.correlation_id && (
              <span className="block text-xs break-all text-muted-foreground">
                {t('admin.audit.reference', { id: entry.correlation_id })}
              </span>
            )}
          </td>
        </tr>
      )}
    />
  );
}
