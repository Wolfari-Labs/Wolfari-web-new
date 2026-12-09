import { useId, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { useDresscodeCopy, type DresscodeCopy } from './dresscode-copy';
import { normalizeHex } from './dresscode-model';
import { MediaPicker } from './reference-media';
import { OutfitSuggestions } from './outfit-suggestions';
import { dresscodeDomainError, scopeChangeText } from './dresscode-errors';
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
  'min-h-11 w-full rounded-md border border-input bg-surface px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/25';
export type Finish = 'draft' | 'direct' | 'poll';
type EditableOption = {
  key: string;
  id?: string;
  label: string;
  value: Rule;
  media_ids?: string[];
  description?: string | null;
};
const newOption = (attribute: Attribute): EditableOption => ({
  key: crypto.randomUUID(),
  label: '',
  value:
    attribute === 'COLOR'
      ? { mode: 'FIXED', primary_color: { name_vi: '', hex: '#6F4BA3' } }
      : { mode: 'RECOMMENDED', name: '', accepted_variants: [] },
});

function OptionFields({
  attribute,
  option,
  index,
  copy,
  onChange,
  onRemove,
  repository,
  state,
  scope,
  onBusy,
}: {
  attribute: Attribute;
  option: EditableOption;
  index: number;
  copy: DresscodeCopy;
  onChange: (option: EditableOption) => void;
  onRemove: (() => void) | undefined;
  repository: DresscodeRepository;
  state: Workflow;
  scope: Scope;
  onBusy: (busy: boolean) => void;
}) {
  const update = (value: Rule) => onChange({ ...option, value });
  const modes =
    attribute === 'COLOR'
      ? (['FIXED', 'FREE', 'INHERIT'] as const)
      : (['REQUIRED', 'RECOMMENDED', 'FREE', 'INHERIT'] as const);
  return (
    <div className="grid gap-3 rounded-xl bg-surface-muted p-3">
      <div className="flex items-center gap-2">
        <strong className="flex-1 text-sm">
          {copy.option} {index + 1}
        </strong>
        {onRemove && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={`${copy.removeOption} ${index + 1}`}
            onClick={onRemove}
          >
            <Trash2 aria-hidden="true" />
          </Button>
        )}
      </div>
      <Field label={attribute === 'COLOR' ? copy.color : copy.garment}>
        {(control) => (
          <select
            {...control}
            className={selectClass}
            value={option.value.mode}
            onChange={(event) => {
              const mode = event.target.value as Rule['mode'];
              if (mode === 'FIXED')
                update({ mode, primary_color: { name_vi: '', hex: '#6F4BA3' } });
              else if (mode === 'REQUIRED' || mode === 'RECOMMENDED')
                update({ mode, name: '', accepted_variants: [] });
              else update({ mode });
            }}
          >
            {modes.map((mode) => (
              <option key={mode} value={mode}>
                {copy.modes[mode]}
              </option>
            ))}
          </select>
        )}
      </Field>
      {option.value.mode === 'FIXED' &&
        (() => {
          const value = option.value;
          return (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={copy.colorName}>
                {(control) => (
                  <Input
                    {...control}
                    maxLength={80}
                    value={value.primary_color.name_vi}
                    onChange={(event) =>
                      update({
                        ...value,
                        primary_color: { ...value.primary_color, name_vi: event.target.value },
                      })
                    }
                  />
                )}
              </Field>
              <Field label={copy.hex}>
                {(control) => (
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label={copy.color}
                      value={normalizeHex(value.primary_color.hex) ?? '#6F4BA3'}
                      onChange={(event) =>
                        update({
                          ...value,
                          primary_color: {
                            ...value.primary_color,
                            hex: event.target.value.toUpperCase(),
                          },
                        })
                      }
                      className="size-11 shrink-0 cursor-pointer rounded-md border border-input"
                    />
                    <Input
                      {...control}
                      maxLength={7}
                      value={value.primary_color.hex}
                      onChange={(event) =>
                        update({
                          ...value,
                          primary_color: { ...value.primary_color, hex: event.target.value },
                        })
                      }
                    />
                  </div>
                )}
              </Field>
            </div>
          );
        })()}
      {(option.value.mode === 'REQUIRED' || option.value.mode === 'RECOMMENDED') &&
        (() => {
          const value = option.value;
          return (
            <>
              <Field label={copy.outfitName}>
                {(control) => (
                  <Input
                    {...control}
                    maxLength={100}
                    value={value.name}
                    onChange={(event) => update({ ...value, name: event.target.value })}
                  />
                )}
              </Field>
              <Field label={copy.variants}>
                {(control) => (
                  <Textarea
                    {...control}
                    rows={2}
                    value={value.accepted_variants.join('\n')}
                    onChange={(event) =>
                      update({ ...value, accepted_variants: event.target.value.split('\n') })
                    }
                  />
                )}
              </Field>
            </>
          );
        })()}
      <Field label={copy.description}>
        {(control) => (
          <Textarea
            {...control}
            rows={2}
            maxLength={1000}
            value={option.description ?? ''}
            onChange={(event) => onChange({ ...option, description: event.target.value })}
          />
        )}
      </Field>
      {attribute === 'GARMENT' && (
        <OutfitSuggestions
          repository={repository}
          tripId={state.trip_id}
          scope={scope}
          onPick={(idea) =>
            onChange({
              ...option,
              value: {
                mode: 'RECOMMENDED',
                name: idea.name,
                accepted_variants: idea.accepted_variants ?? [],
              },
              media_ids: idea.media_ids ?? option.media_ids,
            })
          }
        />
      )}
      <MediaPicker
        repository={repository}
        tripId={state.trip_id}
        version={state.plan_version}
        mediaIds={option.media_ids ?? []}
        onChange={(media_ids) => onChange({ ...option, media_ids })}
        onBusy={onBusy}
      />
    </div>
  );
}

