import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Check, Lock, Palette, Plus, Shirt } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge, Skeleton } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { isApiError } from '@/lib/api/client';
import { cn } from '@/lib/utils';
import { tripDates } from '@/features/plan/itinerary-model';
import { DressImage } from '@/features/plan/components/dress-image';
import type { Trip } from '@/features/trips/trips-repository';
import { useDresscodeCopy, type DresscodeCopy } from './dresscode-copy';
import { DresscodeEditor, selectClass, type Finish } from './dresscode-editor';
import { DresscodeCreateChoice } from './dresscode-create-choice';
import { DresscodeBoard } from './dresscode-board';
import { ConfirmedDresscodeDetail } from './confirmed-dresscode-detail';
import {
  canEnd,
  effectiveDecision,
  latestRound,
  leaders,
  missingAttributes,
  resultFor,
  scopeVersion,
  scopeText,
  outfitDisplayName,
  validSelection,
  combinedOptions,
  hasCombinedOptions,
  matchedCombination,
} from './dresscode-model';
import { useDresscode, useDresscodeCommands } from './dresscode-queries';
import { ReferenceGallery } from './reference-media';
import { OutfitCard } from './outfit-card';
import { OutfitThumbnail } from './outfit-thumbnail';
import type { OutfitDiscoveryIntent } from './outfit-discovery-model';
import { PhotoProposalDialog } from './photo-proposal-dialog';
import { CombinationBallot } from './combination-ballot';
import { CombinationProposalDialog } from './combination-proposal-dialog';
import { dresscodeDomainError } from './dresscode-errors';
import { normalizeLegacyDresscodes, type LegacyDresscode } from './legacy-dresscodes';
import type {
  Attribute,
  Command,
  Decision,
  DraftInput,
  DresscodeRepository,
  Proposal,
  Rule,
  Scope,
  OutfitSuggestion,
  Workflow,
} from './dresscode-types';

export function RuleSummary({ rule }: { rule: Rule | null | undefined }) {
  const { copy } = useDresscodeCopy();
  if (!rule) return <span className="text-muted-foreground">{copy.noOfficial}</span>;
  if (rule.mode === 'FIXED')
    return (
      <span className="inline-flex items-center gap-2">
        <span
          aria-hidden="true"
          className="size-5 shrink-0 rounded-full border border-input"
          style={{ backgroundColor: rule.primary_color.hex }}
        />
        {rule.primary_color.name_vi || rule.primary_color.hex}
      </span>
    );
  if ('name' in rule)
    return (
      <span className="inline-flex flex-wrap items-center gap-2">
        {outfitDisplayName(rule.name)}
        <Badge tone={rule.mode === 'REQUIRED' ? 'warning' : 'neutral'}>
          {copy.modes[rule.mode]}
        </Badge>
      </span>
    );
  return <span>{copy.modes[rule.mode]}</span>;
}

