import { useId, useRef, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { useDresscodeCopy, type DresscodeCopy } from './dresscode-copy';
import { normalizeHex } from './dresscode-model';
import { MediaPicker } from './reference-media';
import { OutfitSuggestions } from './outfit-suggestions';
import { ColorSuggestions } from './color-suggestions';
import { dresscodeDomainError, scopeChangeText } from './dresscode-errors';
import { cn } from '@/lib/utils';
import type {
  Attribute,
  Decision,
  DraftInput,
  DresscodeRepository,
  Proposal,
  Rule,
  Scope,
  Workflow,
} from './dresscode-types';

export const selectClass =
  'h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm text-ink focus-visible:border-primary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/25 disabled:opacity-50';
const choiceClass = 'min-h-10 rounded-xl border-border px-3 text-sm';
const controlClass = 'min-h-10 rounded-xl border-border px-3 text-sm text-ink';
const fieldClass = '[&_label]:text-xs [&_label]:text-muted-foreground';
export type Finish = 'draft' | 'direct' | 'poll';
type EditableOption = {
  key: string;
  id?: string;
  label: string;
  value: Rule;
  media_ids?: string[];
};
const newOption = (attribute: Attribute, poll = false): EditableOption => ({
  key: crypto.randomUUID(),
  label: '',
  value:
    attribute === 'COLOR'
      ? { mode: 'FIXED', primary_color: { name_vi: 'Tím', hex: '#6F4BA3' } }
      : { mode: poll ? 'REQUIRED' : 'RECOMMENDED', name: '' },
});

function pollGarment(option: EditableOption): EditableOption {
  if (option.value.mode === 'FREE') return { ...option, value: { mode: 'FREE' } };
  const name = 'name' in option.value ? option.value.name : '';
  return { ...option, label: name, value: { mode: 'REQUIRED', name } };
}

function OptionFields({
  option,
  index,
  poll,
  copy,
  onChange,
  onRemove,
  repository,
  state,
  onBusy,
}: {
  option: EditableOption;
  index: number;
  poll: boolean;
  copy: DresscodeCopy;
  onChange: (option: EditableOption) => void;
  onRemove: (() => void) | undefined;
  repository: DresscodeRepository;
  state: Workflow;
  onBusy: (busy: boolean) => void;
}) {
  const update = (value: Rule) =>
    onChange({
      ...option,
      value,
      label: 'name' in value ? value.name : copy.modes[value.mode],
    });
  const modes = ['REQUIRED', 'RECOMMENDED', 'FREE', 'INHERIT'] as const;
  return (
    <div className="grid gap-3 rounded-2xl border border-border bg-surface-muted/60 p-3">
      <div className="flex items-center gap-2">
        <strong className="flex-1 text-sm">
          {poll ? `${copy.option} ${index + 1}` : copy.garment}
        </strong>
        {onRemove && (
          <Button
            variant="ghost"
            size="icon"
            className="size-8 rounded-full text-muted-foreground hover:bg-surface"
            aria-label={`${copy.removeOption} ${index + 1}`}
            onClick={onRemove}
          >
            <Trash2 aria-hidden="true" />
          </Button>
        )}
      </div>
      {!poll && (
        <div role="group" aria-label={copy.garment} className="flex flex-wrap gap-2">
          {modes.map((mode) => (
            <Button
              key={mode}
              variant={option.value.mode === mode ? 'secondary' : 'outline'}
              size="sm"
              className={choiceClass}
              aria-pressed={option.value.mode === mode}
              onClick={() =>
                update(
                  mode === 'REQUIRED' || mode === 'RECOMMENDED'
                    ? {
                        mode,
                        name: 'name' in option.value ? option.value.name : '',
                      }
                    : { mode },
                )
              }
            >
              {copy.modes[mode]}
            </Button>
          ))}
        </div>
      )}
      {poll && option.value.mode === 'FREE' && (
        <p className="text-sm text-muted-foreground">{copy.modes.FREE}</p>
      )}
      {(option.value.mode === 'REQUIRED' || option.value.mode === 'RECOMMENDED') &&
        (() => {
          const value = option.value;
          return (
            <>
              <Field label={copy.outfitName} className={fieldClass}>
                {(control) => (
                  <Input
                    {...control}
                    className={controlClass}
                    maxLength={100}
                    value={value.name}
                    onChange={(event) => update({ ...value, name: event.target.value })}
                  />
                )}
              </Field>
              <MediaPicker
                repository={repository}
                tripId={state.trip_id}
                version={state.plan_version}
                mediaIds={option.media_ids ?? []}
                onChange={(media_ids) => onChange({ ...option, media_ids })}
                onBusy={onBusy}
              />
            </>
          );
        })()}
    </div>
  );
}

export function DresscodeEditor({
  state,
  repository,
  initial,
  initialFinish,
  base,
  busy,
  canDismiss = !busy,
  dates,
  onSave,
  onClose,
}: {
  state: Workflow;
  repository: DresscodeRepository;
  initial?: Proposal;
  initialFinish?: 'direct' | 'poll';
  base?: Decision;
  busy: boolean;
  canDismiss?: boolean;
  dates: string[];
  onSave: (input: DraftInput, finish: Finish, duration: number) => Promise<void>;
  onClose: () => void;
}) {
  const { copy } = useDresscodeCopy();
  const id = useId();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [instruction, setInstruction] = useState(initial?.instruction ?? '');
  const [finish, setFinish] = useState<'direct' | 'poll'>(
    () =>
      initialFinish ??
      (!state.permissions.can_confirm ||
      initial?.rounds.length ||
      initial?.questions.some((question) => question.options.length > 1) ||
      Object.values(base?.origins ?? {}).includes('POLL')
        ? 'poll'
        : 'direct'),
  );
  const [scope, setScope] = useState<Scope>({
    scope_type: initial?.scope_type ?? 'TRIP',
    plan_date: initial?.plan_date ?? dates[0] ?? '',
    session: initial?.session ?? 'MORNING',
    target_id: initial?.target_id ?? '',
    selection_mode: initial?.selection_mode ?? 'ALL',
    activity_ids: initial?.activity_ids ?? [],
  });
  const [attributes, setAttributes] = useState<Attribute[]>(
    initial?.required_attributes ?? ['COLOR'],
  );
  const [options, setOptions] = useState<Record<Attribute, EditableOption[]>>(() => ({
    COLOR:
      initial?.questions
        .find((q) => q.attribute === 'COLOR')
        ?.options.filter((o) => finish === 'direct' || o.value.mode === 'FIXED')
        .map((o) => ({ ...o, key: o.id })) ?? (finish === 'poll' ? [] : [newOption('COLOR')]),
    GARMENT: initial?.questions
      .find((q) => q.attribute === 'GARMENT')
      ?.options.map((o) => {
        const option = { ...o, key: o.id };
        return finish === 'poll' ? pollGarment(option) : option;
      }) ?? [newOption('GARMENT', finish === 'poll')],
  }));
  const [duration, setDuration] = useState(24);
  const [customColor, setCustomColor] = useState('#6F4BA3');
  const [error, setError] = useState('');
  const [submissionFinish, setSubmissionFinish] = useState<Finish | null>(null);
  const submitting = submissionFinish !== null;
  const submittingRef = useRef(false);
  const [mediaBusy, setMediaBusy] = useState(false);
  const activities = state.activities.filter(
    (activity) =>
      scope.scope_type === 'TRIP' ||
      (scope.scope_type === 'ACTIVITY'
        ? activity.id === scope.target_id
        : activity.plan_date === scope.plan_date &&
          (scope.scope_type !== 'SESSION' || activity.session === scope.session)),
  );
  const optionKey = (value: Rule) =>
    value.mode === 'FIXED'
      ? normalizeHex(value.primary_color.hex)
      : 'name' in value
        ? value.name.trim().toLocaleLowerCase()
        : value.mode;
  function pick(attribute: Attribute, value: Rule, label: string, mediaIds?: string[]) {
    if (
      finish === 'poll' &&
      options[attribute].length >= 10 &&
      !options[attribute].some((option) => optionKey(option.value) === optionKey(value))
    ) {
      setError(copy.maxOptions);
      return;
    }
    setError('');
    setOptions((previous) => {
      const next: EditableOption = {
        ...newOption(attribute, finish === 'poll'),
        value,
        label,
        media_ids: mediaIds ?? [],
      };
      if (finish === 'direct') {
        const remove =
          attribute === 'GARMENT' &&
          previous.GARMENT.some((option) => optionKey(option.value) === optionKey(value));
        return {
          ...previous,
          [attribute]: remove ? [newOption('GARMENT')] : [next],
        };
      }
      const existing = previous[attribute].find(
        (option) => optionKey(option.value) === optionKey(value),
      );
      const selected = existing
        ? previous[attribute].filter((option) => option !== existing)
        : [
            ...previous[attribute].filter(
              (option) => !('name' in option.value) || option.value.name.trim(),
            ),
            next,
          ].slice(0, 10);
      return { ...previous, [attribute]: selected };
    });
  }
  function changeFinish(next: 'direct' | 'poll') {
    setFinish(next);
    setOptions((previous) =>
      next === 'direct'
        ? {
            COLOR: previous.COLOR.slice(0, 1),
            GARMENT: previous.GARMENT.length
              ? previous.GARMENT.slice(0, 1)
              : [newOption('GARMENT')],
          }
        : {
            COLOR: previous.COLOR.filter((option) => option.value.mode === 'FIXED'),
            GARMENT: previous.GARMENT.map(pollGarment),
          },
    );
  }
  function input(): DraftInput | null {
    if (
      !title.trim() ||
      !attributes.length ||
      ((scope.scope_type === 'DAY' || scope.scope_type === 'SESSION') && !scope.plan_date) ||
      (scope.scope_type === 'ACTIVITY' && !scope.target_id) ||
      (scope.selection_mode === 'SELECTED' &&
        !scope.activity_ids.some((value) => activities.some((a) => a.id === value)))
    )
      return null;
    const questions: DraftInput['questions'] = [];
    for (const attribute of attributes) {
      if (!options[attribute].length) return null;
      const list: DraftInput['questions'][number]['options'] = [];
      for (const option of options[attribute]) {
        let value = option.value;
        if (value.mode === 'FIXED') {
          const hex = normalizeHex(value.primary_color.hex);
          if (!hex) return null;
          value = {
            ...value,
            primary_color: { name_vi: value.primary_color.name_vi.trim() || hex, hex },
          };
        }
        if (
          finish === 'poll' &&
          (attribute === 'COLOR'
            ? value.mode !== 'FIXED'
            : value.mode !== 'REQUIRED' && value.mode !== 'FREE')
        )
          return null;
        if (value.mode === 'REQUIRED' || value.mode === 'RECOMMENDED') {
          if (!value.name.trim()) return null;
          value = {
            mode: value.mode,
            name: value.name.trim(),
          };
        }
        const label =
          option.label ||
          (value.mode === 'FIXED'
            ? value.primary_color.name_vi
            : value.mode === 'REQUIRED' || value.mode === 'RECOMMENDED'
              ? value.name
              : copy.modes[value.mode]);
        list.push({
          ...(option.id ? { id: option.id } : {}),
          label,
          value,
          ...(attribute === 'GARMENT' &&
          (value.mode === 'REQUIRED' || value.mode === 'RECOMMENDED') &&
          option.media_ids
            ? { media_ids: option.media_ids }
            : {}),
        });
      }
      questions.push({ attribute, options: list });
    }
    return {
      ...scope,
      activity_ids: scope.selection_mode === 'ALL' ? [] : scope.activity_ids,
      ...(scope.scope_type === 'TRIP' || scope.scope_type === 'ACTIVITY'
        ? { plan_date: null, session: null }
        : {}),
      ...(scope.scope_type !== 'ACTIVITY'
        ? { target_id: null }
        : { selection_mode: 'ALL', activity_ids: [] }),
      title: title.trim(),
      instruction: instruction.trim() || null,
      required_attributes: attributes,
      questions,
      ...(base ? { base_decision_id: base.id } : {}),
    };
  }
  const current = input();
  const selectionChanged = Boolean(
    base &&
    initial &&
    current &&
    (current.selection_mode !== initial.selection_mode ||
      JSON.stringify([...current.activity_ids].sort()) !==
        JSON.stringify([...initial.activity_ids].sort())),
  );
  const missingScopeAttributes =
    selectionChanged && base
      ? (['COLOR', 'GARMENT'] as const).filter(
          (attribute) => base.values[attribute] && !attributes.includes(attribute),
        )
      : [];
  const requiresVote = Boolean(
    base && attributes.some((attribute) => base.origins[attribute] === 'POLL'),
  );
  async function submit(finish: Finish) {
    if (busy || mediaBusy || submittingRef.current) return;
    const value = input();
    if (!value) return setError(copy.invalid);
    if (missingScopeAttributes.length)
      return setError(scopeChangeText(missingScopeAttributes, copy));
    if (finish === 'poll' && value.questions.some((q) => q.options.length < 2))
      return setError(copy.pollOptions);
    if (finish === 'direct' && value.questions.some((q) => q.options.length !== 1))
      return setError(copy.directOne);
    if (finish === 'direct' && requiresVote) return setError(copy.locked);
    setError('');
    submittingRef.current = true;
    setSubmissionFinish(finish);
    try {
      if (finish !== 'draft') {
        const validation = await repository.preview(state.trip_id, value, state.plan_version);
        if (validation.plan_version !== state.plan_version) {
          setError(copy.conflict);
          return;
        }
        if (finish === 'direct' && validation.requires_revote_attributes.length) {
          setError(copy.locked);
          return;
        }
      }
      await onSave(value, finish, duration);
    } catch (error) {
      setError(dresscodeDomainError(error, copy) ?? copy.error);
    } finally {
      submittingRef.current = false;
      setSubmissionFinish(null);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && canDismiss && !mediaBusy && !submittingRef.current) onClose();
      }}
    >
      <DialogContent
        title={
          base
            ? copy.change
            : initial
              ? copy.edit
              : finish === 'direct'
                ? copy.addDirect
                : copy.createPoll
        }
        className="p-4 sm:w-[min(94vw,44rem)] sm:rounded-[20px] sm:p-5 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:tracking-tight"
      >
        <form
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            void submit('draft');
          }}
          className="grid gap-4"
        >
          <fieldset disabled={busy || submitting || mediaBusy} className="grid min-w-0 gap-4">
            <div className="grid gap-2 rounded-2xl border border-border bg-surface-muted/60 p-1">
              <div role="group" aria-label={copy.createMode} className="flex flex-wrap gap-1">
                {state.permissions.can_confirm && (
                  <Button
                    variant={finish === 'direct' ? 'secondary' : 'ghost'}
                    className={choiceClass}
                    aria-pressed={finish === 'direct'}
                    disabled={requiresVote}
                    onClick={() => changeFinish('direct')}
                  >
                    {copy.addDirect}
                  </Button>
                )}
                <Button
                  variant={finish === 'poll' ? 'secondary' : 'ghost'}
                  className={choiceClass}
                  aria-pressed={finish === 'poll'}
                  onClick={() => changeFinish('poll')}
                >
                  {copy.poll}
                </Button>
              </div>
              <p className="px-2 pb-2 text-xs leading-relaxed text-muted-foreground">
                {finish === 'direct' ? copy.directHint : copy.pollHint}
              </p>
            </div>
            <Field label={copy.name} className={fieldClass}>
              {(control) => (
                <Input
                  {...control}
                  className={controlClass}
                  required
                  maxLength={100}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                />
              )}
            </Field>
            <fieldset>
              <legend className="mb-1.5 text-xs font-semibold text-muted-foreground">
                {copy.scope}
              </legend>
              <div className="flex flex-wrap gap-2">
                {Object.entries(copy.scopes).map(([value, label]) => (
                  <Button
                    key={value}
                    size="sm"
                    className={choiceClass}
                    variant={scope.scope_type === value ? 'secondary' : 'outline'}
                    aria-pressed={scope.scope_type === value}
                    disabled={Boolean(base)}
                    onClick={() =>
                      setScope({
                        ...scope,
                        scope_type: value as Scope['scope_type'],
                        activity_ids: [],
                        selection_mode: 'ALL',
                      })
                    }
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </fieldset>
            {(scope.scope_type === 'DAY' || scope.scope_type === 'SESSION') && (
              <fieldset>
                <legend className="mb-1.5 text-xs font-semibold text-muted-foreground">
                  {copy.day}
                </legend>
                <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">
                  {dates.map((day) => (
                    <Button
                      key={day}
                      size="sm"
                      className={choiceClass}
                      variant={scope.plan_date === day ? 'secondary' : 'outline'}
                      aria-pressed={scope.plan_date === day}
                      onClick={() => setScope({ ...scope, plan_date: day, activity_ids: [] })}
                    >
                      {day}
                    </Button>
                  ))}
                </div>
              </fieldset>
            )}
            {scope.scope_type === 'SESSION' && (
              <fieldset>
                <legend className="mb-1.5 text-xs font-semibold text-muted-foreground">
                  {copy.session}
                </legend>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(copy.sessions).map(([value, label]) => (
                    <Button
                      key={value}
                      size="sm"
                      className={choiceClass}
                      variant={scope.session === value ? 'secondary' : 'outline'}
                      aria-pressed={scope.session === value}
                      onClick={() =>
                        setScope({ ...scope, session: value as Scope['session'], activity_ids: [] })
                      }
                    >
                      {label}
                    </Button>
                  ))}
                </div>
              </fieldset>
            )}
            {scope.scope_type === 'ACTIVITY' && (
              <fieldset>
                <legend className="mb-1.5 text-xs font-semibold text-muted-foreground">
                  {copy.chooseActivity}
                </legend>
                <div className="grid max-h-52 gap-2 overflow-y-auto sm:grid-cols-2">
                  {state.activities.map((activity) => (
                    <button
                      type="button"
                      key={activity.id}
                      aria-pressed={scope.target_id === activity.id}
                      className={cn(
                        'grid min-h-12 gap-1 rounded-xl border px-3 py-2.5 text-left text-sm focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none',
                        scope.target_id === activity.id
                          ? 'border-primary/30 bg-primary-soft text-primary-soft-foreground'
                          : 'border-border bg-surface hover:bg-surface-muted',
                      )}
                      onClick={() => setScope({ ...scope, target_id: activity.id })}
                    >
                      <strong>{activity.title}</strong>
                      <span className="text-xs text-muted-foreground">{activity.plan_date}</span>
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
            {scope.scope_type !== 'ACTIVITY' && (
              <>
                <label className="flex min-h-10 items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    className="size-4 shrink-0 accent-primary"
                    checked={scope.selection_mode === 'SELECTED'}
                    onChange={(event) =>
                      setScope({
                        ...scope,
                        selection_mode: event.target.checked ? 'SELECTED' : 'ALL',
                      })
                    }
                  />
                  {copy.selected}
                </label>
                {scope.selection_mode === 'SELECTED' && (
                  <fieldset className="grid max-h-44 gap-1 overflow-y-auto rounded-xl border border-border bg-surface-muted/60 p-3">
                    <legend className="text-xs font-semibold text-muted-foreground">
                      {copy.affected}
                    </legend>
                    {activities.map((activity) => (
                      <label key={activity.id} className="flex min-h-10 items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="size-4 shrink-0 accent-primary"
                          checked={scope.activity_ids.includes(activity.id)}
                          onChange={(event) =>
                            setScope({
                              ...scope,
                              activity_ids: event.target.checked
                                ? [...scope.activity_ids, activity.id]
                                : scope.activity_ids.filter((value) => value !== activity.id),
                            })
                          }
                        />
                        {activity.title}
                      </label>
                    ))}
                    <p className="text-xs text-muted-foreground">{copy.selectedHelp}</p>
                  </fieldset>
                )}
              </>
            )}
            {(['COLOR', 'GARMENT'] as const).map((attribute) => (
              <section
                key={attribute}
                className={cn(
                  'grid gap-3 rounded-2xl border bg-surface p-3',
                  attributes.includes(attribute) ? 'border-primary/30' : 'border-border',
                )}
              >
                <label
                  htmlFor={`${id}-${attribute}`}
                  className="flex min-h-8 items-center gap-2 text-sm font-semibold text-ink"
                >
                  <input
                    id={`${id}-${attribute}`}
                    type="checkbox"
                    className="size-4 shrink-0 accent-primary"
                    checked={attributes.includes(attribute)}
                    onChange={(event) =>
                      setAttributes(
                        event.target.checked
                          ? [...attributes, attribute]
                          : attributes.filter((a) => a !== attribute),
                      )
                    }
                  />
                  {attribute === 'COLOR' ? copy.askColor : copy.askGarment}
                </label>
                {attributes.includes(attribute) &&
                  (attribute === 'COLOR' ? (
                    <div className="grid gap-3 border-t border-border pt-3">
                      <ColorSuggestions
                        repository={repository}
                        tripId={state.trip_id}
                        scope={scope}
                        selectedHexes={options.COLOR.flatMap((option) =>
                          option.value.mode === 'FIXED' ? [option.value.primary_color.hex] : [],
                        )}
                        onPick={(color) =>
                          pick('COLOR', { mode: 'FIXED', primary_color: color }, color.name_vi)
                        }
                      />
                      <div
                        className="flex flex-wrap items-center gap-2"
                        role="group"
                        aria-label={copy.color}
                      >
                        {finish === 'direct' &&
                          (['FREE', 'INHERIT'] as const).map((mode) => (
                            <Button
                              key={mode}
                              size="sm"
                              className={choiceClass}
                              variant={
                                options.COLOR.some((option) => option.value.mode === mode)
                                  ? 'secondary'
                                  : 'outline'
                              }
                              aria-pressed={options.COLOR.some(
                                (option) => option.value.mode === mode,
                              )}
                              onClick={() => pick('COLOR', { mode }, copy.modes[mode])}
                            >
                              {copy.modes[mode]}
                            </Button>
                          ))}
                        <label className="inline-flex min-h-10 items-center gap-2 text-sm">
                          {copy.customColor}
                          <input
                            type="color"
                            aria-label={copy.customColor}
                            value={customColor}
                            className="size-9 cursor-pointer rounded-lg border border-border"
                            onChange={(event) => setCustomColor(event.target.value.toUpperCase())}
                          />
                        </label>
                        <Button
                          size="sm"
                          variant="outline"
                          className={choiceClass}
                          onClick={() =>
                            pick(
                              'COLOR',
                              {
                                mode: 'FIXED',
                                primary_color: { name_vi: customColor, hex: customColor },
                              },
                              customColor,
                            )
                          }
                        >
                          {copy.addCustomColor}
                        </Button>
                      </div>
                      {options.COLOR.length > 0 && (
                        <div className="flex flex-wrap gap-2" aria-label={copy.selectedColors}>
                          {options.COLOR.map((option, index) => (
                            <span
                              key={option.key}
                              className="inline-flex items-center gap-2 rounded-lg bg-primary-soft px-3 py-2 text-sm"
                            >
                              {option.value.mode === 'FIXED' && (
                                <span
                                  className="size-5 rounded-full border border-border"
                                  style={{ backgroundColor: option.value.primary_color.hex }}
                                  aria-hidden="true"
                                />
                              )}
                              {option.label ||
                                (option.value.mode === 'FIXED'
                                  ? option.value.primary_color.name_vi
                                  : copy.modes[option.value.mode])}
                              {finish === 'poll' && (
                                <button
                                  type="button"
                                  aria-label={`${copy.removeOption} ${copy.color} ${index + 1}`}
                                  className="grid size-7 place-items-center rounded-full hover:bg-surface"
                                  onClick={() =>
                                    setOptions((previous) => ({
                                      ...previous,
                                      COLOR: previous.COLOR.filter((old) => old.key !== option.key),
                                    }))
                                  }
                                >
                                  <Trash2 className="size-3.5" aria-hidden="true" />
                                </button>
                              )}
                            </span>
                          ))}
                        </div>
                      )}
                      <p className="text-xs text-muted-foreground">
                        {finish === 'poll' ? copy.colorPollHint : copy.colorDirectHint}
                      </p>
                    </div>
                  ) : (
                    <>
                      <OutfitSuggestions
                        repository={repository}
                        tripId={state.trip_id}
                        scope={scope}
                        version={state.plan_version}
                        poll={finish === 'poll'}
                        freeSelected={options.GARMENT.some(
                          (option) => option.value.mode === 'FREE',
                        )}
                        selectedNames={options.GARMENT.flatMap((option) =>
                          'name' in option.value ? [option.value.name] : [],
                        )}
                        onPick={(idea) => {
                          if ('mode' in idea) pick('GARMENT', { mode: 'FREE' }, copy.modes.FREE);
                          else
                            pick(
                              'GARMENT',
                              {
                                mode: finish === 'poll' ? 'REQUIRED' : 'RECOMMENDED',
                                name: idea.name,
                              },
                              idea.name,
                              idea.media_ids,
                            );
                        }}
                      />
                      {options.GARMENT.map((option, index) => (
                        <OptionFields
                          key={option.key}
                          option={option}
                          index={index}
                          poll={finish === 'poll'}
                          copy={copy}
                          repository={repository}
                          state={state}
                          onBusy={setMediaBusy}
                          onChange={(next) =>
                            setOptions({
                              ...options,
                              GARMENT: options.GARMENT.map((old) =>
                                old.key === next.key ? next : old,
                              ),
                            })
                          }
                          onRemove={
                            finish === 'poll' && options.GARMENT.length > 1
                              ? () =>
                                  setOptions({
                                    ...options,
                                    GARMENT: options.GARMENT.filter(
                                      (old) => old.key !== option.key,
                                    ),
                                  })
                              : undefined
                          }
                        />
                      ))}
                      {finish === 'poll' && (
                        <Button
                          variant="outline"
                          size="sm"
                          className={choiceClass}
                          disabled={options.GARMENT.length >= 10}
                          onClick={() =>
                            setOptions({
                              ...options,
                              GARMENT: [...options.GARMENT, newOption('GARMENT', true)],
                            })
                          }
                        >
                          <Plus aria-hidden="true" />
                          {copy.addOption}
                        </Button>
                      )}
                    </>
                  ))}
              </section>
            ))}
            {finish === 'poll' && (
              <fieldset>
                <legend className="mb-1.5 text-xs font-semibold text-muted-foreground">
                  {copy.duration}
                </legend>
                <div className="flex flex-wrap gap-2" role="group" aria-label={copy.duration}>
                  {[
                    [1, copy.hour],
                    [24, copy.dayDuration],
                    [72, copy.threeDays],
                  ].map(([hours, label]) => (
                    <Button
                      key={hours}
                      size="sm"
                      className={choiceClass}
                      variant={duration === hours ? 'secondary' : 'outline'}
                      aria-pressed={duration === hours}
                      onClick={() => setDuration(Number(hours))}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
              </fieldset>
            )}
            <Field label={copy.instruction} className={fieldClass}>
              {(control) => (
                <Textarea
                  {...control}
                  className={`${controlClass} min-h-20 py-2`}
                  maxLength={10000}
                  rows={2}
                  value={instruction}
                  onChange={(event) => setInstruction(event.target.value)}
                />
              )}
            </Field>
          </fieldset>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          {missingScopeAttributes.length > 0 && (
            <p role="status" className="rounded-xl bg-warning-soft p-3 text-sm text-warning">
              {scopeChangeText(missingScopeAttributes, copy)}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
            <Button
              variant="ghost"
              size="sm"
              className={choiceClass}
              disabled={!canDismiss || mediaBusy || submitting}
              onClick={onClose}
            >
              {copy.close}
            </Button>
            <Button
              type="submit"
              variant="outline"
              size="sm"
              className={choiceClass}
              loading={submissionFinish === 'draft'}
              disabled={busy || submitting || mediaBusy}
            >
              {copy.saveDraft}
            </Button>
            {finish === 'direct' && state.permissions.can_confirm && (
              <Button
                size="sm"
                className={choiceClass}
                loading={submissionFinish === 'direct'}
                disabled={
                  busy ||
                  submitting ||
                  mediaBusy ||
                  !current ||
                  missingScopeAttributes.length > 0 ||
                  requiresVote
                }
                onClick={() => void submit('direct')}
              >
                {copy.saveNow}
              </Button>
            )}
            {finish === 'poll' && (
              <Button
                size="sm"
                className={choiceClass}
                loading={submissionFinish === 'poll'}
                disabled={
                  busy || submitting || mediaBusy || !current || missingScopeAttributes.length > 0
                }
                onClick={() => void submit('poll')}
              >
                {copy.createPoll}
              </Button>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
