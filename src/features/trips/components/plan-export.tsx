import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { FileDown, Info, Trash2 } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { pdfErrorKey, planFileName, saveFile, usePlanPdf, usePlanXlsx } from '../plan-pdf';
import { MAX_SAVED, useRemoveExport, useSavedExports } from '../saved-exports';
import type { Trip } from '../trips-repository';

/** One kind of file: its name, what it holds and a button to download it. */
function ExportCard({
  icon,
  name,
  contents,
  label,
  making,
  done,
  file,
  error,
}: {
  icon: ReactNode;
  name: string;
  contents: string;
  label: string;
  making: string;
  done: string;
  file: { isPending: boolean; isSuccess: boolean; mutate: () => void };
  error: string | null;
}) {
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-border p-4 sm:p-5">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary-soft-foreground [&_svg]:size-6">
          {icon}
        </span>
        <div className="grid min-w-0 flex-1 basis-56 gap-0.5">
          <p className="truncate text-[15px] font-bold text-ink">{name}</p>
          <p className="text-sm text-muted-foreground">{contents}</p>
        </div>
        <Button loading={file.isPending} onClick={() => file.mutate()}>
          {!file.isPending && <FileDown aria-hidden="true" />}
          {file.isPending ? making : label}
        </Button>
      </div>
      <p role="status" className="sr-only">
        {file.isPending ? making : file.isSuccess ? done : ''}
      </p>
      {error && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

const size = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

function SavedFiles({ trip }: { trip: Trip }) {
  const { t, i18n } = useTranslation();
  const files = useSavedExports(trip.id);
  const remove = useRemoveExport();
  // A browser without storage keeps nothing, so there is nothing to show or promise.
  if (!files.data) return null;
  return (
    <section aria-labelledby="saved-exports" className="grid gap-2.5">
      <div>
        <h4 id="saved-exports" className="text-[15px] font-bold text-ink">
          {t('tripAccount.savedFiles.title')}
        </h4>
        <p className="text-sm text-muted-foreground">
          {t('tripAccount.savedFiles.hint', { count: MAX_SAVED })}
        </p>
      </div>
      {files.data.length ? (
        <ul className="divide-y divide-border rounded-2xl border border-border">
          {files.data.map((file) => {
            const Icon = file.name.endsWith('.xlsx') ? FileSpreadsheet : FileText;
            return (
              <li key={file.id} className="flex items-center gap-3 py-2 pr-2 pl-4">
                <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">{file.name}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {new Intl.DateTimeFormat(i18n.language, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }).format(file.createdAt)}
                    {' · '}
                    {size(file.blob.size)}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t('tripAccount.savedFiles.again', { name: file.name })}
                  onClick={() => saveFile(file.blob, file.name)}
                >
                  <FileDown aria-hidden="true" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={remove.isPending}
                  aria-label={t('tripAccount.savedFiles.remove', { name: file.name })}
                  onClick={() =>
                    remove.mutate(file.id, {
                      onError: () =>
                        toast({ title: t('tripAccount.savedFiles.error'), tone: 'error' }),
                    })
                  }
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-2xl border border-dashed border-border px-4 py-5 text-center text-sm text-muted-foreground">
          {t('tripAccount.savedFiles.empty')}
        </p>
      )}
    </section>
  );
}

/** Settings → Export: the plan as PDF or Excel, and the files made on this device before. */
export function PlanExport({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const pdf = usePlanPdf(trip);
  const xlsx = usePlanXlsx(trip);
  return (
    <div className="grid gap-4">
      <ExportCard
        icon={<FileText aria-hidden="true" />}
        name={planFileName(trip, 'pdf')}
        contents={t('tripAccount.pdf.contents')}
        label={t('tripAccount.pdf.download')}
        making={t('tripAccount.pdf.making')}
        done={t('tripAccount.pdf.done')}
        file={pdf}
        error={pdf.isError ? t(pdfErrorKey(pdf.error)) : null}
      />
      <ExportCard
        icon={<FileSpreadsheet aria-hidden="true" />}
        name={planFileName(trip, 'xlsx')}
        contents={t('tripAccount.xlsx.contents')}
        label={t('tripAccount.xlsx.download')}
        making={t('tripAccount.xlsx.making')}
        done={t('tripAccount.xlsx.done')}
        file={xlsx}
        error={xlsx.isError ? t(errorMessageKey(xlsx.error)) : null}
      />
      <div className="flex gap-3 rounded-2xl bg-surface-muted px-4 py-3 text-sm text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p>{t('tripAccount.pdf.privacy')}</p>
      </div>
      <SavedFiles trip={trip} />
    </div>
  );
}
