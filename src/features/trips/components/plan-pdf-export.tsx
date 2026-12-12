import { useTranslation } from 'react-i18next';
import { FileText } from 'lucide-react';
import { FileDown, Info } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { pdfErrorKey, pdfFileName, usePlanPdf } from '../plan-pdf';
import type { Trip } from '../trips-repository';

/** Settings → Export: what the PDF holds, and a button to download it. */
export function PlanPdfExport({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const pdf = usePlanPdf(trip);
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-border p-4 sm:p-5">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary-soft-foreground">
          <FileText className="size-6" aria-hidden="true" />
        </span>
        <div className="grid min-w-0 flex-1 basis-56 gap-0.5">
          <p className="truncate text-[15px] font-bold text-ink">{pdfFileName(trip)}</p>
          <p className="text-sm text-muted-foreground">{t('tripAccount.pdf.contents')}</p>
        </div>
        <Button loading={pdf.isPending} onClick={() => pdf.mutate()}>
          {!pdf.isPending && <FileDown aria-hidden="true" />}
          {pdf.isPending ? t('tripAccount.pdf.making') : t('tripAccount.pdf.download')}
        </Button>
      </div>
      <p role="status" className="sr-only">
        {pdf.isPending
          ? t('tripAccount.pdf.making')
          : pdf.isSuccess
            ? t('tripAccount.pdf.done')
            : ''}
      </p>
      {pdf.isError && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
          {t(pdfErrorKey(pdf.error))}
        </p>
      )}
      <div className="flex gap-3 rounded-2xl bg-surface-muted px-4 py-3 text-sm text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p>{t('tripAccount.pdf.privacy')}</p>
      </div>
    </div>
  );
}
