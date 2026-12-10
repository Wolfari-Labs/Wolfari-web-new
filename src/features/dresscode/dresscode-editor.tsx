import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Popover } from 'radix-ui';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  Clock3,
  Info,
  Lightbulb,
  MapPin,
  Moon,
  Palette,
  Pencil,
  Plus,
  Sunrise,
  Sunset,
  Vote,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { useDresscodeCopy, type DresscodeCopy } from './dresscode-copy';
import {
  combinedOptions,
  hasCombinedOptions,
  normalizeHex,
  outfitDisplayName,
} from './dresscode-model';
import { MediaPicker } from './reference-media';
import { OutfitSuggestions } from './outfit-suggestions';
import { OutfitCard } from './outfit-card';
import { OutfitThumbnail } from './outfit-thumbnail';
import { ColorSuggestions } from './color-suggestions';
import { dresscodeDomainError, scopeChangeText } from './dresscode-errors';
import { findDresscodeScopeConflict } from './dresscode-scope-conflict';
import { cn } from '@/lib/utils';
import styles from './dresscode-editor.module.css';
import type {
  Attribute,
  Decision,
  DraftInput,
  DresscodeRepository,
  OutfitReferenceImage,
  OutfitSuggestion,
  Proposal,
  Rule,
  Scope,
  Workflow,
} from './dresscode-types';

export const selectClass =
  'h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm text-ink focus-visible:border-primary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/25 disabled:opacity-50';
const controlClass = 'min-h-10 rounded-xl border-border px-3 text-sm text-ink';
const fieldClass = '[&_label]:text-xs [&_label]:text-muted-foreground';
export type Finish = 'draft' | 'direct' | 'poll';
type EditableOption = {
  key: string;
  id?: string;
  label: string;
  value: Rule;
  media_ids?: string[];
  outfit_id?: string | null;
  reference_image?: OutfitReferenceImage | null;
  combination_id?: string | null;
};
type EditableOptions = Record<Attribute, EditableOption[]>;
type EditableCombination = {
  id: string;
  color: EditableOption;
  garment: EditableOption;
};
const newOption = (attribute: Attribute): EditableOption => ({
  key: crypto.randomUUID(),
  label: '',
  value:
    attribute === 'COLOR'
      ? { mode: 'FIXED', primary_color: { name_vi: 'Tím', hex: '#6F4BA3' } }
      : { mode: 'REQUIRED', name: '' },
});

function scopeIdentity(scope: Scope) {
  return JSON.stringify([
    scope.scope_type,
    scope.scope_type === 'DAY' || scope.scope_type === 'SESSION' ? scope.plan_date : null,
    scope.scope_type === 'SESSION' ? scope.session : null,
    scope.scope_type === 'ACTIVITY' ? scope.target_id : null,
    scope.scope_type === 'ACTIVITY' ? 'ALL' : scope.selection_mode,
    scope.scope_type !== 'ACTIVITY' && scope.selection_mode === 'SELECTED'
      ? [...scope.activity_ids].sort()
      : [],
  ]);
}