function savedScopeText(dress: LegacyDresscode, state: Workflow, copy: DresscodeCopy) {
  if (dress.scope_type === 'ACTIVITY')
    return (
      state.activities.find((activity) => activity.id === dress.target_id)?.title ?? copy.activity
    );
  return [
    copy.scopes[dress.scope_type],
    dress.plan_date,
    dress.session ? copy.sessions[dress.session] : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

function navigateOutfits(event: KeyboardEvent<HTMLDivElement>) {
  const target = event.target;
  if (!(target instanceof HTMLButtonElement) || target.getAttribute('role') !== 'radio') return;
  const movement = ['ArrowRight', 'ArrowDown'].includes(event.key)
    ? 1
    : ['ArrowLeft', 'ArrowUp'].includes(event.key)
      ? -1
      : 0;
  if (!movement && event.key !== 'Home' && event.key !== 'End') return;
  const cards = [
    ...event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="radio"]'),
  ].filter((card) => !card.disabled);
  if (!cards.length) return;
  event.preventDefault();
  const index = cards.indexOf(target);
  const next =
    event.key === 'Home'
      ? cards[0]
      : event.key === 'End'
        ? cards.at(-1)
        : cards[(index + movement + cards.length) % cards.length];
  next?.focus();
  if (next?.getAttribute('aria-checked') !== 'true') next?.click();
}

export function ProposalDetail({
  proposal,
  state,
  busy,
  canDismiss = !busy,
  repository,
  now,
  onCommand,
  onEdit,
  onClose,
  onCloseAutoFocus,
}: {
  proposal: Proposal;
  state: Workflow;
  busy: boolean;
  canDismiss?: boolean;
  repository: DresscodeRepository;
  now: number;
  onCommand: (command: Command) => Promise<void>;
  onEdit: () => void;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const { copy, language } = useDresscodeCopy();
  const [selection, setSelection] = useState<Partial<Record<Attribute, string>>>({});
  const [duration, setDuration] = useState(24);
  const [proposing, setProposing] = useState(false);
  const [expandedReferences, setExpandedReferences] = useState<Record<string, boolean>>({});
  const round = latestRound(proposal);
  const paired = hasCombinedOptions(proposal.questions);
  const isDraft = proposal.status === 'DRAFT';
  const active = state.decisions.find((d) => d.active && d.proposal_id === proposal.id);
  const activePairs = active
    ? combinedOptions(proposal.questions).filter(
        (pair) =>
          JSON.stringify(pair.color.value) === JSON.stringify(active.values.COLOR) &&
          JSON.stringify(pair.garment.value) === JSON.stringify(active.values.GARMENT),
      )
    : [];
  const activePair = activePairs.length === 1 ? activePairs[0] : undefined;
  const base = effectiveDecision(state, proposal);
  const open = round?.status === 'OPEN' && Date.parse(round.closes_at) > now;
  const canVote = Boolean(open && round?.eligible !== false && state.permissions.can_vote && !busy);
  const missing = missingAttributes(proposal, now);
  const selections = Object.fromEntries(
    proposal.required_attributes.map((attribute) => {
      const validLeaders = leaders(resultFor(proposal, attribute, now));
      return [
        attribute,
        selection[attribute] ?? (validLeaders.length === 1 ? validLeaders[0] : ''),
      ];
    }),
  ) as Partial<Record<Attribute, string>>;
  const directProtected =
    Boolean(proposal.requires_revote_attributes?.length) ||
    proposal.required_attributes.some((attribute) => base?.origins[attribute] === 'POLL');
  const canConfirm =
    state.permissions.can_confirm &&
    !busy &&
    proposal.can_confirm !== false &&
    (isDraft
      ? !directProtected &&
        proposal.required_attributes.every((a) => Boolean(selection[a])) &&
        (!paired || Boolean(matchedCombination(proposal.questions, selection)))
      : Boolean(round && canEnd(round, now) && validSelection(proposal, selections, now)));
  const finalStatus = proposal.status === 'CONFIRMED' || proposal.status === 'CANCELLED';
  const contentLocked =
    proposal.content_locked ||
    proposal.rounds.some((item) =>
      Object.values(item.tally).some((tally) => tally && tally.total_votes > 0),
    );
  const garmentQuestion = proposal.questions.find((question) => question.attribute === 'GARMENT');
  const canPropose =
    state.permissions.can_vote &&
    (!paired || !isDraft || state.permissions.can_edit) &&
    !finalStatus &&
    !contentLocked &&
    (isDraft || Boolean(open && round?.attributes.includes('GARMENT'))) &&
    Boolean(garmentQuestion && garmentQuestion.options.length < 10);
  const showBallot = !finalStatus;
  const canReround =
    state.permissions.can_edit &&
    !busy &&
    Boolean(
      round &&
      (round.status === 'CLOSED' ||
        (round.status === 'OPEN' && Date.parse(round.closes_at) <= now)),
    );
  const answers = (round?.attributes ?? []).flatMap((attribute) => {
    const optionId = selection[attribute] ?? round?.my_answers[attribute];
    return optionId ? [{ attribute, option_id: optionId }] : [];
  });
  const completeBallot = Boolean(
    round?.attributes.length &&
    answers.length === round.attributes.length &&
    answers.every((answer) =>
      (round.questions ?? proposal.questions)
        .find((question) => question.attribute === answer.attribute)
        ?.options.some((option) => option.id === answer.option_id),
    ) &&
    (!paired ||
      Boolean(
        matchedCombination(
          round?.questions ?? proposal.questions,
          Object.fromEntries(answers.map((answer) => [answer.attribute, answer.option_id])),
        ),
      )),
  );
  const run = (command: Command) => {
    void onCommand(command).catch(() => undefined);
  };
  const pairedInteractive = isDraft
    ? state.permissions.can_confirm && !busy
    : canVote &&
      Boolean(round?.attributes.includes('COLOR') && round.attributes.includes('GARMENT')) &&
      !proposal.ready_results.COLOR &&
      !proposal.ready_results.GARMENT;
  const canSelectPairResult =
    Boolean(round && canEnd(round, now)) && state.permissions.can_confirm && !busy;
  const pairAnswers = Object.fromEntries(
    (['COLOR', 'GARMENT'] as const).map((attribute) => [
      attribute,
      selection[attribute] ??
        (pairedInteractive ? round?.my_answers[attribute] : selections[attribute]),
    ]),
  );
  const selectedPair = matchedCombination(round?.questions ?? proposal.questions, pairAnswers);
  const pairLeaders = combinedOptions(round?.questions ?? proposal.questions)
    .filter(
      (pair) =>
        leaders(resultFor(proposal, 'COLOR', now)).includes(pair.color.id) &&
        leaders(resultFor(proposal, 'GARMENT', now)).includes(pair.garment.id),
    )
    .map((pair) => pair.id);
  if (active && proposal.status === 'CONFIRMED')
    return (
      <ConfirmedDresscodeDetail
        proposal={proposal}
        decision={active}
        state={state}
        repository={repository}
        busy={busy}
        canDismiss={canDismiss}
        onCommand={onCommand}
        onEdit={onEdit}
        onClose={onClose}
        onCloseAutoFocus={onCloseAutoFocus}
      />
    );
  if (proposing && paired)
    return (
      <CombinationProposalDialog
        proposal={proposal}
        state={state}
        repository={repository}
        busy={busy}
        canDismiss={canDismiss}
        onSend={onCommand}
        onClose={() => setProposing(false)}
      />
    );
  if (proposing)
    return (
      <PhotoProposalDialog
        proposal={proposal}
        state={state}
        repository={repository}
        busy={busy}
        canDismiss={canDismiss}
        onSend={onCommand}
        onClose={() => setProposing(false)}
      />
    );
  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value && canDismiss) onClose();
      }}
    >
      <DialogContent
        title={proposal.title}
        description={scopeText(proposal, state, copy)}
        onCloseAutoFocus={onCloseAutoFocus}
        className="p-4 sm:w-[min(94vw,48rem)] sm:rounded-[20px] sm:p-5"
      >
        <div className="grid gap-4">
          {proposal.base_decision_id && (
            <Badge tone="info" className="justify-self-start">
              {copy.replacement}
            </Badge>
          )}
          {proposal.instruction && (
            <p className="text-sm whitespace-pre-wrap">{proposal.instruction}</p>
          )}
          {!active && base && (
            <div className="grid gap-2 rounded-2xl border border-primary/20 bg-primary-soft/40 p-3 text-sm">
              <strong>{copy.effective}</strong>
              <RuleSummary rule={base.values.COLOR} />
              <RuleSummary rule={base.values.GARMENT} />
              <p>{copy.oldActive}</p>
            </div>
          )}
          {active && (
            <section className="grid gap-3">
              {paired ? (
                <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-primary/25 bg-primary-soft/40 p-3">
                  <OutfitThumbnail
                    name={
                      active.values.GARMENT && 'name' in active.values.GARMENT
                        ? outfitDisplayName(active.values.GARMENT.name)
                        : copy.modes.FREE
                    }
                    repository={repository}
                    tripId={state.trip_id}
                    mediaId={activePair?.garment.media_ids?.[0]}
                    referenceImage={activePair?.garment.reference_image}
                    version={state.plan_version}
                    free={active.values.GARMENT?.mode === 'FREE'}
                    className="h-20 w-16 shrink-0 rounded-xl"
                  />
                  <div className="grid min-w-0 gap-1">
                    <strong className="text-xs text-primary">
                      {language === 'en' ? 'Selected Dresscode' : 'Phương án đã chốt'}
                    </strong>
                    {active.values.GARMENT?.mode === 'FREE' ? (
                      <span>
                        {language === 'en' ? 'Any clothing style' : 'Kiểu trang phục tự do'}
                      </span>
                    ) : (
                      <RuleSummary rule={active.values.GARMENT} />
                    )}
                    {active.values.COLOR?.mode === 'FREE' ? (
                      <span className="inline-flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="size-5 shrink-0 rounded-full border border-input"
                          style={{
                            background:
                              'conic-gradient(#ef8f8f, #ead878, #8ac5ae, #85a6dc, #bd98db, #ef8f8f)',
                          }}
                        />
                        {language === 'en' ? 'Any colour' : 'Màu tự do'}
                      </span>
                    ) : (
                      <RuleSummary rule={active.values.COLOR} />
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <strong className="mb-1 flex items-center gap-2 text-sm">
                      <Palette className="size-4" aria-hidden="true" />
                      {copy.color}
                    </strong>
                    <RuleSummary rule={active.values.COLOR} />
                  </div>
                  <div>
                    <strong className="mb-1 flex items-center gap-2 text-sm">
                      <Shirt className="size-4" aria-hidden="true" />
                      {copy.garment}
                    </strong>
                    <RuleSummary rule={active.values.GARMENT} />
                  </div>
                </>
              )}
              {proposal.questions.flatMap((question) => {
                const winner =
                  paired && activePair
                    ? question.attribute === 'COLOR'
                      ? activePair.color
                      : activePair.garment
                    : question.options.find(
                        (option) =>
                          JSON.stringify(option.value) ===
                          JSON.stringify(active.values[question.attribute]),
                      );
                return winner
                  ? [
                      <div key={question.attribute} className="grid gap-2">
                        {winner.description && (
                          <p className="text-sm whitespace-pre-wrap">{winner.description}</p>
                        )}
                        {question.attribute === 'GARMENT' &&
                          !paired &&
                          winner.reference_image &&
                          !winner.media_ids?.length && (
                            <div className="grid max-w-64 gap-2">
                              <OutfitCard
                                name={'name' in winner.value ? winner.value.name : winner.label}
                                selected
                                onSelect={() => undefined}
                                repository={repository}
                                tripId={state.trip_id}
                                referenceImage={winner.reference_image}
                                version={state.plan_version}
                                disabled
                                className="disabled:cursor-default disabled:opacity-100"
                              />
                              <p className="text-xs text-muted-foreground">
                                {copy.outfitImageHint}
                              </p>
                            </div>
                          )}
                        <ReferenceGallery
                          repository={repository}
                          tripId={state.trip_id}
                          mediaIds={winner.media_ids ?? []}
                          version={state.plan_version}
                          owner={state.permissions.can_confirm}
                          disabled={busy}
                          onCommand={state.permissions.can_vote ? onCommand : undefined}
                        />
                      </div>,
                    ]
                  : [];
              })}
            </section>
          )}
          {round && showBallot && (
            <p className="text-xs text-muted-foreground">
              {language === 'en' ? 'Ends at ' : 'Kết thúc vào lúc '}
              <time dateTime={round.closes_at}>
                {new Intl.DateTimeFormat(language, {
                  dateStyle: 'short',
                  timeStyle: 'short',
                }).format(new Date(round.closes_at))}
              </time>
            </p>
          )}
          {open && round && canEnd(round, now) && (
            <p role="status" className="text-xs text-muted-foreground">
              {copy.stillOpen}
            </p>
          )}
          {showBallot && paired && (
            <>
              <CombinationBallot
                proposal={proposal}
                state={state}
                repository={repository}
                round={round}
                selectedId={selectedPair?.id}
                disabled={!pairedInteractive && !canSelectPairResult}
                selectableIds={pairedInteractive ? undefined : pairLeaders}
                showResults={Boolean(round)}
                onCommand={state.permissions.can_vote ? onCommand : undefined}
                onSelect={(pair) =>
                  setSelection(
                    selectedPair?.id === pair.id
                      ? { COLOR: '', GARMENT: '' }
                      : { COLOR: pair.color.id, GARMENT: pair.garment.id },
                  )
                }
              />
              {!isDraft && !open && !pairLeaders.length && (
                <p className="text-xs text-muted-foreground">{copy.noVotes}</p>
              )}
              {!open && pairLeaders.length > 1 && (
                <p className="text-xs text-muted-foreground">{copy.selectWinner}</p>
              )}
            </>
          )}
          {showBallot &&
            !paired &&
            proposal.questions.map((question) => {
              const tally = round?.tally[question.attribute];
              const result = resultFor(proposal, question.attribute, now);
              const winnerIds = leaders(result);
              const isCurrentQuestion = Boolean(round?.attributes.includes(question.attribute));
              const ready = proposal.ready_results[question.attribute];
              const interactive = isDraft
                ? state.permissions.can_confirm && !busy
                : canVote && isCurrentQuestion && !ready;
              const myAnswer = round?.my_answers[question.attribute];
              const selected =
                selection[question.attribute] ??
                (interactive ? myAnswer : selections[question.attribute]);
              const canSelectResult =
                Boolean(ready || (round && canEnd(round, now))) &&
                state.permissions.can_confirm &&
                !busy;
              const focusableOptions = question.options.filter(
                (option) => interactive || (canSelectResult && winnerIds.includes(option.id)),
              );
              const focusOptionId = focusableOptions.some((option) => option.id === selected)
                ? selected
                : focusableOptions[0]?.id;
              return (
                <fieldset
                  key={question.attribute}
                  role={question.attribute === 'GARMENT' ? 'radiogroup' : undefined}
                  aria-label={question.attribute === 'GARMENT' ? copy.garment : undefined}
                  className="grid gap-2"
                >
                  <legend className="mb-2 text-sm font-bold">
                    {question.attribute === 'COLOR' ? copy.color : copy.garment}
                    {ready && (
                      <Badge tone="success" className="ml-2">
                        {copy.ready}
                      </Badge>
                    )}
                  </legend>
                  {question.attribute === 'GARMENT' && (
                    <p className="text-xs text-muted-foreground">{copy.outfitImageHint}</p>
                  )}
                  <div
                    className={
                      question.attribute === 'GARMENT'
                        ? 'grid grid-cols-2 items-start gap-3 sm:grid-cols-3'
                        : 'grid gap-2'
                    }
                    onKeyDown={question.attribute === 'GARMENT' ? navigateOutfits : undefined}
                  >
                    {question.options.map((option) => {
                      const canChooseWinner = canSelectResult && winnerIds.includes(option.id);
                      const count = (ready ?? tally)?.counts[option.id] ?? 0;
                      if (question.attribute === 'GARMENT') {
                        const name =
                          'name' in option.value
                            ? outfitDisplayName(option.value.name)
                            : copy.modes[option.value.mode];
                        const variants =
                          'name' in option.value ? (option.value.accepted_variants ?? []) : [];
                        const detailId = `outfit-${proposal.id}-${option.id}`;
                        return (
                          <div key={option.id} className="grid min-w-0 gap-2">
                            <OutfitCard
                              name={name}
                              selected={selected === option.id}
                              onSelect={() =>
                                setSelection({
                                  ...selection,
                                  [question.attribute]: selected === option.id ? '' : option.id,
                                })
                              }
                              repository={repository}
                              tripId={state.trip_id}
                              mediaId={option.media_ids?.[0]}
                              referenceImage={option.reference_image}
                              version={state.plan_version}
                              free={option.value.mode === 'FREE'}
                              role="radio"
                              aria-checked={selected === option.id}
                              aria-label={[
                                name,
                                ...('name' in option.value ? [copy.modes[option.value.mode]] : []),
                                ...variants,
                              ].join(' ')}
                              aria-describedby={detailId}
                              disabled={!interactive && !canChooseWinner}
                              tabIndex={focusOptionId === option.id ? 0 : -1}
                              className="w-full"
                            />
                            <div
                              id={detailId}
                              className="grid gap-1 px-1 text-xs text-muted-foreground"
                            >
                              {'name' in option.value && (
                                <span>{copy.modes[option.value.mode]}</span>
                              )}
                              {option.description && (
                                <p className="whitespace-pre-wrap">{option.description}</p>
                              )}
                              {variants.length > 0 && <p>{variants.join(' · ')}</p>}
                              <div className="flex flex-wrap items-center justify-between gap-1">
                                {myAnswer === option.id && (
                                  <span className="inline-flex items-center gap-1 text-primary">
                                    <Check className="size-3" aria-hidden="true" />
                                    {copy.voted}
                                  </span>
                                )}
                                {round && (
                                  <span>
                                    {count} {copy.votes}
                                  </span>
                                )}
                              </div>
                            </div>
                            {Boolean(option.media_ids?.length) && (
                              <details
                                className="min-w-0 text-xs text-muted-foreground"
                                onToggle={(event) => {
                                  const expanded = event.currentTarget.open;
                                  setExpandedReferences((previous) => ({
                                    ...previous,
                                    [option.id]: expanded,
                                  }));
                                }}
                              >
                                <summary className="cursor-pointer px-1">
                                  {copy.images} · {option.media_ids?.length}
                                </summary>
                                {expandedReferences[option.id] && (
                                  <div className="mt-2">
                                    <ReferenceGallery
                                      repository={repository}
                                      tripId={state.trip_id}
                                      mediaIds={option.media_ids ?? []}
                                      version={state.plan_version}
                                      owner={state.permissions.can_confirm}
                                      disabled={busy}
                                      onCommand={state.permissions.can_vote ? onCommand : undefined}
                                    />
                                  </div>
                                )}
                              </details>
                            )}
                          </div>
                        );
                      }
                      return (
                        <div key={option.id} className="grid gap-2">
                          <label
                            className={cn(
                              'flex min-h-12 items-start gap-3 rounded-xl border border-border bg-surface px-3 py-2.5 text-sm transition-colors',
                              selected === option.id
                                ? 'border-primary/40 bg-primary-soft/40'
                                : 'hover:bg-surface-muted',
                            )}
                          >
                            <input
                              type="radio"
                              name={`ballot-${proposal.id}-${question.attribute}`}
                              value={option.id}
                              checked={selected === option.id}
                              disabled={!interactive && !canChooseWinner}
                              onChange={() =>
                                setSelection({ ...selection, [question.attribute]: option.id })
                              }
                              className="mt-1"
                            />
                            <span className="grid min-w-0 flex-1 gap-1">
                              <RuleSummary rule={option.value} />
                              {option.description && (
                                <span className="text-sm whitespace-pre-wrap text-muted-foreground">
                                  {option.description}
                                </span>
                              )}
                              {(option.value.mode === 'REQUIRED' ||
                                option.value.mode === 'RECOMMENDED') &&
                                (option.value.accepted_variants?.length ?? 0) > 0 && (
                                  <span className="text-xs text-muted-foreground">
                                    {option.value.accepted_variants?.join(' · ')}
                                  </span>
                                )}
                              {myAnswer === option.id && (
                                <span className="inline-flex items-center gap-1 text-xs text-primary">
                                  <Check className="size-3" aria-hidden="true" />
                                  {copy.voted}
                                </span>
                              )}
                            </span>
                            {round && (
                              <span className="shrink-0 text-xs text-muted-foreground">
                                {count} {copy.votes}
                              </span>
                            )}
                          </label>
                          <ReferenceGallery
                            repository={repository}
                            tripId={state.trip_id}
                            mediaIds={option.media_ids ?? []}
                            version={state.plan_version}
                            owner={state.permissions.can_confirm}
                            disabled={busy}
                            onCommand={state.permissions.can_vote ? onCommand : undefined}
                          />
                        </div>
                      );
                    })}
                  </div>
                  {!isDraft && !open && !winnerIds.length && (
                    <p className="text-xs text-muted-foreground">{copy.noVotes}</p>
                  )}
                  {!open && winnerIds.length > 1 && (
                    <p className="text-xs text-muted-foreground">{copy.selectWinner}</p>
                  )}
                </fieldset>
              );
            })}
          {!paired && proposal.required_attributes.length === 2 && !finalStatus && (
            <p className="rounded-xl bg-info-soft p-3 text-sm">{copy.bothWait}</p>
          )}
          {canPropose && (
            <Button variant="outline" disabled={busy} onClick={() => setProposing(true)}>
              <Plus aria-hidden="true" />
              {paired
                ? language === 'en'
                  ? 'Add a complete option'
                  : 'Thêm phương án hoàn chỉnh'
                : copy.proposeOutfit}
            </Button>
          )}
          {contentLocked && !finalStatus && (
            <p className="text-xs text-muted-foreground">{copy.locked}</p>
          )}
          {open && canVote && !completeBallot && (
            <p className="text-xs text-muted-foreground">
              {paired
                ? language === 'en'
                  ? 'Choose one complete option before voting.'
                  : 'Chọn một phương án hoàn chỉnh trước khi gửi phiếu.'
                : copy.voteAll}
            </p>
          )}
          {open && (
            <Button
              size="sm"
              className="min-h-10 rounded-xl"
              loading={busy}
              disabled={!canVote || !completeBallot}
              onClick={() => {
                if (round && completeBallot) run({ kind: 'vote', poll_id: round.id, answers });
              }}
            >
              {round?.my_answers && Object.keys(round.my_answers).length
                ? copy.changeVote
                : copy.vote}
            </Button>
          )}
          {open && !state.permissions.can_vote && (
            <p className="text-sm text-muted-foreground">{copy.notEligible}</p>
          )}
          {state.permissions.can_edit && !finalStatus && (isDraft || canReround) && (
            <div className="flex flex-wrap items-end gap-2">
              <label className="grid flex-1 gap-1 text-xs font-semibold text-muted-foreground">
                {copy.duration}
                <select
                  className={selectClass}
                  value={duration}
                  disabled={busy}
                  onChange={(event) => setDuration(Number(event.target.value))}
                >
                  <option value={1}>{copy.hour}</option>
                  <option value={24}>{copy.dayDuration}</option>
                  <option value={72}>{copy.threeDays}</option>
                </select>
              </label>
              <Button
                size="sm"
                className="min-h-10 rounded-xl"
                variant="outline"
                disabled={busy || (isDraft && proposal.questions.some((q) => q.options.length < 2))}
                onClick={() =>
                  run({
                    kind: 'open',
                    proposal_id: proposal.id,
                    attributes: isDraft
                      ? proposal.required_attributes
                      : missing.length
                        ? missing
                        : proposal.required_attributes,
                    closes_at: new Date(Date.now() + duration * 3_600_000).toISOString(),
                  })
                }
              >
                {isDraft ? copy.createPoll : missing.length ? copy.reopen : copy.revote}
              </Button>
            </div>
          )}
          {state.permissions.can_confirm && showBallot && (
            <Button
              size="sm"
              className="min-h-10 rounded-xl"
              loading={busy}
              disabled={!canConfirm}
              onClick={() =>
                run({
                  kind: 'decide',
                  proposal_id: proposal.id,
                  direct: isDraft,
                  selections: isDraft ? selection : selections,
                  expected_scope_version: scopeVersion(state, proposal.scope_key),
                })
              }
            >
              {isDraft ? copy.saveNow : copy.confirm}
            </Button>
          )}
          {!state.permissions.can_confirm && !finalStatus && (
            <p className="text-sm text-muted-foreground">{copy.ownerWait}</p>
          )}
          <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
            {state.permissions.can_edit && isDraft && (
              <Button
                size="sm"
                className="rounded-xl"
                variant="outline"
                disabled={busy}
                onClick={onEdit}
              >
                {copy.edit}
              </Button>
            )}
            {active && state.permissions.can_edit && (
              <Button
                size="sm"
                className="rounded-xl"
                variant="outline"
                disabled={busy}
                onClick={onEdit}
              >
                {copy.change}
              </Button>
            )}
            {state.permissions.can_edit && !finalStatus && (
              <Button
                size="sm"
                className="rounded-xl"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  if (window.confirm(copy.cancelQuestion))
                    run({ kind: 'cancel', proposal_id: proposal.id });
                }}
              >
                {copy.cancelProposal}
              </Button>
            )}
            <Button
              size="sm"
              className="rounded-xl"
              variant="ghost"
              disabled={!canDismiss}
              onClick={onClose}
            >
              {copy.close}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function DresscodeWorkspace({
  repository,
  trip,
  fallback,
  initialDiscovery,
}: {
  repository: DresscodeRepository;
  trip: Trip;
  fallback: ReactNode;
  initialDiscovery?: OutfitDiscoveryIntent;
}) {
  const { copy } = useDresscodeCopy();
  const query = useDresscode(repository, trip.id, trip.current_membership.user_id);
  const commands = useDresscodeCommands(repository, trip.id);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedSavedId, setSelectedSavedId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const workspaceElement = useRef<HTMLDivElement>(null);
  const dialogOrigin = useRef<HTMLButtonElement | null>(null);
  const [editor, setEditor] = useState<{
    initial?: Proposal;
    base?: Decision;
    finish?: 'direct' | 'poll';
    scope?: Scope;
    outfit?: OutfitSuggestion;
    activityShortcut?: boolean;
  } | null>(() =>
    initialDiscovery
      ? {
          finish: 'poll',
          scope: {
            scope_type: 'ACTIVITY',
            target_id: initialDiscovery.activity_id,
            selection_mode: 'ALL',
            activity_ids: [],
          },
          outfit: initialDiscovery.outfit,
        }
      : null,
  );
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const state = query.data;
  const choosingCreationMode = Boolean(
    editor &&
    !editor.initial &&
    !editor.base &&
    !editor.finish &&
    !editor.scope &&
    !editor.outfit &&
    !editor.activityShortcut,
  );
  const locked = commands.isPending || commands.unknown || query.isError;
  if (!state && query.isPending)
    return (
      <div className="grid gap-3 p-6" role="status" aria-label={copy.title}>
        <Skeleton className="h-12" />
        <Skeleton className="h-40" />
      </div>
    );
  if (!state)
    return (
      <>
        <p role="status" className="mx-4 mt-4 rounded-xl bg-warning-soft p-3 text-sm text-warning">
          {copy.unavailable}{' '}
          <Button size="sm" variant="ghost" onClick={() => void query.refetch()}>
            {copy.refresh}
          </Button>
        </p>
        {fallback}
      </>
    );
  const selected = state.proposals.find((p) => p.id === selectedId);
  const deleting = state.proposals.find((proposal) => proposal.id === deleteId);
  const saved = normalizeLegacyDresscodes(state.legacy);
  const selectedSaved = saved.find((dress) => dress.id === selectedSavedId);
  function restoreDialogFocus(event: Event) {
    event.preventDefault();
    if (document.querySelector('[role="dialog"][data-state="open"]')) return;
    if (dialogOrigin.current?.isConnected) {
      dialogOrigin.current.focus();
      return;
    }
    // A deleted card no longer has an action button; return to the current view.
    const currentView = workspaceElement.current?.querySelector<HTMLButtonElement>(
      'button[aria-pressed="true"]',
    );
    (currentView ?? workspaceElement.current)?.focus();
  }
  async function run(command: Command) {
    if (!state || locked) return;
    await commands.execute(command, state.plan_version);
  }
  async function save(input: DraftInput, finish: Finish, duration: number) {
    if (!state || locked) return;
    const initial = editor?.initial;
    const updating = initial?.status === 'DRAFT';
    const result = await commands.execute(
      {
        kind: 'save',
        ...(updating ? { proposalId: initial.id, expected_version: initial.version } : {}),
        input,
      },
      state.plan_version,
    );
    const proposalId = result.proposal_id ?? result.id;
    setEditor(null);
    if (!proposalId) {
      await commands.refresh();
      return;
    }
    setSelectedId(proposalId);
    if (finish === 'poll')
      await commands.execute(
        {
          kind: 'open',
          proposal_id: proposalId,
          attributes: input.required_attributes,
          closes_at: new Date(Date.now() + duration * 3_600_000).toISOString(),
        },
        result.plan_version,
      );
    if (finish === 'direct') {
      // The server assigns option ids; re-read the saved draft before the second command.
      const saved = await repository.get(trip.id);
      const proposal = saved.proposals.find((p) => p.id === proposalId);
      if (!proposal) return;
      await commands.execute(
        {
          kind: 'decide',
          proposal_id: proposalId,
          direct: true,
          selections: Object.fromEntries(
            proposal.questions.map((q) => [q.attribute, q.options[0]?.id]),
          ),
          expected_scope_version: scopeVersion(saved, proposal.scope_key),
        },
        saved.plan_version,
      );
    }
  }
  const error = commands.error;
  const errorCopy = commands.unknown
    ? copy.unknown
    : (dresscodeDomainError(error, copy) ??
      (isApiError(error) && error.status === 409
        ? copy.conflict
        : isApiError(error) && error.status === 403
          ? copy.forbidden
          : copy.error));
  return (
    <div ref={workspaceElement} tabIndex={-1} className="flex h-full min-h-0 flex-col bg-surface">
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-surface px-4 py-2.5 sm:px-5">
        <h2 className="flex min-h-10 flex-1 items-center gap-2 text-sm font-semibold text-ink">
          <Shirt className="size-4 text-primary" aria-hidden="true" />
          {copy.title}
        </h2>
        {state.permissions.can_edit && (
          <Button
            size="sm"
            className="min-h-10 rounded-xl px-4"
            disabled={locked}
            onClick={(event) => {
              dialogOrigin.current = event.currentTarget;
              setSelectedId(null);
              setEditor({});
            }}
          >
            <Plus aria-hidden="true" />
            {copy.add}
          </Button>
        )}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid gap-4 p-4 sm:p-5">
          {!state.permissions.can_confirm && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Lock className="size-4" aria-hidden="true" />
              {copy.readOnly}
            </p>
          )}
          {(error || query.isError) && (
            <div
              role="alert"
              className="flex flex-wrap items-center gap-2 rounded-xl bg-warning-soft p-3 text-sm text-warning"
            >
              <span className="flex-1">{query.isError ? copy.conflict : errorCopy}</span>
              <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
                {copy.refresh}
              </Button>
              {commands.unknown && (
                <Button
                  size="sm"
                  disabled={commands.isPending}
                  onClick={() => void commands.retry().catch(() => undefined)}
                >
                  {copy.retryCommand}
                </Button>
              )}
            </div>
          )}
          <DresscodeBoard
            key={trip.id}
            state={state}
            repository={repository}
            trip={trip}
            busy={locked}
            onOpen={(item, origin) => {
              dialogOrigin.current = origin ?? null;
              if (item.proposal) setSelectedId(item.proposal.id);
              else if (item.legacy) setSelectedSavedId(item.legacy.id);
            }}
            onCreateActivity={(activity, origin) => {
              if (!state.permissions.can_edit || locked) return;
              dialogOrigin.current = origin ?? null;
              setSelectedId(null);
              setEditor({
                finish: state.permissions.can_confirm ? 'direct' : 'poll',
                scope: {
                  scope_type: 'ACTIVITY',
                  target_id: activity.id,
                  selection_mode: 'ALL',
                  activity_ids: [],
                },
                activityShortcut: true,
              });
            }}
            onDelete={(item, origin) => {
              if (!state.permissions.can_edit || locked || !item.proposal) return;
              dialogOrigin.current = origin ?? null;
              setDeleteId(item.proposal.id);
            }}
          />
          {deleting && (
            <Dialog
              open
              onOpenChange={(open) => {
                if (!open && !commands.isPending) setDeleteId(null);
              }}
            >
              <DialogContent
                title={copy.deleteDresscode}
                description={deleting.title}
                onCloseAutoFocus={restoreDialogFocus}
              >
                <p className="text-sm text-muted-foreground">{copy.deleteQuestion}</p>
                {(error || query.isError) && (
                  <p role="alert" className="mt-3 text-sm text-warning">
                    {query.isError ? copy.conflict : errorCopy}
                  </p>
                )}
                <div className="mt-5 flex justify-end gap-2">
                  <Button
                    variant="ghost"
                    disabled={commands.isPending}
                    onClick={() => setDeleteId(null)}
                  >
                    {copy.close}
                  </Button>
                  <Button
                    variant="danger"
                    loading={commands.isPending}
                    disabled={locked || !state.permissions.can_edit}
                    onClick={() => {
                      void run({ kind: 'delete', proposal_id: deleting.id })
                        .then(() => {
                          setDeleteId(null);
                          if (selectedId === deleting.id) setSelectedId(null);
                        })
                        .catch(() => undefined);
                    }}
                  >
                    {copy.delete}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          )}
          {selectedSaved && (
            <Dialog
              open
              onOpenChange={(open) => {
                if (!open) setSelectedSavedId(null);
              }}
            >
              <DialogContent
                title={selectedSaved.title}
                description={savedScopeText(selectedSaved, state, copy)}
                onCloseAutoFocus={restoreDialogFocus}
                className="p-4 sm:w-[min(94vw,48rem)] sm:rounded-[20px] sm:p-5"
              >
                <div className="grid gap-4 text-sm">
                  <Badge tone="success" className="justify-self-start">
                    {copy.active}
                  </Badge>
                  {selectedSaved.description && (
                    <p className="whitespace-pre-wrap">{selectedSaved.description}</p>
                  )}
                  {selectedSaved.public_description &&
                    selectedSaved.public_description !== selectedSaved.description && (
                      <p className="whitespace-pre-wrap">{selectedSaved.public_description}</p>
                    )}
                  {selectedSaved.reference_image_available && (
                    <DressImage
                      tripId={trip.id}
                      dressCode={{
                        id: selectedSaved.id,
                        label: selectedSaved.title,
                        plan_version: state.plan_version,
                        reference_image_available: true,
                      }}
                    />
                  )}
                  <p className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Lock className="size-4 shrink-0" aria-hidden="true" />
                    {copy.savedReadOnly}
                  </p>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="justify-self-end rounded-xl"
                    onClick={() => setSelectedSavedId(null)}
                  >
                    {copy.close}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          )}
          {selected && !editor && (
            <ProposalDetail
              key={`${selected.id}:${selected.status}:${latestRound(selected)?.id ?? 'draft'}`}
              proposal={selected}
              state={state}
              repository={repository}
              now={now}
              busy={locked}
              canDismiss={!commands.isPending}
              onCommand={run}
              onClose={() => setSelectedId(null)}
              onCloseAutoFocus={restoreDialogFocus}
              onEdit={() => {
                setSelectedId(null);
                setEditor({
                  initial: selected,
                  ...(selected.status === 'CONFIRMED'
                    ? { base: effectiveDecision(state, selected) }
                    : {}),
                });
              }}
            />
          )}
          {editor && choosingCreationMode && state.permissions.can_edit && (
            <DresscodeCreateChoice
              canConfirm={state.permissions.can_confirm}
              disabled={locked}
              canDismiss={!commands.isPending}
              onChoose={(finish) => {
                if (locked || (finish === 'direct' && !state.permissions.can_confirm)) return;
                setEditor({ finish });
              }}
              onClose={() => setEditor(null)}
              onCloseAutoFocus={restoreDialogFocus}
            />
          )}
          {editor && !choosingCreationMode && state.permissions.can_edit && (
            <DresscodeEditor
              key={editor.initial?.id ?? 'new'}
              state={state}
              repository={repository}
              initial={editor.initial}
              initialFinish={editor.finish}
              initialScope={editor.scope}
              initialOutfit={editor.outfit}
              activityShortcut={editor.activityShortcut}
              base={editor.base}
              busy={locked}
              canDismiss={!commands.isPending}
              dates={tripDates(trip)}
              onSave={save}
              onClose={() => setEditor(null)}
              onCloseAutoFocus={restoreDialogFocus}
            />
          )}
        </div>
      </div>
    </div>
  );
}
