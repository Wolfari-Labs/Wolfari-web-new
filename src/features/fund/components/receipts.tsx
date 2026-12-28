import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { UseQueryResult } from '@tanstack/react-query';
import { Download, FileText, Paperclip, X } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { Field } from '@/components/ui/input';
import { ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { checkReceipt } from '../advanced-model';
import { RECEIPT_TYPES } from '../advanced-repository';
import type { Contribution, Expense } from '../fund-repository';
import { receiptError, useDialogFailure } from '../fund-helpers';
import { useContributionEvidence, useExpenseReceipt, useFundWrite } from '../queries';
import styles from './fund.module.css';

const sizeLabel = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1048576).toFixed(1)} MB`;

/** Picks one JPEG, PNG or PDF receipt; it is uploaded only when the form is saved. */
export function ReceiptPicker({
  file,
  onChange,
  label,
  hint,
}: {
  file: File | null;
  onChange: (file: File | null) => void;
  label?: string;
  hint?: string;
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
      label={label ?? t('fundAdvanced.receipt.field')}
      hint={hint ?? t('fundAdvanced.receipt.hint')}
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
      <div className={styles.prn}>
        <div className={styles.slot} aria-hidden="true" />
        <div className={styles.mouth}>
          <div className={styles.receipt}>
            {pdf ? (
              <iframe
                ref={frame}
                title={t('fundAdvanced.receipt.alt', { title })}
                className="h-[52dvh] w-full bg-white"
              />
            ) : (
              <img
                ref={image}
                alt={t('fundAdvanced.receipt.alt', { title })}
                className="mx-auto max-h-[52dvh] max-w-full object-contain"
              />
            )}
          </div>
        </div>
      </div>
      <Button variant="ghost" size="sm" className="justify-self-center" onClick={download}>
        <Download aria-hidden="true" />
        {t('fundAdvanced.receipt.download')}
      </Button>
    </div>
  );
}

type FileQuery = Pick<UseQueryResult<Blob>, 'isPending' | 'isError' | 'error' | 'data' | 'refetch'>;

/** A small link that opens a private file, read only while someone looks at it. */
function FileViewer({
  link,
  linkFor,
  title,
  subject,
  open,
  onOpenChange,
  file,
}: {
  link: string;
  linkFor: string;
  title: string;
  /** What the file belongs to, for its text alternative. */
  subject: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  file: FileQuery;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <button type="button" aria-label={linkFor}>
          {link}
        </button>
      </DialogTrigger>
      <DialogContent variant="card" title={title}>
        {file.data ? (
          <ReceiptPreview file={file.data} title={subject} />
        ) : file.isError ? (
          <ErrorState error={file.error} onRetry={() => void file.refetch()} />
        ) : (
          <Skeleton className="h-72 rounded-xl" />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Opens the current receipt of an expense; any current member may read it. */
export function ReceiptViewer({ expense }: { expense: Expense }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const file = useExpenseReceipt(expense.id, expense.version, open);
  const { title } = expense;
  return (
    <FileViewer
      link={t('fundAdvanced.receipt.view')}
      linkFor={t('fundAdvanced.receipt.viewFor', { title })}
      title={t('fundAdvanced.receipt.viewTitle', { title })}
      subject={title}
      open={open}
      onOpenChange={setOpen}
      file={file}
    />
  );
}

/** Opens what a member attached to a reported transfer; only they and the Holder may read it. */
export function EvidenceViewer({
  contribution,
  name,
}: {
  contribution: Contribution;
  name: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const file = useContributionEvidence(contribution, open);
  return (
    <FileViewer
      link={t('fundAdvanced.evidence.view')}
      linkFor={t('fundAdvanced.evidence.viewFor', { name })}
      title={t('fundAdvanced.evidence.view')}
      subject={t('fundAdvanced.evidence.subject', { name })}
      open={open}
      onOpenChange={setOpen}
      file={file}
    />
  );
}

/** Uploads a receipt and binds it to a DRAFT expense (its creator or the Owner). */
export function AttachReceipt({
  tripId,
  expense,
  available,
}: {
  tripId: string;
  expense: Expense;
  /** The expense is still a draft. An open dialog stays and says when it no longer is. */
  available: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const { error, fail, clear, isVisible } = useDialogFailure(open);
  const attach = useFundWrite(tripId, async (repository, fund, picked: File) => {
    const staged = await repository.uploadReceipt(fund.id, picked);
    await repository.attachReceipt(fund, expense, staged.object_key);
  });
  const label = expense.receipt_available
    ? t('fundAdvanced.receipt.replace')
    : t('fundAdvanced.receipt.attach');

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!file) return;
    clear();
    try {
      await attach.mutateAsync(file);
      toast({ title: t('fundAdvanced.receipt.attached'), tone: 'success' });
      if (isVisible()) setOpen(false);
      setFile(null);
    } catch (failure) {
      fail(t(receiptError(failure)));
    }
  }

  if (!available && !open) return null;
  const gone = !available && !attach.isPending;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        clear();
        if (!next) setFile(null);
      }}
    >
      {available && (
        <DialogTrigger asChild>
          <button
            type="button"
            aria-label={t('fundAdvanced.receipt.attachFor', { title: expense.title })}
          >
            {label}
          </button>
        </DialogTrigger>
      )}
      <DialogContent
        variant="card"
        title={label}
        description={t('fundAdvanced.receipt.attachDescription')}
      >
        <form className="grid gap-4" onSubmit={(event) => void submit(event)} noValidate>
          <ReceiptPicker file={file} onChange={setFile} />
          {error && (
            <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}
          {gone && (
            <p role="status" className="rounded-xl bg-warning-soft px-3 py-2 text-sm">
              {t('fundAdvanced.common.gone')}
            </p>
          )}
          <Button type="submit" loading={attach.isPending} disabled={!file || gone}>
            {t('fundAdvanced.receipt.save')}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
