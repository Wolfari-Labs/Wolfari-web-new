import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, NotebookPen, Plus } from 'lucide-react';
import { Pencil, Trash2 } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { Dialog, DialogActions, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { Field, Textarea } from '@/components/ui/input';
import { ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import type { Membership } from '@/features/trips/trips-repository';
import { formatWhen } from '../advanced-model';
import { NOTE_MAX_LENGTH, type FinancialNote, type NoteInput } from '../advanced-repository';
import { fundError, useFailureToast, type People } from '../fund-helpers';
import { sum } from '../fund-model';
import { useFundWrite, useNotes } from '../queries';
import { MoneyInput } from './fund-dialogs';
import { Money, Person } from './fund-shared';

/** The start of a note, to tell its buttons apart for screen readers. */
const excerpt = (text: string) => (text.length > 40 ? `${text.slice(0, 40).trimEnd()}…` : text);

/** Writes a new note, or changes the one given. */
function NoteDialog({
  tripId,
  note,
  members,
  people,
  trigger,
}: {
  tripId: string;
  note?: FinancialNote;
  /** Active members: the only ones who can be named as the new payer. */
  members: Membership[];
  people: People;
  trigger: ReactNode;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [payer, setPayer] = useState('');
  const [error, setError] = useState<string | null>(null);
  const save = useFundWrite(tripId, (repo, fund, input: NoteInput) =>
    note ? repo.updateNote(fund, note, input) : repo.createNote(fund, input),
  );
  // A payer who has since left stays selectable on their own note, so an edit keeps them.
  const payers = members.map((member) => member.user_id);
  if (note?.payer_user_id && !payers.includes(note.payer_user_id)) payers.push(note.payer_user_id);

  function fill(next: boolean) {
    setOpen(next);
    setDescription(next ? (note?.description ?? '') : '');
    setAmount(next ? (note?.amount ?? '') : '');
    setPayer(next ? (note?.payer_user_id ?? '') : '');
    setError(null);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!description.trim()) {
      setError(t('fundAdvanced.notes.form.invalid'));
      return;
    }
    save.mutate(
      { description, amount: amount || null, payerUserId: payer || null },
      {
        onSuccess: () => {
          toast({
            title: t(note ? 'fundAdvanced.notes.done.update' : 'fundAdvanced.notes.done.create'),
            tone: 'success',
          });
          fill(false);
        },
        onError: (failure) => setError(t(fundError(failure))),
      },
    );
  }

  return (
    <Dialog open={open} onOpenChange={fill}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent
        title={t(note ? 'fundAdvanced.notes.form.editTitle' : 'fundAdvanced.notes.form.title')}
        description={t('fundAdvanced.notes.form.description')}
      >
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <Field label={t('fundAdvanced.notes.form.text')}>
            {(control) => (
              <Textarea
                {...control}
                rows={3}
                maxLength={NOTE_MAX_LENGTH}
                value={description}
                placeholder={t('fundAdvanced.notes.form.textPlaceholder')}
                onChange={(event) => setDescription(event.target.value)}
              />
            )}
          </Field>
          <Field label={t('fundAdvanced.notes.form.amount')}>
            {(control) => <MoneyInput {...control} value={amount} onChange={setAmount} />}
          </Field>
          <Field label={t('fundAdvanced.notes.form.payer')}>
            {(control) => (
              <div className="relative min-w-0">
                <select
                  {...control}
                  value={payer}
                  onChange={(event) => setPayer(event.target.value)}
                  className="h-11 w-full min-w-0 appearance-none truncate rounded-md border border-input bg-surface pr-10 pl-3.5 text-base text-foreground focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none"
                >
                  <option value="">{t('fundAdvanced.notes.form.noPayer')}</option>
                  {payers.map((userId) => (
                    <option key={userId} value={userId}>
                      {people.name(userId)}
                      {userId === people.me ? ` (${t('fund.you')})` : ''}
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
          {error && (
            <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}
          <Button type="submit" loading={save.isPending}>
            {t('fundAdvanced.notes.form.save')}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteNote({ tripId, note }: { tripId: string; note: FinancialNote }) {
  const { t } = useTranslation();
  const failed = useFailureToast();
  const [open, setOpen] = useState(false);
  const remove = useFundWrite(tripId, (repo, fund) => repo.deleteNote(fund, note));
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={t('fundAdvanced.notes.delete', { text: excerpt(note.description) })}
          className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-danger-soft hover:text-danger"
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </button>
      </DialogTrigger>
      <DialogContent
        title={t('fundAdvanced.notes.deleteTitle')}
        description={t('fundAdvanced.notes.deleteBody')}

        badge={{ icon: 'trash', tone: 'danger' }}
      >
        <DialogActions>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            {t('common.cancel')}
          </Button>
          <Button
            type="button"
            variant="danger"
            loading={remove.isPending}
            onClick={() =>
              remove.mutate(undefined, {
                onSuccess: () => {
                  toast({ title: t('fundAdvanced.notes.done.delete'), tone: 'success' });
                  setOpen(false);
                },
                onError: failed,
              })
            }
          >
            {t('fundAdvanced.notes.deleteConfirm')}
          </Button>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}

/**
 * What the group paid for outside the Fund, kept so everyone sees the whole picture. Notes never
 * touch the balance. Any member adds one while the Fund is open; its writer or the Owner changes it.
 */
export function NoteList({
  tripId,
  fundId,
  open,
  isOwner,
  members,
  people,
  timeZone,
}: {
  tripId: string;
  fundId: string;
  /** The Fund still takes writes. */
  open: boolean;
  isOwner: boolean;
  members: Membership[];
  people: People;
  timeZone: string;
}) {
  const { t, i18n } = useTranslation();
  const notes = useNotes(tripId, fundId);
  const list = notes.data ?? [];
  const total = sum(list.flatMap((note) => (note.amount ? [note.amount] : [])));

  return (
    <section aria-labelledby="fund-notes-title" className="grid gap-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3
            id="fund-notes-title"
            className="flex items-center gap-2 text-base font-extrabold text-ink"
          >
            <NotebookPen className="size-4 text-primary" aria-hidden="true" />
            {t('fundAdvanced.notes.title')}
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">{t('fundAdvanced.notes.intro')}</p>
        </div>
        {total > 0n && (
          <span className="rounded-full bg-surface-muted px-3 py-1 text-xs font-bold text-ink">
            {t('fundAdvanced.notes.total')} <Money value={total} />
          </span>
        )}
        {open && (
          <NoteDialog
            tripId={tripId}
            members={members}
            people={people}
            trigger={
              <Button size="sm" variant="outline">
                <Plus aria-hidden="true" />
                {t('fundAdvanced.notes.add')}
              </Button>
            }
          />
        )}
      </div>

      {notes.isError ? (
        <ErrorState error={notes.error} onRetry={() => void notes.refetch()} />
      ) : notes.isPending ? (
        <Skeleton className="h-20 rounded-[20px]" />
      ) : list.length === 0 ? (
        <p className="rounded-[20px] border border-dashed border-border px-5 py-6 text-center text-sm text-muted-foreground">
          {t('fundAdvanced.notes.empty')}
        </p>
      ) : (
        <ul className="grid gap-3">
          {list.map((note) => {
            const editable = open && (note.created_by_user_id === people.me || isOwner);
            return (
              <li
                key={note.id}
                className="flex flex-wrap items-start gap-3 rounded-[20px] border border-border bg-surface p-4 sm:flex-nowrap"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold break-words whitespace-pre-line text-ink">
                    {note.description}
                  </p>
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    {note.payer_user_id && (
                      <>
                        <span>{t('fundAdvanced.notes.paidBy')}</span>
                        <Person userId={note.payer_user_id} people={people} size="xs" />
                        <span aria-hidden="true">·</span>
                      </>
                    )}
                    <span>
                      {t('fundAdvanced.notes.writtenBy', {
                        name: people.name(note.created_by_user_id),
                        time: formatWhen(note.created_at, timeZone, i18n.language),
                      })}
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-1 sm:ml-auto">
                  {note.amount && (
                    <Money
                      value={note.amount}
                      className="mr-1 rounded-full border border-border px-3 py-1 text-sm font-extrabold text-ink"
                    />
                  )}
                  {editable && (
                    <>
                      <NoteDialog
                        tripId={tripId}
                        note={note}
                        members={members}
                        people={people}
                        trigger={
                          <button
                            type="button"
                            aria-label={t('fundAdvanced.notes.edit', {
                              text: excerpt(note.description),
                            })}
                            className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted hover:text-foreground"
                          >
                            <Pencil className="size-4" aria-hidden="true" />
                          </button>
                        }
                      />
                      <DeleteNote tripId={tripId} note={note} />
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
