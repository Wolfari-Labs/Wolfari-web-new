import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, FileText, Paperclip, X } from 'lucide-react';
import { Receipt } from '@/components/brand/icons';
import { Button, buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { Field } from '@/components/ui/input';
import { ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { checkReceipt } from '../advanced-model';
import { RECEIPT_TYPES } from '../advanced-repository';
import type { Expense } from '../fund-repository';
import { receiptError } from '../fund-helpers';
import { useExpenseReceipt, useFundWrite } from '../queries';

const sizeLabel = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1048576).toFixed(1)} MB`;

/** Picks one JPEG, PNG or PDF receipt; it is uploaded only when the form is saved. */
export function ReceiptPicker({
  file,
  onChange,
}: {
  file: File | null;
  onChange: (file: File | null) => void;
}) {
  const { t } = useTranslation();
  const [error, setError] = useState<string | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const clear = () => {
    onChange(null);
    setError(null);
    setInputKey((key) => key + 1);
  };
  return (
    <Field
      label={t('fundAdvanced.receipt.field')}
      hint={t('fundAdvanced.receipt.hint')}
      error={error}
    >
      {(control) =>
        file ? (
          <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-muted px-3 py-2.5 text-sm">
            <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span id={control.id} className="min-w-0 flex-1 truncate font-semibold text-ink">
              {file.name}
            </span>
            <span className="text-xs text-muted-foreground">{sizeLabel(file.size)}</span>
            <button
              type="button"
              onClick={clear}
              aria-label={t('fundAdvanced.receipt.remove', { name: file.name })}
              className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-surface hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3 rounded-md border border-dashed border-input bg-surface px-3 py-2.5 has-focus-visible:border-primary has-focus-visible:ring-3 has-focus-visible:ring-ring/25">
            <input
              key={inputKey}
              {...control}
              type="file"
              accept={RECEIPT_TYPES.join(',')}
              onChange={(event) => {
                const picked = event.target.files?.[0] ?? null;
                const problem = picked ? checkReceipt(picked) : null;
                setError(problem ? t(problem) : null);
                if (problem) setInputKey((key) => key + 1);
                onChange(problem ? null : picked);
              }}
              className="sr-only"
            />
            <label
              htmlFor={control.id}
              className={buttonVariants({
                variant: 'secondary',
                size: 'sm',
                className: 'cursor-pointer',
              })}
            >
              <Paperclip aria-hidden="true" />
              {t('fundAdvanced.receipt.choose')}
            </label>
            <span className="text-sm text-muted-foreground">{t('fundAdvanced.receipt.none')}</span>
          </div>
        )
      }
    </Field>
  );
}

/** Shows the bytes the server returned; the object URL lives only while it is on screen. */
function ReceiptPreview({ file, title }: { file: Blob; title: string }) {
  const { t } = useTranslation();
  const image = useRef<HTMLImageElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const pdf = file.type === 'application/pdf';
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (image.current) image.current.src = url;
    if (frame.current) frame.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const download = () => {
    const url = URL.createObjectURL(file);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `receipt.${pdf ? 'pdf' : file.type === 'image/png' ? 'png' : 'jpg'}`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div className="grid gap-3">
      {pdf ? (
        <iframe
          ref={frame}
          title={t('fundAdvanced.receipt.alt', { title })}
          className="h-[60dvh] w-full rounded-xl border border-border bg-white"
        />
      ) : (
        <img
          ref={image}
          alt={t('fundAdvanced.receipt.alt', { title })}
          className="max-h-[60dvh] w-full rounded-xl border border-border bg-surface-muted object-contain"
        />
      )}
      <Button variant="outline" size="sm" className="justify-self-end" onClick={download}>
        <Download aria-hidden="true" />
        {t('fundAdvanced.receipt.download')}
      </Button>
    </div>
  );
}

/** Opens the current receipt of an expense; any current member may read it. */
export function ReceiptViewer({ expense }: { expense: Expense }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const receipt = useExpenseReceipt(expense.id, expense.version, open);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={t('fundAdvanced.receipt.viewFor', { title: expense.title })}
          title={t('fundAdvanced.receipt.view')}
          className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 font-semibold text-primary hover:bg-primary-soft focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none"
        >
          <Receipt className="size-3.5" aria-hidden="true" />
          {t('fundAdvanced.receipt.view')}
        </button>
      </DialogTrigger>
      <DialogContent title={t('fundAdvanced.receipt.viewTitle')} description={expense.title}>
        {receipt.isPending ? (
          <Skeleton className="h-72 rounded-xl" />
        ) : receipt.isError ? (
          <ErrorState error={receipt.error} onRetry={() => void receipt.refetch()} />
        ) : (
          <ReceiptPreview file={receipt.data} title={expense.title} />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Uploads a receipt and binds it to a DRAFT expense (its creator or the Owner). */
export function AttachReceipt({ tripId, expense }: { tripId: string; expense: Expense }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const attach = useFundWrite(tripId, async (repository, fund, picked: File) => {
    const staged = await repository.uploadReceipt(fund.id, picked);
    await repository.attachReceipt(fund, expense, staged.object_key);
  });
  const label = expense.receipt_available
    ? t('fundAdvanced.receipt.replace')
    : t('fundAdvanced.receipt.attach');

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!file) return;
    attach.mutate(file, {
      onSuccess: () => {
        toast({ title: t('fundAdvanced.receipt.attached'), tone: 'success' });
        setOpen(false);
        setFile(null);
      },
      onError: (failure) => setError(t(receiptError(failure))),
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setError(null);
        if (!next) setFile(null);
      }}
    >
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={t('fundAdvanced.receipt.attachFor', { title: expense.title })}
          title={label}
          className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none"
        >
          <Paperclip className="size-4" aria-hidden="true" />
        </button>
      </DialogTrigger>
      <DialogContent title={label} description={t('fundAdvanced.receipt.attachDescription')}>
        <form className="grid gap-4" onSubmit={submit} noValidate>
          <ReceiptPicker file={file} onChange={setFile} />
          {error && (
            <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              {t('fundAdvanced.common.cancel')}
            </Button>
            <Button type="submit" loading={attach.isPending} disabled={!file}>
              {t('fundAdvanced.receipt.save')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