export function DresscodeEditor({
  state,
  repository,
  initial,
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
    COLOR: initial?.questions
      .find((q) => q.attribute === 'COLOR')
      ?.options.map((o) => ({ ...o, key: o.id })) ?? [newOption('COLOR')],
    GARMENT: initial?.questions
      .find((q) => q.attribute === 'GARMENT')
      ?.options.map((o) => ({ ...o, key: o.id })) ?? [newOption('GARMENT')],
  }));
  const [duration, setDuration] = useState(24);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<Awaited<
    ReturnType<DresscodeRepository['preview']>
  > | null>(null);
  const [previewKey, setPreviewKey] = useState('');
  const [previewBusy, setPreviewBusy] = useState(false);
  const [mediaBusy, setMediaBusy] = useState(false);
  const activities = state.activities.filter(
    (activity) =>
      scope.scope_type === 'TRIP' ||
      (scope.scope_type === 'ACTIVITY'
        ? activity.id === scope.target_id
        : activity.plan_date === scope.plan_date &&
          (scope.scope_type !== 'SESSION' || activity.session === scope.session)),
  );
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
        if (value.mode === 'REQUIRED' || value.mode === 'RECOMMENDED') {
          if (!value.name.trim()) return null;
          value = {
            ...value,
            name: value.name.trim(),
            accepted_variants: value.accepted_variants.map((v) => v.trim()).filter(Boolean),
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
          ...(option.media_ids ? { media_ids: option.media_ids } : {}),
          description: option.description?.trim() || null,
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
  const fingerprint = JSON.stringify(current);
  const freshPreview = previewKey === fingerprint && preview?.plan_version === state.plan_version;
  const requiresVote =
    Boolean(base && attributes.some((attribute) => base.origins[attribute] === 'POLL')) ||
    Boolean(freshPreview && preview?.requires_revote_attributes.length);
  async function submit(finish: Finish) {
    const value = input();
    if (!value) return setError(copy.invalid);
    if (missingScopeAttributes.length)
      return setError(scopeChangeText(missingScopeAttributes, copy));
    if (finish === 'poll' && value.questions.some((q) => q.options.length < 2))
      return setError(copy.pollOptions);
    if (finish === 'direct' && value.questions.some((q) => q.options.length !== 1))
      return setError(copy.directOne);
    if (finish !== 'draft' && !freshPreview) return setError(copy.previewRequired);
    setError('');
    try {
      await onSave(value, finish, duration);
    } catch (error) {
      setError(dresscodeDomainError(error, copy) ?? copy.error);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && canDismiss && !mediaBusy) onClose();
      }}
    >
      <DialogContent
        title={base ? copy.change : initial ? copy.edit : copy.add}
        className="sm:w-[min(94vw,44rem)]"
      >
        <form
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            void submit('draft');
          }}
          className="grid gap-4"
        >
          <fieldset disabled={busy || previewBusy || mediaBusy} className="grid min-w-0 gap-4">
            <Field label={copy.name}>
              {(control) => (
                <Input
                  {...control}
                  required
                  maxLength={100}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                />
              )}
            </Field>
            <Field label={copy.scope}>
              {(control) => (
                <select
                  {...control}
                  className={selectClass}
                  disabled={Boolean(base)}
                  value={scope.scope_type}
                  onChange={(event) =>
                    setScope({
                      ...scope,
                      scope_type: event.target.value as Scope['scope_type'],
                      activity_ids: [],
                      selection_mode: 'ALL',
                    })
                  }
                >
                  {Object.entries(copy.scopes).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            {(scope.scope_type === 'DAY' || scope.scope_type === 'SESSION') && (
              <Field label={copy.day}>
                {(control) => (
                  <select
                    {...control}
                    className={selectClass}
                    value={scope.plan_date ?? ''}
                    onChange={(event) =>
                      setScope({ ...scope, plan_date: event.target.value, activity_ids: [] })
                    }
                  >
                    {dates.map((day) => (
                      <option key={day} value={day}>
                        {day}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            )}
            {scope.scope_type === 'SESSION' && (
              <Field label={copy.session}>
                {(control) => (
                  <select
                    {...control}
                    className={selectClass}
                    value={scope.session ?? 'MORNING'}
                    onChange={(event) =>
                      setScope({
                        ...scope,
                        session: event.target.value as Scope['session'],
                        activity_ids: [],
                      })
                    }
                  >
                    {Object.entries(copy.sessions).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            )}
            {scope.scope_type === 'ACTIVITY' && (
              <Field label={copy.activity}>
                {(control) => (
                  <select
                    {...control}
                    className={selectClass}
                    value={scope.target_id ?? ''}
                    onChange={(event) => setScope({ ...scope, target_id: event.target.value })}
                  >
                    <option value="">{copy.chooseActivity}</option>
                    {state.activities.map((activity) => (
                      <option key={activity.id} value={activity.id}>
                        {activity.plan_date} · {activity.title}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            )}
            {scope.scope_type !== 'ACTIVITY' && (
              <>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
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
                  <fieldset className="grid max-h-44 gap-1 overflow-y-auto rounded-xl bg-surface-muted p-3">
                    <legend className="text-sm">{copy.affected}</legend>
                    {activities.map((activity) => (
                      <label key={activity.id} className="flex min-h-10 items-center gap-2 text-sm">
                        <input
                          type="checkbox"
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
              <section key={attribute} className="grid gap-3">
                <label
                  htmlFor={`${id}-${attribute}`}
                  className="flex min-h-11 items-center gap-2 font-semibold"
                >
                  <input
                    id={`${id}-${attribute}`}
                    type="checkbox"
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
                {attributes.includes(attribute) && (
                  <>
                    {options[attribute].map((option, index) => (
                      <OptionFields
                        key={option.key}
                        option={option}
                        index={index}
                        attribute={attribute}
                        copy={copy}
                        repository={repository}
                        state={state}
                        scope={scope}
                        onBusy={setMediaBusy}
                        onChange={(next) =>
                          setOptions({
                            ...options,
                            [attribute]: options[attribute].map((old) =>
                              old.key === next.key ? next : old,
                            ),
                          })
                        }
                        onRemove={
                          options[attribute].length > 1
                            ? () =>
                                setOptions({
                                  ...options,
                                  [attribute]: options[attribute].filter(
                                    (old) => old.key !== option.key,
                                  ),
                                })
                            : undefined
                        }
                      />
                    ))}
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={options[attribute].length >= 10}
                      onClick={() =>
                        setOptions({
                          ...options,
                          [attribute]: [...options[attribute], newOption(attribute)],
                        })
                      }
                    >
                      <Plus aria-hidden="true" />
                      {copy.addOption}
                    </Button>
                  </>
                )}
              </section>
            ))}
            <Field label={copy.instruction}>
              {(control) => (
                <Textarea
                  {...control}
                  maxLength={10000}
                  rows={2}
                  value={instruction}
                  onChange={(event) => setInstruction(event.target.value)}
                />
              )}
            </Field>
            <Button
              variant="outline"
              loading={previewBusy}
              disabled={!current || missingScopeAttributes.length > 0}
              onClick={async () => {
                if (!current) return;
                setPreviewBusy(true);
                setError('');
                try {
                  const result = await repository.preview(
                    state.trip_id,
                    current,
                    state.plan_version,
                  );
                  setPreview(result);
                  setPreviewKey(fingerprint);
                } catch (error) {
                  setError(dresscodeDomainError(error, copy) ?? copy.error);
                } finally {
                  setPreviewBusy(false);
                }
              }}
            >
              {copy.preview}
            </Button>
            {freshPreview && preview && (
              <div role="status" className="grid gap-1 rounded-xl bg-info-soft p-3 text-sm">
                <strong>
                  {copy.affected}: {preview.affected_activity_ids.length}
                </strong>
                {requiresVote && <p>{copy.locked}</p>}
                <ul>
                  {preview.affected_activity_ids.map((activityId) => (
                    <li key={activityId}>
                      {state.activities.find((a) => a.id === activityId)?.title ?? activityId}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <Field label={copy.duration}>
              {(control) => (
                <select
                  {...control}
                  className={selectClass}
                  value={duration}
                  onChange={(event) => setDuration(Number(event.target.value))}
                >
                  <option value={1}>{copy.hour}</option>
                  <option value={24}>{copy.dayDuration}</option>
                  <option value={72}>{copy.threeDays}</option>
                </select>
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
          <p className="text-xs text-muted-foreground">{copy.previewRequired}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" disabled={!canDismiss || mediaBusy} onClick={onClose}>
              {copy.close}
            </Button>
            <Button type="submit" variant="outline" loading={busy} disabled={mediaBusy}>
              {copy.saveDraft}
            </Button>
            {state.permissions.can_confirm && (
              <Button
                variant="outline"
                disabled={busy || mediaBusy || !freshPreview || requiresVote}
                onClick={() => void submit('direct')}
              >
                {copy.saveNow}
              </Button>
            )}
            <Button
              disabled={busy || mediaBusy || !freshPreview}
              onClick={() => void submit('poll')}
            >
              {copy.createPoll}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