function pollGarment(option: EditableOption): EditableOption {
  if (option.value.mode === 'FREE') return { ...option, value: { mode: 'FREE' } };
  const name = 'name' in option.value ? option.value.name : '';
  return {
    ...option,
    label: option.outfit_id ? option.label : name,
    value: { mode: 'REQUIRED', name },
  };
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
  const update = (value: Rule) => {
    const changedName =
      !('name' in value) || !('name' in option.value) || value.name !== option.value.name;
    onChange({
      ...option,
      value,
      label: 'name' in value ? value.name : copy.modes[value.mode],
      ...(changedName && (option.outfit_id !== undefined || option.reference_image)
        ? { outfit_id: null, reference_image: null }
        : {}),
    });
  };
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
            <X aria-hidden="true" />
          </Button>
        )}
      </div>
      {(option.value.mode === 'FREE' || option.value.mode === 'INHERIT') && (
        <p className="text-sm text-muted-foreground">{copy.modes[option.value.mode]}</p>
      )}
      {(option.value.mode === 'REQUIRED' || option.value.mode === 'RECOMMENDED') &&
        (() => {
          const value = option.value;
          return option.outfit_id ? (
            <OutfitCard
              name={value.name}
              selected={false}
              onSelect={() => undefined}
              repository={repository}
              tripId={state.trip_id}
              mediaId={option.media_ids?.[0]}
              referenceImage={option.reference_image}
              version={state.plan_version}
              disabled
              className="w-full max-w-72 disabled:cursor-default disabled:opacity-100"
            />
          ) : (
            <>
              <Field label={copy.outfitName} className={fieldClass}>
                {(control) => (
                  <Input
                    {...control}
                    className={controlClass}
                    maxLength={100}
                    value={outfitDisplayName(value.name)}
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
  initialScope,
  initialOutfit,
  activityShortcut = false,
  base,
  busy,
  canDismiss = !busy,
  dates,
  onSave,
  onClose,
  onCloseAutoFocus,
}: {
  state: Workflow;
  repository: DresscodeRepository;
  initial?: Proposal;
  initialFinish?: 'direct' | 'poll';
  initialScope?: Scope;
  initialOutfit?: OutfitSuggestion;
  activityShortcut?: boolean;
  base?: Decision;
  busy: boolean;
  canDismiss?: boolean;
  dates: string[];
  onSave: (input: DraftInput, finish: Finish, duration: number) => Promise<void>;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const { copy, language } = useDresscodeCopy();
  const english = language === 'en';
  const combinationHint = english
    ? 'Choose one clothing style and one colour, then add the complete option to the poll.'
    : 'Chọn một kiểu trang phục và một màu, rồi thêm phương án hoàn chỉnh vào bình chọn.';
  const shortcutActivity =
    activityShortcut && initialScope?.scope_type === 'ACTIVITY'
      ? state.activities.find((activity) => activity.id === initialScope.target_id)
      : undefined;
  const [title, setTitle] = useState(
    initial?.title ??
      (shortcutActivity ? `Dresscode · ${shortcutActivity.title}`.slice(0, 100) : ''),
  );
  const [instruction, setInstruction] = useState(
    initial?.instruction ??
      (initialOutfit?.kind === 'special'
        ? initialOutfit.suggested_wear_duration_minutes
          ? `Concept mặc một phần tại lượt ghé; tham khảo ${initialOutfit.suggested_wear_duration_minutes} phút, tự chọn lúc mặc.`
          : 'Concept mặc một phần tại lượt ghé; chưa xác nhận thời lượng mặc.'
        : ''),
  );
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
    scope_type: initial?.scope_type ?? initialScope?.scope_type ?? 'TRIP',
    plan_date: initial?.plan_date ?? initialScope?.plan_date ?? dates[0] ?? '',
    session: initial?.session ?? initialScope?.session ?? 'MORNING',
    target_id: initial?.target_id ?? initialScope?.target_id ?? '',
    selection_mode: initial?.selection_mode ?? initialScope?.selection_mode ?? 'ALL',
    activity_ids: initial?.activity_ids ?? initialScope?.activity_ids ?? [],
  });
  const [stage, setStage] = useState<1 | 2>(initial || shortcutActivity || initialOutfit ? 2 : 1);
  const [savedScope, setSavedScope] = useState<Scope>(scope);
  const [scopeWarning, setScopeWarning] = useState(false);
  const [sheet, setSheet] = useState<'GARMENT' | 'COLOR' | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const scopeHeadingRef = useRef<HTMLHeadingElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const previousStage = useRef(stage);
  useEffect(() => {
    if (previousStage.current === stage) return;
    previousStage.current = stage;
    if (contentRef.current) contentRef.current.scrollTop = 0;
    if (stage === 1) scopeHeadingRef.current?.focus({ preventScroll: true });
    else nameRef.current?.focus({ preventScroll: true });
  }, [stage]);
  const [attributes, setAttributes] = useState<Attribute[]>(
    initial?.required_attributes ?? (initialOutfit ? ['GARMENT'] : []),
  );
  const [options, setOptions] = useState<EditableOptions>(() => ({
    COLOR:
      initial?.questions
        .find((q) => q.attribute === 'COLOR')
        ?.options.filter(
          (o) => finish === 'direct' || o.value.mode === 'FIXED' || o.value.mode === 'FREE',
        )
        .map((o) => ({ ...o, key: o.id }))
        .slice(0, hasCombinedOptions(initial?.questions ?? []) ? 1 : undefined) ?? [],
    GARMENT: initial?.questions
      .find((q) => q.attribute === 'GARMENT')
      ?.options.map((o) => {
        const option = { ...o, key: o.id };
        return finish === 'poll' ? pollGarment(option) : option;
      })
      ?.slice(0, hasCombinedOptions(initial?.questions ?? []) ? 1 : undefined) ?? [
      initialOutfit
        ? {
            ...newOption('GARMENT'),
            label: initialOutfit.name,
            value: { mode: 'REQUIRED', name: initialOutfit.name },
            outfit_id: initialOutfit.id,
            reference_image: initialOutfit.reference_image,
          }
        : newOption('GARMENT'),
    ],
  }));
  const singleDraft = Boolean(
    initial?.status === 'DRAFT' &&
    !initial.rounds.length &&
    initial.questions.every((question) => question.options.length <= 1),
  );
  const pairedFormat = !initial || hasCombinedOptions(initial.questions) || singleDraft;
  const pairedPoll = finish === 'poll' && pairedFormat;
  const customStyle =
    finish === 'direct' || pairedPoll
      ? options.GARMENT.find(
          (option) => !option.outfit_id && 'name' in option.value && option.value.name.trim(),
        )
      : undefined;
  const currentColor =
    finish === 'direct' || pairedPoll
      ? options.COLOR.find((option) => option.value.mode === 'FIXED')
      : undefined;
  const [combinations, setCombinations] = useState<EditableCombination[]>(() => {
    const saved = combinedOptions(initial?.questions ?? []).map((pair) => ({
      id: pair.id,
      color: { ...pair.color, key: pair.color.id },
      garment: { ...pair.garment, key: pair.garment.id },
    }));
    if (saved.length || !singleDraft || finish !== 'poll') return saved;
    const color = initial?.questions.find((question) => question.attribute === 'COLOR')?.options[0];
    const garment = initial?.questions.find((question) => question.attribute === 'GARMENT')
      ?.options[0];
    if (
      !color ||
      !garment ||
      !['FIXED', 'FREE'].includes(color.value.mode) ||
      !['REQUIRED', 'RECOMMENDED', 'FREE'].includes(garment.value.mode)
    )
      return [];
    return [
      {
        id: crypto.randomUUID(),
        color: { ...color, key: color.id },
        garment: pollGarment({ ...garment, key: garment.id }),
      },
    ];
  });
  const [singleDraftConverted, setSingleDraftConverted] = useState(finish === 'poll');
  const [editingCombinationId, setEditingCombinationId] = useState<string | null>(null);
  const [pollDraft, setPollDraft] = useState<{
    scopeKey: string;
    attributes: Attribute[];
    options: EditableOptions;
  } | null>(null);
  const [duration, setDuration] = useState(24);
  const [customColor, setCustomColor] = useState('#6F4BA3');
  const [customColorName, setCustomColorName] = useState('');
  const [customGarment, setCustomGarment] = useState<EditableOption>(() => newOption('GARMENT'));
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
  function assignOptions(attribute: Attribute, selected: EditableOption[]) {
    setOptions((previous) => ({ ...previous, [attribute]: selected }));
    const hasSelection = selected.some(
      (option) => !('name' in option.value) || Boolean(option.value.name.trim()),
    );
    setAttributes((previous) => {
      if (hasSelection) return previous.includes(attribute) ? previous : [...previous, attribute];
      // Saved proposals keep their required fields even if their choices are emptied.
      if (initial?.required_attributes.includes(attribute) || base?.values[attribute])
        return previous;
      return previous.filter((value) => value !== attribute);
    });
  }
  function pick(
    attribute: Attribute,
    value: Rule,
    label: string,
    mediaIds?: string[],
    outfit?: { outfit_id: string; reference_image?: OutfitReferenceImage | null },
  ) {
    if (
      finish === 'poll' &&
      options[attribute].length >= 10 &&
      !options[attribute].some((option) => optionKey(option.value) === optionKey(value))
    ) {
      setError(copy.maxOptions);
      return;
    }
    setError('');
    const next: EditableOption = {
      ...newOption(attribute),
      value,
      label,
      media_ids: outfit?.outfit_id ? [] : (mediaIds ?? []),
      ...(outfit ?? {}),
    };
    if (finish === 'direct' || pairedPoll) {
      const remove =
        attribute === 'GARMENT' &&
        options.GARMENT.some((option) => optionKey(option.value) === optionKey(value));
      assignOptions(attribute, remove ? [newOption('GARMENT')] : [next]);
      return;
    }
    const existing = options[attribute].find(
      (option) => optionKey(option.value) === optionKey(value),
    );
    const selected = existing
      ? options[attribute].filter((option) => option !== existing)
      : [
          ...options[attribute].filter(
            (option) => !('name' in option.value) || option.value.name.trim(),
          ),
          next,
        ].slice(0, 10);
    assignOptions(attribute, selected);
  }
  function changeFinish(next: 'direct' | 'poll') {
    if (next === finish) return;
    if (next === 'poll' && singleDraft && !singleDraftConverted) {
      const color = options.COLOR[0];
      const garment = options.GARMENT[0];
      if (
        color &&
        garment &&
        ['FIXED', 'FREE'].includes(color.value.mode) &&
        ['REQUIRED', 'RECOMMENDED', 'FREE'].includes(garment.value.mode)
      ) {
        setCombinations([
          {
            id: crypto.randomUUID(),
            color: { ...color },
            garment: pollGarment({ ...garment }),
          },
        ]);
      }
      setSingleDraftConverted(true);
    }
    const scopeKey = scopeIdentity(savedScope);
    const retained = pollDraft?.scopeKey === scopeKey ? pollDraft : null;
    if (next === 'direct') setPollDraft({ scopeKey, attributes, options });
    const candidates =
      next === 'poll' && retained
        ? {
            COLOR: [...options.COLOR, ...retained.options.COLOR.slice(1)],
            GARMENT: [...options.GARMENT, ...retained.options.GARMENT.slice(1)],
          }
        : options;
    const distinct = (choices: EditableOption[]) => {
      const seen = new Set<string | null>();
      return choices.filter((option) => {
        const key = optionKey(option.value);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    };
    setFinish(next);
    const converted =
      next === 'direct' || pairedFormat
        ? {
            COLOR: (next === 'poll'
              ? options.COLOR.filter(
                  (option) => option.value.mode === 'FIXED' || option.value.mode === 'FREE',
                )
              : options.COLOR
            ).slice(0, 1),
            GARMENT: options.GARMENT.length
              ? options.GARMENT.slice(0, 1).map((option) =>
                  next === 'poll' ? pollGarment(option) : option,
                )
              : [newOption('GARMENT')],
          }
        : {
            COLOR: distinct(
              candidates.COLOR.filter(
                (option) => option.value.mode === 'FIXED' || option.value.mode === 'FREE',
              ),
            ),
            GARMENT: distinct(candidates.GARMENT.map(pollGarment)),
          };
    setOptions(converted);
    setAttributes((previous) =>
      [...new Set([...(next === 'poll' ? (retained?.attributes ?? []) : []), ...previous])].filter(
        (attribute) =>
          initial?.required_attributes.includes(attribute) ||
          base?.values[attribute] ||
          converted[attribute].some(
            (option) => !('name' in option.value) || Boolean(option.value.name.trim()),
          ),
      ),
    );
  }
  function input(): DraftInput | null {
    const inputAttributes: Attribute[] = pairedPoll ? ['COLOR', 'GARMENT'] : attributes;
    const inputOptions: EditableOptions = pairedPoll
      ? {
          COLOR: combinations.map((pair) => ({
            ...pair.color,
            combination_id: pair.id,
          })),
          GARMENT: combinations.map((pair) => ({
            ...pair.garment,
            combination_id: pair.id,
          })),
        }
      : options;
    if (
      !title.trim() ||
      !inputAttributes.length ||
      ((scope.scope_type === 'DAY' || scope.scope_type === 'SESSION') && !scope.plan_date) ||
      (scope.scope_type === 'ACTIVITY' && !scope.target_id) ||
      (scope.selection_mode === 'SELECTED' &&
        !scope.activity_ids.some((value) => activities.some((a) => a.id === value)))
    )
      return null;
    const questions: DraftInput['questions'] = [];
    for (const attribute of inputAttributes) {
      if (!inputOptions[attribute].length) return null;
      const list: DraftInput['questions'][number]['options'] = [];
      for (const option of inputOptions[attribute]) {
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
            ? value.mode !== 'FIXED' && value.mode !== 'FREE'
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
          ...(pairedPoll && option.combination_id ? { combination_id: option.combination_id } : {}),
          label,
          value,
          ...(attribute === 'GARMENT' && option.outfit_id !== undefined
            ? { outfit_id: option.outfit_id }
            : {}),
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
      session: scope.scope_type === 'SESSION' ? scope.session : null,
      ...(scope.scope_type === 'TRIP' || scope.scope_type === 'ACTIVITY'
        ? { plan_date: null }
        : {}),
      ...(scope.scope_type !== 'ACTIVITY'
        ? { target_id: null }
        : { selection_mode: 'ALL', activity_ids: [] }),
      title: title.trim(),
      instruction: instruction.trim() || null,
      required_attributes: inputAttributes,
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
    base &&
    (pairedPoll ? (['COLOR', 'GARMENT'] as const) : attributes).some(
      (attribute) => base.origins[attribute] === 'POLL',
    ),
  );
  const selectedActivity = state.activities.find((activity) => activity.id === scope.target_id);
  const formatDate = (value: string) =>
    new Intl.DateTimeFormat(english ? 'en-GB' : 'vi-VN', {
      day: '2-digit',
      month: '2-digit',
      timeZone: 'UTC',
    }).format(new Date(`${value}T00:00:00Z`));
  const scopeNames: Record<Scope['scope_type'], string> = {
    TRIP: english ? 'Whole trip' : 'Cả chuyến',
    DAY: english ? 'Whole day' : 'Cả ngày',
    SESSION: english ? 'A session' : 'Cả buổi',
    ACTIVITY: english ? 'At a destination' : 'Theo địa điểm',
  };
  const scopeDetails =
    scope.scope_type === 'ACTIVITY'
      ? selectedActivity?.title
      : scope.scope_type === 'TRIP'
        ? dates.length
          ? `${formatDate(dates[0] ?? '')}${dates.length > 1 ? ` – ${formatDate(dates.at(-1) ?? '')}` : ''}`
          : ''
        : [
            scope.plan_date ? formatDate(scope.plan_date) : '',
            scope.scope_type === 'SESSION' && scope.session ? copy.sessions[scope.session] : '',
          ]
            .filter(Boolean)
            .join(' · ');
  const scopeValid =
    (scope.scope_type === 'TRIP' ||
      (scope.scope_type === 'ACTIVITY'
        ? Boolean(selectedActivity)
        : Boolean(scope.plan_date && dates.includes(scope.plan_date)))) &&
    (scope.scope_type !== 'SESSION' || Boolean(scope.session)) &&
    (scope.scope_type === 'ACTIVITY' ||
      scope.selection_mode === 'ALL' ||
      scope.activity_ids.some((activityId) => activities.some((a) => a.id === activityId)));
  const scopeConflict = scopeValid
    ? findDresscodeScopeConflict(scope, state, {
        excludeProposalId: initial?.id,
        baseDecisionId: base?.id ?? initial?.base_decision_id ?? undefined,
      })
    : null;
  const savedPollOptions =
    pollDraft?.scopeKey === scopeIdentity(savedScope) ? pollDraft.options : null;
  const pendingPollOptions = finish === 'poll' ? options : savedPollOptions;
  const hasPollChoices = Boolean(
    combinations.length ||
    (pendingPollOptions &&
      Object.values(pendingPollOptions).some((choices) =>
        choices.some((option) => !('name' in option.value) || Boolean(option.value.name.trim())),
      )),
  );
  const scopeEdited = scopeIdentity(scope) !== scopeIdentity(savedScope);
  const pollReady = Boolean(current?.questions.every((question) => question.options.length >= 2));
  const working = busy || submitting || mediaBusy;

  function advance() {
    if (!scopeValid || scopeConflict || working) return;
    if (scopeEdited) {
      setPollDraft(null);
      setCombinations([]);
      setEditingCombinationId(null);
      setSingleDraftConverted(true);
    }
    if (finish === 'poll' && scopeEdited) {
      setOptions({ COLOR: [], GARMENT: [newOption('GARMENT')] });
      if (!initial && !base) setAttributes([]);
    }
    setSavedScope(scope);
    setError('');
    setStage(2);
  }
  function editScope() {
    if (working || shortcutActivity) return;
    if (hasPollChoices) setScopeWarning(true);
    else setStage(1);
  }
  function openCustomGarment(option?: EditableOption) {
    setCustomGarment(option ?? newOption('GARMENT'));
    setSheet('GARMENT');
  }
  function saveCustomGarment() {
    if (!('name' in customGarment.value) || !customGarment.value.name.trim() || working) return;
    const name = customGarment.value.name.trim();
    const next = { ...customGarment, label: name, value: { mode: 'REQUIRED' as const, name } };
    const others = options.GARMENT.filter(
      (option) =>
        option.key !== next.key &&
        (!('name' in option.value) || option.value.name.trim()) &&
        optionKey(option.value) !== optionKey(next.value),
    );
    if (finish === 'poll' && others.length >= 10) {
      setError(copy.maxOptions);
      return;
    }
    assignOptions('GARMENT', finish === 'direct' || pairedPoll ? [next] : [...others, next]);
    setError('');
    setSheet(null);
  }
  const composerGarment = options.GARMENT[0];
  const composerColor = options.COLOR[0];
  const completeCombination = Boolean(
    composerGarment &&
    (composerGarment.value.mode === 'FREE' ||
      ('name' in composerGarment.value && composerGarment.value.name.trim())) &&
    composerColor &&
    (composerColor.value.mode === 'FREE' ||
      (composerColor.value.mode === 'FIXED' &&
        normalizeHex(composerColor.value.primary_color.hex))),
  );
  function combinationIdentity(pair: Pick<EditableCombination, 'color' | 'garment'>) {
    return JSON.stringify([
      'name' in pair.garment.value
        ? pair.garment.value.name.normalize('NFKC').trim().toLocaleLowerCase('vi')
        : pair.garment.value.mode,
      optionKey(pair.color.value),
    ]);
  }
  const duplicateCombination = Boolean(
    completeCombination &&
    composerColor &&
    composerGarment &&
    combinations.some(
      (pair) =>
        pair.id !== editingCombinationId &&
        combinationIdentity(pair) ===
          combinationIdentity({ color: composerColor, garment: composerGarment }),
    ),
  );
  function addCombination() {
    if (!completeCombination || !composerColor || !composerGarment || working) return;
    if (duplicateCombination)
      return setError(
        english
          ? 'This outfit and colour are already in the poll.'
          : 'Phương án trang phục và màu này đã có trong bình chọn.',
      );
    if (!editingCombinationId && combinations.length >= 10) return setError(copy.maxOptions);
    const existing = combinations.find((pair) => pair.id === editingCombinationId);
    const id = existing?.id ?? crypto.randomUUID();
    const clone = (option: EditableOption, saved?: EditableOption): EditableOption => ({
      ...option,
      id: saved?.id,
      key: saved?.key ?? crypto.randomUUID(),
    });
    const pair: EditableCombination = {
      id,
      color: clone(composerColor, existing?.color),
      garment: clone(pollGarment(composerGarment), existing?.garment),
    };
    setCombinations((previous) =>
      existing ? previous.map((old) => (old.id === id ? pair : old)) : [...previous, pair],
    );
    setOptions({ COLOR: [], GARMENT: [newOption('GARMENT')] });
    setCustomGarment(newOption('GARMENT'));
    setCustomColor('#6F4BA3');
    setCustomColorName('');
    setEditingCombinationId(null);
    setError('');
  }
  function editCombination(pair: EditableCombination) {
    setOptions({ COLOR: [pair.color], GARMENT: [pair.garment] });
    setAttributes(['COLOR', 'GARMENT']);
    setEditingCombinationId(pair.id);
    setError('');
  }
  async function submit(finish: Finish) {
    if (busy || mediaBusy || submittingRef.current || scopeConflict) return;
    if (pairedPoll && editingCombinationId)
      return setError(
        english
          ? 'Update the option or cancel editing before saving the poll.'
          : 'Cập nhật phương án hoặc hủy chỉnh sửa trước khi lưu bình chọn.',
      );
    const value = input();
    if (!value) return setError(copy.invalid);
    if (missingScopeAttributes.length)
      return setError(scopeChangeText(missingScopeAttributes, copy));
    if (finish === 'poll' && value.questions.some((q) => q.options.length < 2))
      return setError(copy.pollOptions);
    if (finish === 'direct' && value.questions.some((q) => q.options.length !== 1))
      return setError(copy.directOne);
    if (finish === 'direct' && requiresVote) return setError(copy.directRequiresPoll);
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
          setError(copy.directRequiresPoll);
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
        onCloseAutoFocus={onCloseAutoFocus}
        closeDisabled={working || !canDismiss}
        aria-busy={working || undefined}
        title={
          <>
            <span className={styles.overline} aria-hidden="true">
              {finish === 'poll' ? <Vote aria-hidden="true" /> : <Check aria-hidden="true" />}
              {finish === 'poll' ? copy.createPoll : copy.addDirect}
            </span>
            <span className={styles.dialogTitle}>
              {base ? copy.change : initial ? copy.edit : copy.add}
            </span>
          </>
        }
        description={
          stage === 1
            ? english
              ? 'Step 1/2 · Choose when the dress code applies.'
              : 'Bước 1/2 · Xác định thời điểm áp dụng.'
            : pairedPoll
              ? undefined
              : english
                ? 'Step 2/2 · Choose your clothing style and primary colour.'
                : 'Bước 2/2 · Chọn kiểu trang phục và màu chủ đạo cho nhóm.'
        }
        className={styles.dialog}
      >
        <form
          className={styles.form}
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            if (stage === 1) advance();
            else void submit('draft');
          }}
        >
          <div className={styles.stepTrack}>
            <ol
              className={styles.steps}
              aria-label={english ? 'Creation steps' : 'Các bước tạo Dresscode'}
            >
              <li
                className={stage === 1 ? styles.activeStep : styles.completedStep}
                aria-current={stage === 1 ? 'step' : undefined}
              >
                <b>{stage === 1 ? '1' : <Check aria-hidden="true" />}</b>
                {english ? 'Scope' : 'Phạm vi áp dụng'}
              </li>
              <li className={styles.stepConnector} aria-hidden="true" />
              <li
                className={stage === 2 ? styles.activeStep : undefined}
                aria-current={stage === 2 ? 'step' : undefined}
              >
                <b>2</b>
                {english ? 'Choose dress code' : 'Chọn Dresscode'}
              </li>
            </ol>
            <div className={styles.modeSwitch} role="group" aria-label={copy.createMode}>
              {state.permissions.can_confirm && (
                <button
                  type="button"
                  aria-pressed={finish === 'direct'}
                  disabled={working || requiresVote}
                  onClick={() => changeFinish('direct')}
                >
                  {copy.addDirect}
                </button>
              )}
              <button
                type="button"
                aria-pressed={finish === 'poll'}
                disabled={working}
                onClick={() => changeFinish('poll')}
              >
                {copy.poll}
              </button>
            </div>
          </div>
          <div ref={contentRef} className={styles.scrollBody}>
            {stage === 1 ? (
              <fieldset disabled={working} className={styles.scopeStage}>
                <div className={styles.stageHeading}>
                  <h3 ref={scopeHeadingRef} tabIndex={-1}>
                    {english ? 'When does your dress code apply?' : 'Dresscode áp dụng khi nào?'}
                  </h3>
                  <p>
                    {english
                      ? 'Only an identical time window is blocked. A whole-day dress code still allows dress codes for individual sessions.'
                      : 'Chỉ chặn khi trùng toàn bộ khoảng thời gian. Dresscode cả ngày vẫn cho phép thêm Dresscode theo buổi.'}
                  </p>
                </div>
                <div className={styles.scopeGrid} role="group" aria-label={copy.scope}>
                  {(
                    [
                      [
                        'TRIP',
                        MapPin,
                        scopeDetails && scope.scope_type === 'TRIP'
                          ? scopeDetails
                          : english
                            ? 'All itinerary days'
                            : 'Suốt hành trình',
                      ],
                      ['DAY', CalendarDays, english ? 'Choose a day' : 'Chọn ngày'],
                      [
                        'SESSION',
                        Sunrise,
                        english ? 'Morning / Afternoon / Evening' : 'Sáng / Chiều / Tối',
                      ],
                      ['ACTIVITY', MapPin, english ? 'From your itinerary' : 'Từ lịch trình'],
                    ] as const
                  ).map(([value, Icon, hint]) => (
                    <button
                      type="button"
                      key={value}
                      className={styles.scopeCard}
                      aria-label={scopeNames[value]}
                      aria-pressed={scope.scope_type === value}
                      disabled={Boolean(base) || Boolean(shortcutActivity)}
                      onClick={() =>
                        setScope({
                          ...scope,
                          scope_type: value,
                          activity_ids: [],
                          selection_mode: 'ALL',
                        })
                      }
                    >
                      <Icon aria-hidden="true" />
                      <span>
                        <strong>{scopeNames[value]}</strong>
                        <small>{hint}</small>
                      </span>
                    </button>
                  ))}
                </div>
                {(scope.scope_type === 'DAY' || scope.scope_type === 'SESSION') && (
                  <fieldset className={styles.subchoices}>
                    <legend>{english ? 'Choose a day' : 'Chọn ngày'}</legend>
                    <div className={styles.chipRow}>
                      {dates.map((day, index) => (
                        <button
                          type="button"
                          key={day}
                          className={styles.chip}
                          aria-pressed={scope.plan_date === day}
                          onClick={() => setScope({ ...scope, plan_date: day, activity_ids: [] })}
                        >
                          <CalendarDays aria-hidden="true" />
                          {english ? 'Day' : 'Ngày'} {index + 1}
                          <small>{formatDate(day)}</small>
                        </button>
                      ))}
                    </div>
                    {!dates.length && (
                      <p className={styles.helper}>
                        {english
                          ? 'Add trip dates before choosing a day.'
                          : 'Thêm ngày cho chuyến đi trước khi chọn phạm vi này.'}
                      </p>
                    )}
                  </fieldset>
                )}
                {scope.scope_type === 'SESSION' && (
                  <fieldset className={styles.subchoices}>
                    <legend>{english ? 'Choose a session' : 'Chọn buổi'}</legend>
                    <div className={styles.chipRow}>
                      {(
                        [
                          ['MORNING', Sunrise],
                          ['AFTERNOON', Sunset],
                          ['EVENING', Moon],
                        ] as const
                      ).map(([value, Icon]) => (
                        <button
                          type="button"
                          key={value}
                          className={styles.chip}
                          aria-pressed={scope.session === value}
                          onClick={() => setScope({ ...scope, session: value, activity_ids: [] })}
                        >
                          <Icon aria-hidden="true" />
                          {copy.sessions[value]}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                )}
                {scope.scope_type === 'ACTIVITY' && (
                  <div className={styles.placePicker}>
                    <Field
                      label={
                        english ? 'Choose an itinerary stop' : 'Chọn địa điểm trong lịch trình'
                      }
                    >
                      {(control) => (
                        <select
                          {...control}
                          className={styles.placeSelect}
                          value={scope.target_id ?? ''}
                          onChange={(event) =>
                            setScope({ ...scope, target_id: event.target.value })
                          }
                        >
                          <option value="">
                            {english ? 'Select a destination…' : 'Chọn một địa điểm…'}
                          </option>
                          {[
                            ...dates,
                            ...(state.activities.some(
                              (a) => !a.plan_date || !dates.includes(a.plan_date),
                            )
                              ? ['']
                              : []),
                          ].map((day) => (
                            <optgroup key={day} label={day ? formatDate(day) : copy.unscheduled}>
                              {state.activities
                                .filter((a) =>
                                  day
                                    ? a.plan_date === day
                                    : !a.plan_date || !dates.includes(a.plan_date),
                                )
                                .map((activity) => (
                                  <option key={activity.id} value={activity.id}>
                                    {activity.title}
                                    {activity.local_hour !== null
                                      ? ` · ${String(activity.local_hour).padStart(2, '0')}:00`
                                      : ''}
                                  </option>
                                ))}
                            </optgroup>
                          ))}
                        </select>
                      )}
                    </Field>
                    <div className={styles.timeSync}>
                      <Clock3 aria-hidden="true" />
                      <div>
                        <strong>
                          {selectedActivity
                            ? selectedActivity.title
                            : english
                              ? 'Choose a destination to see its schedule'
                              : 'Chọn địa điểm để xem thời gian'}
                        </strong>
                        <small>
                          {selectedActivity
                            ? [
                                selectedActivity.plan_date
                                  ? formatDate(selectedActivity.plan_date)
                                  : copy.unscheduled,
                                selectedActivity.local_hour !== null
                                  ? `${String(selectedActivity.local_hour).padStart(2, '0')}:00`
                                  : copy.noVisitTime,
                              ].join(' · ')
                            : english
                              ? 'The scope follows this stop in your itinerary.'
                              : 'Phạm vi được đồng bộ với lượt ghé trong lịch trình.'}
                        </small>
                      </div>
                    </div>
                    {!state.activities.length && (
                      <p className={styles.helper}>{copy.noActivities}</p>
                    )}
                  </div>
                )}
                {scope.scope_type !== 'ACTIVITY' && (
                  <div className={styles.coverageDetails}>
                    <label className={styles.checkboxLabel}>
                      <input
                        type="checkbox"
                        checked={scope.selection_mode === 'SELECTED'}
                        onChange={(event) =>
                          setScope({
                            ...scope,
                            selection_mode: event.target.checked ? 'SELECTED' : 'ALL',
                            activity_ids: event.target.checked ? scope.activity_ids : [],
                          })
                        }
                      />
                      {english ? 'Choose specific activities' : 'Tùy chọn hoạt động áp dụng'}
                    </label>
                    {scope.selection_mode === 'SELECTED' && (
                      <fieldset className={styles.activitySubset}>
                        <legend>{copy.affected}</legend>
                        {activities.map((activity) => (
                          <label key={activity.id} className={styles.checkboxLabel}>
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
                        <p className={styles.helper}>
                          {activities.length ? copy.selectedHelp : copy.noActivities}
                        </p>
                      </fieldset>
                    )}
                  </div>
                )}
                {hasPollChoices && (
                  <p className={styles.warning}>
                    <Info aria-hidden="true" />
                    <span>
                      {english
                        ? 'Changing the scope and continuing clears the selected poll options. Return to the original scope to keep them.'
                        : 'Nếu chọn phạm vi khác và bấm Tiếp tục, các phương án đã chọn sẽ bị xóa. Chọn lại phạm vi ban đầu thì vẫn giữ nguyên.'}
                    </span>
                  </p>
                )}
              </fieldset>
            ) : (
              <div className={cn(styles.builder, finish === 'poll' && styles.pollBuilder)}>
                <fieldset disabled={working} className={styles.builderMain}>
                  <div className={styles.contextBar}>
                    <CalendarDays aria-hidden="true" />
                    <span>
                      <small>{english ? 'APPLIES TO' : 'PHẠM VI ÁP DỤNG'}</small>
                      <strong>
                        {scopeNames[scope.scope_type]}
                        {scopeDetails && ` · ${scopeDetails}`}
                      </strong>
                    </span>
                    {!shortcutActivity && (
                      <button
                        type="button"
                        onClick={editScope}
                        aria-label={english ? 'Edit scope' : 'Sửa phạm vi áp dụng'}
                        title={english ? 'Edit scope' : 'Sửa phạm vi áp dụng'}
                      >
                        <Pencil aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  {shortcutActivity && <span className="sr-only">{copy.activityDetailsStep}</span>}
                  <Field label={copy.name} className={styles.nameField}>
                    {(control) => (
                      <Input
                        {...control}
                        ref={nameRef}
                        required
                        maxLength={100}
                        value={title}
                        placeholder={
                          english
                            ? 'Give your group’s dress code a name'
                            : 'Đặt tên Dresscode của nhóm'
                        }
                        onChange={(event) => setTitle(event.target.value)}
                      />
                    )}
                  </Field>
                  <section className={styles.outfitBlock}>
                    <div className={styles.sectionTitle}>
                      <span>02</span>
                      <h3>
                        {finish === 'poll'
                          ? english
                            ? pairedPoll
                              ? 'Build one option'
                              : 'Choose poll options'
                            : pairedPoll
                              ? 'Phối một phương án'
                              : 'Chọn phương án Dresscode'
                          : english
                            ? 'Choose your dress code'
                            : 'Phối Dresscode cho nhóm'}
                      </h3>
                      {pairedPoll && (
                        <Popover.Root>
                          <Popover.Trigger asChild>
                            <button
                              type="button"
                              className={styles.headingHelp}
                              aria-label={
                                english ? 'How to build an option' : 'Hướng dẫn phối phương án'
                              }
                              title={combinationHint}
                            >
                              <Lightbulb aria-hidden="true" />
                            </button>
                          </Popover.Trigger>
                          <Popover.Portal>
                            <Popover.Content
                              side="top"
                              align="start"
                              sideOffset={6}
                              collisionPadding={12}
                              aria-label={
                                english ? 'How to build an option' : 'Hướng dẫn phối phương án'
                              }
                              onOpenAutoFocus={(event) => event.preventDefault()}
                              className="z-[60] w-72 max-w-[calc(100vw-24px)] rounded-xl border border-border bg-surface p-3 text-xs leading-relaxed text-ink shadow-pop"
                            >
                              {combinationHint}
                            </Popover.Content>
                          </Popover.Portal>
                        </Popover.Root>
                      )}
                    </div>
                    {(['GARMENT', 'COLOR'] as const).map((attribute) => (
                      <section key={attribute} className={styles.choiceGroup}>
                        {attribute === 'COLOR' && (
                          <div className={styles.choiceHeading}>
                            <h4>
                              <Palette aria-hidden="true" />
                              {english ? 'Primary colour' : 'Màu chủ đạo'}
                            </h4>
                          </div>
                        )}
                        {attribute === 'GARMENT' ? (
                          <>
                            <OutfitSuggestions
                              variant="editor"
                              customStyle={
                                customStyle && 'name' in customStyle.value
                                  ? customStyle.value.name
                                  : undefined
                              }
                              onCustom={() => openCustomGarment(customStyle)}
                              repository={repository}
                              tripId={state.trip_id}
                              scope={scope}
                              activities={state.activities}
                              version={state.plan_version}
                              poll={finish === 'poll' && !pairedPoll}
                              freeSelected={options.GARMENT.some(
                                (option) => option.value.mode === 'FREE',
                              )}
                              selectedNames={options.GARMENT.flatMap((option) =>
                                'name' in option.value ? [option.value.name] : [],
                              )}
                              onPick={(idea) => {
                                if ('mode' in idea)
                                  pick('GARMENT', { mode: 'FREE' }, copy.modes.FREE);
                                else
                                  pick(
                                    'GARMENT',
                                    { mode: 'REQUIRED', name: idea.name },
                                    idea.name,
                                    idea.media_ids,
                                    {
                                      outfit_id: idea.outfit_id,
                                      reference_image: idea.reference_image,
                                    },
                                  );
                              }}
                            />
                            {finish !== 'direct' &&
                              options.GARMENT.some((option) => option.value.mode === 'INHERIT') && (
                                <p className={styles.helper}>{copy.modes.INHERIT}</p>
                              )}
                          </>
                        ) : (
                          <>
                            <ColorSuggestions
                              variant="editor"
                              showEmptyMessage={finish !== 'direct'}
                              currentColor={
                                currentColor?.value.mode === 'FIXED'
                                  ? currentColor.value.primary_color
                                  : undefined
                              }
                              onCustom={() => {
                                if (currentColor?.value.mode === 'FIXED') {
                                  const { hex, name_vi } = currentColor.value.primary_color;
                                  setCustomColor(hex);
                                  setCustomColorName(
                                    name_vi.toUpperCase() === hex.toUpperCase() ? '' : name_vi,
                                  );
                                }
                                setSheet('COLOR');
                              }}
                              onFree={() => pick('COLOR', { mode: 'FREE' }, copy.modes.FREE)}
                              freeSelected={options.COLOR.some(
                                (option) => option.value.mode === 'FREE',
                              )}
                              repository={repository}
                              tripId={state.trip_id}
                              scope={scope}
                              version={state.plan_version}
                              selectedOutfitIds={
                                attributes.includes('GARMENT')
                                  ? options.GARMENT.flatMap((option) =>
                                      option.outfit_id &&
                                      (option.value.mode === 'REQUIRED' ||
                                        option.value.mode === 'RECOMMENDED')
                                        ? [option.outfit_id]
                                        : [],
                                    )
                                  : []
                              }
                              selectedHexes={options.COLOR.flatMap((option) =>
                                option.value.mode === 'FIXED'
                                  ? [option.value.primary_color.hex]
                                  : [],
                              )}
                              onPick={(color) =>
                                pick(
                                  'COLOR',
                                  { mode: 'FIXED', primary_color: color },
                                  color.name_vi,
                                )
                              }
                            />
                          </>
                        )}
                      </section>
                    ))}
                    {finish === 'poll' && !pairedPoll && (
                      <p className={styles.helper}>{copy.pollHint}</p>
                    )}
                    {pairedPoll && (
                      <div className={styles.combinationActions}>
                        <Button
                          type="button"
                          disabled={
                            working ||
                            !completeCombination ||
                            duplicateCombination ||
                            (!editingCombinationId && combinations.length >= 10)
                          }
                          onClick={addCombination}
                        >
                          <Plus aria-hidden="true" />
                          {editingCombinationId
                            ? english
                              ? 'Update option'
                              : 'Cập nhật phương án'
                            : copy.addOption}
                        </Button>
                        {editingCombinationId && (
                          <Button
                            type="button"
                            variant="ghost"
                            disabled={working}
                            onClick={() => setEditingCombinationId(null)}
                          >
                            {english ? 'Cancel editing' : 'Hủy chỉnh sửa'}
                          </Button>
                        )}
                        {duplicateCombination && (
                          <p role="status" className={styles.helper}>
                            {english
                              ? 'This outfit and colour are already in the poll.'
                              : 'Phương án trang phục và màu này đã có trong bình chọn.'}
                          </p>
                        )}
                      </div>
                    )}
                  </section>
                  <Field label={copy.instruction} className={styles.noteField}>
                    {(control) => (
                      <Textarea
                        {...control}
                        className={styles.noteInput}
                        rows={2}
                        maxLength={10000}
                        value={instruction}
                        onChange={(event) => setInstruction(event.target.value)}
                      />
                    )}
                  </Field>
                </fieldset>
                {finish === 'poll' && (
                  <aside
                    className={styles.pollAside}
                    aria-label={english ? 'Poll draft' : 'Bản nháp bình chọn'}
                  >
                    <h3>
                      {english ? 'Your options' : 'Các phương án'}
                      <span>
                        {pairedPoll
                          ? combinations.length
                          : attributes.reduce(
                              (count, attribute) =>
                                count +
                                options[attribute].filter(
                                  (option) => !('name' in option.value) || option.value.name.trim(),
                                ).length,
                              0,
                            )}
                      </span>
                    </h3>
                    <div className={styles.pollOptions}>
                      {pairedPoll ? (
                        <section
                          aria-label={english ? 'Complete options' : 'Các phương án hoàn chỉnh'}
                        >
                          {!combinations.length && (
                            <div className={styles.emptyOptions}>
                              {english
                                ? 'Build an outfit with a colour on the left, then add your first option.'
                                : 'Phối kiểu trang phục cùng màu, rồi bấm Thêm phương án.'}
                            </div>
                          )}
                          {combinations.map((pair, index) => {
                            const name =
                              'name' in pair.garment.value
                                ? outfitDisplayName(pair.garment.value.name)
                                : copy.modes[pair.garment.value.mode];
                            return (
                              <div key={pair.id} className={styles.pollOption}>
                                <OutfitThumbnail
                                  name={name}
                                  repository={repository}
                                  tripId={state.trip_id}
                                  mediaId={pair.garment.media_ids?.[0]}
                                  referenceImage={pair.garment.reference_image}
                                  version={state.plan_version}
                                  free={pair.garment.value.mode === 'FREE'}
                                  className={styles.optionThumbnail}
                                />
                                <div className={styles.combinationText}>
                                  <small>
                                    {copy.option} {index + 1}
                                  </small>
                                  <strong>{name}</strong>
                                  <span>
                                    <i
                                      className={
                                        pair.color.value.mode === 'FREE'
                                          ? styles.freeSwatch
                                          : undefined
                                      }
                                      style={
                                        pair.color.value.mode === 'FIXED'
                                          ? { backgroundColor: pair.color.value.primary_color.hex }
                                          : undefined
                                      }
                                      aria-hidden="true"
                                    />
                                    {pair.color.value.mode === 'FIXED'
                                      ? pair.color.value.primary_color.name_vi
                                      : english
                                        ? 'Any colour'
                                        : 'Màu tự do'}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  disabled={working}
                                  aria-label={`${english ? 'Edit option' : 'Sửa phương án'} ${index + 1}`}
                                  onClick={() => editCombination(pair)}
                                >
                                  <Pencil aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  disabled={working}
                                  aria-label={`${copy.removeOption} ${index + 1}`}
                                  onClick={() => {
                                    setCombinations((previous) =>
                                      previous.filter((old) => old.id !== pair.id),
                                    );
                                    if (editingCombinationId === pair.id)
                                      setEditingCombinationId(null);
                                  }}
                                >
                                  <X aria-hidden="true" />
                                </button>
                              </div>
                            );
                          })}
                        </section>
                      ) : (
                        attributes.map((attribute) => {
                          const choices = options[attribute].filter(
                            (option) => !('name' in option.value) || option.value.name.trim(),
                          );
                          return (
                            <section key={attribute}>
                              <h4>
                                {attribute === 'GARMENT' ? copy.garment : copy.color}
                                <span>{choices.length}/10</span>
                              </h4>
                              {!choices.length && (
                                <div className={styles.emptyOptions}>
                                  {english
                                    ? 'Your selected options will appear here.'
                                    : 'Các phương án bạn chọn sẽ xuất hiện ở đây.'}
                                </div>
                              )}
                              {choices.map((option) => (
                                <div key={option.key} className={styles.pollOption}>
                                  {attribute === 'GARMENT' ? (
                                    <OutfitThumbnail
                                      name={
                                        'name' in option.value
                                          ? option.value.name
                                          : copy.modes[option.value.mode]
                                      }
                                      repository={repository}
                                      tripId={state.trip_id}
                                      mediaId={option.media_ids?.[0]}
                                      referenceImage={option.reference_image}
                                      version={state.plan_version}
                                      free={option.value.mode === 'FREE'}
                                      className={styles.optionThumbnail}
                                    />
                                  ) : (
                                    <span
                                      className={cn(
                                        styles.colorPreview,
                                        option.value.mode === 'FREE' && styles.freeColorPreview,
                                      )}
                                      style={
                                        option.value.mode === 'FIXED'
                                          ? { backgroundColor: option.value.primary_color.hex }
                                          : undefined
                                      }
                                      title={
                                        option.value.mode === 'FIXED'
                                          ? option.value.primary_color.name_vi
                                          : `${copy.color} · ${copy.modes[option.value.mode]}`
                                      }
                                      aria-hidden="true"
                                    >
                                      {option.value.mode !== 'FIXED' && <Palette />}
                                    </span>
                                  )}
                                  <strong>
                                    {option.label ||
                                      ('name' in option.value
                                        ? outfitDisplayName(option.value.name)
                                        : copy.modes[option.value.mode])}
                                  </strong>
                                  {attribute === 'GARMENT' &&
                                    !option.outfit_id &&
                                    'name' in option.value && (
                                      <button
                                        type="button"
                                        disabled={working}
                                        aria-label={`${english ? 'Edit' : 'Sửa'} ${option.label}`}
                                        title={english ? 'Edit' : 'Sửa'}
                                        onClick={() => openCustomGarment(option)}
                                      >
                                        <Pencil aria-hidden="true" />
                                      </button>
                                    )}
                                  <button
                                    type="button"
                                    disabled={working}
                                    aria-label={`${english ? 'Remove' : 'Xóa'} ${option.label || copy.option}`}
                                    onClick={() =>
                                      assignOptions(
                                        attribute,
                                        options[attribute].filter((old) => old.key !== option.key),
                                      )
                                    }
                                  >
                                    <X aria-hidden="true" />
                                  </button>
                                </div>
                              ))}
                            </section>
                          );
                        })
                      )}
                    </div>
                    <fieldset disabled={working} className={styles.duration}>
                      <legend>{copy.duration}</legend>
                      <div className={styles.chipRow}>
                        {[
                          [1, copy.hour],
                          [24, copy.dayDuration],
                          [72, copy.threeDays],
                        ].map(([hours, label]) => (
                          <button
                            type="button"
                            key={hours}
                            className={styles.chip}
                            aria-pressed={duration === hours}
                            onClick={() => setDuration(Number(hours))}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </fieldset>
                    <div className={styles.asideHint}>
                      <Info aria-hidden="true" />
                      <span>
                        {pairedPoll
                          ? english
                            ? 'The winning outfit and colour are applied together as one option.'
                            : 'Kiểu trang phục và màu của phương án thắng được áp dụng cùng nhau.'
                          : english
                            ? 'Outfit and colour are voted on separately in the same ballot.'
                            : 'Kiểu trang phục và màu sắc được bình chọn riêng trong cùng một phiếu.'}
                      </span>
                    </div>
                  </aside>
                )}
              </div>
            )}
            {(scopeConflict || error || missingScopeAttributes.length > 0) && (
              <div className={styles.feedback}>
                {scopeConflict && (
                  <div role="alert" className={styles.warning}>
                    <Info aria-hidden="true" />
                    <span>
                      <strong>
                        {english
                          ? 'This exact time window is already occupied'
                          : 'Trùng toàn bộ khoảng thời gian'}
                      </strong>
                      <br />
                      {scopeConflict.title}
                      {scopeDetails && ` · ${scopeDetails}`}
                      <br />
                      {copy.scopeOccupied}
                    </span>
                  </div>
                )}
                {error && !scopeConflict && (
                  <p role="alert" className={styles.error}>
                    {error}
                  </p>
                )}
                {missingScopeAttributes.length > 0 && (
                  <p role="status" className={styles.warning}>
                    {scopeChangeText(missingScopeAttributes, copy)}
                  </p>
                )}
              </div>
            )}
          </div>
          <footer className={styles.footer}>
            <button
              type="button"
              className={styles.backButton}
              disabled={working || !canDismiss}
              onClick={stage === 1 || shortcutActivity ? onClose : editScope}
            >
              <ArrowLeft aria-hidden="true" />
              {stage === 1 || shortcutActivity ? copy.close : english ? 'Scope' : 'Phạm vi'}
            </button>
            <div className={styles.footerActions}>
              {stage === 1 ? (
                <Button
                  key="scope-continue"
                  type="button"
                  className={styles.primaryButton}
                  disabled={!scopeValid || Boolean(scopeConflict) || working}
                  onClick={(event) => {
                    // The next screen has a submit button in this position. Cancel the native
                    // click action before React replaces the scope controls.
                    event.preventDefault();
                    advance();
                  }}
                >
                  {english ? 'Continue' : 'Tiếp tục'}
                  <ArrowRight aria-hidden="true" />
                </Button>
              ) : (
                <>
                  <Button
                    key="save-draft"
                    type="submit"
                    variant="outline"
                    className={styles.draftButton}
                    loading={submissionFinish === 'draft'}
                    disabled={
                      working ||
                      Boolean(scopeConflict) ||
                      (pairedPoll && Boolean(editingCombinationId))
                    }
                  >
                    {copy.saveDraft}
                  </Button>
                  {finish === 'direct' && state.permissions.can_confirm && (
                    <Button
                      className={styles.primaryButton}
                      loading={submissionFinish === 'direct'}
                      disabled={
                        working ||
                        Boolean(scopeConflict) ||
                        !current ||
                        missingScopeAttributes.length > 0 ||
                        requiresVote
                      }
                      onClick={() => void submit('direct')}
                    >
                      {copy.saveNow}
                      <ArrowRight aria-hidden="true" />
                    </Button>
                  )}
                  {finish === 'poll' && (
                    <Button
                      className={styles.primaryButton}
                      loading={submissionFinish === 'poll'}
                      disabled={
                        working ||
                        Boolean(scopeConflict) ||
                        !current ||
                        !pollReady ||
                        Boolean(editingCombinationId) ||
                        missingScopeAttributes.length > 0
                      }
                      onClick={() => void submit('poll')}
                    >
                      {copy.createPoll}
                      <ArrowRight aria-hidden="true" />
                    </Button>
                  )}
                </>
              )}
            </div>
          </footer>
        </form>
        <Dialog open={scopeWarning} onOpenChange={setScopeWarning}>
          <DialogContent
            role="alertdialog"
            title={english ? 'Edit the dress code scope?' : 'Chỉnh sửa phạm vi áp dụng?'}
            className={styles.confirmation}
          >
            <div className={styles.warningIcon}>
              <Info aria-hidden="true" />
            </div>
            <p>
              {english
                ? 'Changing the scope and continuing will clear the selected options. Returning to the original scope keeps every option.'
                : 'Nếu bạn chọn phạm vi khác và nhấn Tiếp tục, các phương án đã chọn sẽ bị xóa. Nếu chọn lại đúng phạm vi ban đầu, mọi phương án được giữ nguyên.'}
            </p>
            <div className={styles.confirmActions}>
              <Button variant="outline" onClick={() => setScopeWarning(false)}>
                {english ? 'Stay on step 2' : 'Ở lại bước 2'}
              </Button>
              <Button
                onClick={() => {
                  setScopeWarning(false);
                  setStage(1);
                }}
              >
                {english ? 'Edit scope' : 'Về phạm vi'}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
        <Dialog
          open={sheet !== null}
          onOpenChange={(open) => {
            if (!open && !working) setSheet(null);
          }}
        >
          <DialogContent
            closeDisabled={working}
            title={
              sheet === 'GARMENT'
                ? english
                  ? 'Create a clothing style'
                  : 'Tạo kiểu trang phục'
                : english
                  ? 'Add a colour'
                  : 'Thêm màu'
            }
            className={styles.sheet}
          >
            <p className={styles.sheetIntro}>
              {sheet === 'GARMENT'
                ? english
                  ? 'Name your style and add a reference image for the group.'
                  : 'Đặt tên kiểu trang phục và thêm một ảnh để nhóm dễ hình dung.'
                : english
                  ? 'Name your colour and choose a shade.'
                  : 'Đặt tên và chọn sắc màu riêng cho nhóm.'}
            </p>
            <fieldset disabled={working} className={styles.sheetFields}>
              {sheet === 'GARMENT' ? (
                <OptionFields
                  option={customGarment}
                  index={0}
                  poll={false}
                  copy={copy}
                  onChange={setCustomGarment}
                  onRemove={undefined}
                  repository={repository}
                  state={state}
                  onBusy={setMediaBusy}
                />
              ) : (
                <>
                  <Field label={copy.colorName}>
                    {(control) => (
                      <Input
                        {...control}
                        maxLength={60}
                        value={customColorName}
                        placeholder={english ? 'e.g. Sand beige' : 'Ví dụ: Be cát'}
                        onChange={(event) => setCustomColorName(event.target.value)}
                      />
                    )}
                  </Field>
                  <div className={styles.colorEditor}>
                    <label>
                      {copy.customColor}
                      <input
                        type="color"
                        aria-label={copy.customColor}
                        value={normalizeHex(customColor) || '#000000'}
                        onChange={(event) => setCustomColor(event.target.value.toUpperCase())}
                      />
                    </label>
                    <Field label={copy.hex}>
                      {(control) => (
                        <Input
                          {...control}
                          value={customColor}
                          maxLength={7}
                          onChange={(event) => setCustomColor(event.target.value.toUpperCase())}
                        />
                      )}
                    </Field>
                  </div>
                </>
              )}
            </fieldset>
            <div className={styles.sheetActions}>
              <Button variant="ghost" disabled={working} onClick={() => setSheet(null)}>
                <ArrowLeft aria-hidden="true" />
                {english ? 'Back' : 'Quay lại'}
              </Button>
              <Button
                disabled={
                  working ||
                  (sheet === 'GARMENT'
                    ? !('name' in customGarment.value) || !customGarment.value.name.trim()
                    : !normalizeHex(customColor))
                }
                onClick={() => {
                  if (sheet === 'GARMENT') saveCustomGarment();
                  else {
                    const hex = normalizeHex(customColor);
                    if (!hex) return;
                    pick(
                      'COLOR',
                      {
                        mode: 'FIXED',
                        primary_color: { name_vi: customColorName.trim() || hex, hex },
                      },
                      customColorName.trim() || hex,
                    );
                    setSheet(null);
                  }
                }}
              >
                {sheet === 'GARMENT'
                  ? english
                    ? 'Save clothing style'
                    : 'Lưu kiểu trang phục'
                  : copy.addCustomColor}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  );
}
