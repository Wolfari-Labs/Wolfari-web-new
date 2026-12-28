import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, SquarePen, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/input';
import { ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import type { Membership } from '@/features/trips/trips-repository';
import { cn } from '@/lib/utils';
import { NOTE_MAX_LENGTH, type FinancialNote, type NoteInput } from '../advanced-repository';
import { fundError, useFailureToast, useWho, type People } from '../fund-helpers';
import { useFundMotion } from '../fund-motion';
import { failedToLoad, useFundWrite, useNotes } from '../queries';
import { MoneyInput } from './fund-dialogs';
import { Money } from './fund-shared';
import styles from './fund.module.css';

/** The start of a note, to tell its buttons apart for screen readers. */
const excerpt = (text: string) => (text.length > 40 ? `${text.slice(0, 40).trimEnd()}…` : text);

/** Writes a new note, or changes the one given, right inside the card. */
function NoteForm({
  tripId,
  note,
  members,
  people,
  onClose,
}: {
  tripId: string;
  note?: FinancialNote;
  /** Active members: the only ones who can be named as the new payer. */
  members: Membership[];
  people: People;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const motion = useFundMotion();
  const form = useRef<HTMLFormElement>(null);
  const [description, setDescription] = useState(note?.description ?? '');
  const [amount, setAmount] = useState(note?.amount ?? '');
  const [payer, setPayer] = useState(note?.payer_user_id ?? '');
  const [error, setError] = useState<string | null>(null);
  const save = useFundWrite(tripId, (repo, fund, input: NoteInput) =>
    note ? repo.updateNote(fund, note, input) : repo.createNote(fund, input),
  );
  // A payer who has since left stays selectable on their own note, so an edit keeps them.
  const payers = members.map((member) => member.user_id);
  if (note?.payer_user_id && !payers.includes(note.payer_user_id)) payers.push(note.payer_user_id);
  useLayoutEffect(() => {
    [...(form.current?.children ?? [])].forEach((field, index) =>
      motion.go(
        field,
        [
          { opacity: 0, transform: 'translateY(-10px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 260, delay: index * 50 },
      ),
    );
    form.current?.querySelector('input')?.focus({ preventScroll: true });
  }, [motion]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!description.trim()) return;
    save.mutate(
      { description, amount: amount || null, payerUserId: payer || null },
      {
        onSuccess: () => {
          toast({
            title: t(note ? 'fundAdvanced.notes.done.update' : 'fundAdvanced.notes.done.create'),
            tone: 'success',
          });
          onClose();
        },
        onError: (failure) => setError(t(fundError(failure))),
      },
    );
  }

  return (
    <form
      ref={form}
      onSubmit={submit}
      aria-label={t(note ? 'fundAdvanced.notes.form.editTitle' : 'fundAdvanced.notes.form.title')}
      className="mt-3 grid gap-3"
      noValidate
    >
      <Field label={t('fundAdvanced.notes.form.text')}>
        {(control) => (
          <Input
            {...control}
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
      <details open={Boolean(payer) || undefined}>
        <summary className="flex min-h-9 w-fit cursor-pointer items-center text-sm font-semibold text-primary">
          {t('fundAdvanced.notes.form.addPayer')}
        </summary>
        <Field label={t('fundAdvanced.notes.form.payer')} className="mt-1">
          {(control) => (
            <select
              {...control}
              value={payer}
              onChange={(event) => setPayer(event.target.value)}
              className="h-11 w-full min-w-0 truncate rounded-md border border-input bg-surface px-3 text-base"
            >
              <option value="">{t('fundAdvanced.notes.form.noPayer')}</option>
              {payers.map((userId) => (
                <option key={userId} value={userId}>
                  {people.name(userId)}
                  {userId === people.me ? ` (${t('fund.you')})` : ''}
                </option>
              ))}
            </select>
          )}
        </Field>
      </details>
      {error && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      <Button type="submit" loading={save.isPending} disabled={!description.trim()}>
        {t('fundAdvanced.notes.form.save')}
      </Button>
    </form>
  );
}

/** One note as a piece of paper taped to the card; it is stuck on when new and peels off. */
function Memo({
  tripId,
  note,
  people,
  isNew,
  onEdit,
}: {
  tripId: string;
  note: FinancialNote;
  people: People;
  isNew: boolean;
  /** Only its writer and the Owner may change it, while the Fund is open. */
  onEdit?: () => void;
}) {
  const { t } = useTranslation();
  const motion = useFundMotion();
  const who = useWho(people);
  const failed = useFailureToast();
  const paper = useRef<HTMLLIElement>(null);
  const [gone, setGone] = useState(false);
  const remove = useFundWrite(tripId, (repo, fund) => repo.deleteNote(fund, note));
  useLayoutEffect(() => {
    if (isNew)
      motion.go(
        paper.current,
        [
          { opacity: 0, transform: 'translate(-34px,-46px) rotate(-14deg) scale(1.25)' },
          { opacity: 1, transform: 'translate(0,2px) rotate(1deg) scale(.98)', offset: 0.65 },
          { opacity: 1, transform: 'rotate(-1.2deg)' },
        ],
        { duration: 480 },
      );
  }, [isNew, motion]);
  const peel = () => {
    motion.go(
      paper.current,
      [
        { opacity: 1, transform: 'rotate(-1.2deg)' },
        { opacity: 1, transform: 'rotate(7deg)', offset: 0.35 },
        { opacity: 0, transform: 'translate(26px,90px) rotate(24deg)' },
      ],
      { duration: 380, easing: 'ease-in', fill: 'forwards' },
    );
    motion.later(370, () => {
      setGone(true);
      void remove.mutateAsync(undefined).then(
        () => toast({ title: t('fundAdvanced.notes.done.delete'), tone: 'success' }),
        (error: unknown) => {
          // Not deleted after all: the paper is put back.
          paper.current?.getAnimations?.().forEach((animation) => animation.cancel());
          setGone(false);
          failed(error);
        },
      );
    });
  };
  return (
    <li ref={paper} className={styles.memo} hidden={gone}>
      <b className="break-words whitespace-pre-line">{note.description}</b>
      <div>
        <span>{note.amount && <Money value={note.amount} />}</span>
        {onEdit && (
          <span className="flex">
            <button
              type="button"
              aria-label={t('fundAdvanced.notes.edit', { text: excerpt(note.description) })}
              onClick={onEdit}
            >
              <SquarePen className="size-4.25" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={t('fundAdvanced.notes.delete', { text: excerpt(note.description) })}
              onClick={peel}
            >
              <Trash2 className="size-4.25" aria-hidden="true" />
            </button>
          </span>
        )}
      </div>
      <small>
        {[
          t('fundAdvanced.notes.writtenBy', {
            name:
              note.created_by_user_id === people.me
                ? t('fund.you')
                : people.name(note.created_by_user_id),
          }),
          note.payer_user_id && t('fundAdvanced.notes.paidBy', { name: who(note.payer_user_id) }),
        ]
          .filter(Boolean)
          .join(' · ')}
      </small>
    </li>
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
}: {
  tripId: string;
  fundId: string;
  /** The Fund still takes writes. */
  open: boolean;
  isOwner: boolean;
  members: Membership[];
  people: People;
}) {
  const { t } = useTranslation();
  const notes = useNotes(tripId, fundId);
  const [editing, setEditing] = useState<string | null>(null);
  // Papers that were there when the page opened stay put; later ones are stuck on.
  const [known, setKnown] = useState<Set<string> | null>(null);
  if (notes.data && !known) setKnown(new Set(notes.data.map((note) => note.id)));
  const list = notes.data ?? [];
  const adding = editing === 'new';

  return (
    <section aria-labelledby="fund-notes-title" className={styles.card} data-slide="">
      <div className="flex items-center justify-between">
        <h3 id="fund-notes-title">{t('fundAdvanced.notes.title')}</h3>
        {open && (
          <button
            type="button"
            className={cn(styles.rnd, adding && styles.x)}
            aria-label={t(adding ? 'fundAdvanced.notes.close' : 'fundAdvanced.notes.add')}
            aria-expanded={adding}
            onClick={() => setEditing(adding ? null : 'new')}
          >
            <Plus className="size-4.5" aria-hidden="true" />
          </button>
        )}
      </div>
      {adding && (
        <NoteForm
          tripId={tripId}
          members={members}
          people={people}
          onClose={() => setEditing(null)}
        />
      )}
      {failedToLoad(notes) ? (
        <ErrorState error={notes.error} onRetry={() => void notes.refetch()} />
      ) : notes.isPending ? (
        <Skeleton className="mt-2 h-20 rounded-[20px]" />
      ) : list.length === 0 ? (
        !adding && (
          <p className="mt-2 text-sm text-muted-foreground">{t('fundAdvanced.notes.empty')}</p>
        )
      ) : (
        <ul>
          {list.map((note) =>
            editing === note.id ? (
              <li key={note.id}>
                <NoteForm
                  tripId={tripId}
                  note={note}
                  members={members}
                  people={people}
                  onClose={() => setEditing(null)}
                />
              </li>
            ) : (
              <Memo
                key={note.id}
                tripId={tripId}
                note={note}
                people={people}
                isNew={known !== null && !known.has(note.id)}
                onEdit={
                  open && (note.created_by_user_id === people.me || isOwner)
                    ? () => setEditing(note.id)
                    : undefined
                }
              />
            ),
          )}
        </ul>
      )}
    </section>
  );
}
