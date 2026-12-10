import { useState } from 'react';
import { Shirt } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useDresscodeCopy } from './dresscode-copy';
import { RuleSummary } from './dresscode-workspace';
import { originText, outfitDisplayName, scopeText } from './dresscode-model';
import { ReferenceGallery } from './reference-media';
import { OutfitCard } from './outfit-card';
import { OutfitDiscovery } from './outfit-discovery';
import type {
  Activity,
  DresscodeRepository,
  EffectiveAttribute,
  Proposal,
  Workflow,
} from './dresscode-types';

function coversActivity(proposal: Proposal, activity: Activity) {
  if (proposal.selection_mode === 'SELECTED' && !proposal.activity_ids.includes(activity.id))
    return false;
  if (proposal.scope_type === 'TRIP') return true;
  if (proposal.scope_type === 'ACTIVITY') return proposal.target_id === activity.id;
  return (
    proposal.plan_date === activity.plan_date &&
    (proposal.scope_type !== 'SESSION' || proposal.session === activity.session)
  );
}

function sourceDecision(attribute: EffectiveAttribute | undefined) {
  if (typeof attribute?.source === 'string') return attribute.source;
  if (
    attribute?.source &&
    typeof attribute.source === 'object' &&
    'decision_id' in attribute.source
  )
    return String(attribute.source.decision_id);
  return undefined;
}

export function EffectiveDresscodeChip({
  state,
  activityId,
  onOpen,
}: {
  state: Workflow;
  activityId: string;
  onOpen: () => void;
}) {
  const { copy, language } = useDresscodeCopy();
  const effective = state.effective_by_activity[activityId];
  const activity = state.activities.find((item) => item.id === activityId);
  const pending = activity
    ? state.proposals.filter(
        (proposal) =>
          ['DRAFT', 'VOTING', 'CLOSED'].includes(proposal.status) &&
          coversActivity(proposal, activity),
      ).length
    : 0;
  const discoveryOnly = !effective?.color?.rule && !effective?.garment?.rule && !pending;
  if (discoveryOnly && !activity) return null;
  const discoveryLabel = language === 'en' ? 'Discover outfit concepts' : 'Khám phá trang phục';
  const color = effective?.color?.rule;
  const garment = effective?.garment?.rule;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="mt-1 inline-flex min-h-8 max-w-full flex-wrap items-center gap-1.5 rounded-lg bg-primary-soft px-2 py-1 text-left text-xs text-primary-soft-foreground"
      aria-label={`${discoveryOnly ? discoveryLabel : copy.details}${activity ? `: ${activity.title}` : ''}`}
    >
      <Shirt aria-hidden="true" className="size-3.5 shrink-0" />
      {color?.mode === 'FIXED' && (
        <span
          className="size-3 shrink-0 rounded-full border border-input"
          style={{ backgroundColor: color.primary_color.hex }}
          aria-hidden="true"
        />
      )}
      <span className="truncate">
        {garment && 'name' in garment
          ? outfitDisplayName(garment.name)
          : color?.mode === 'FIXED'
            ? color.primary_color.name_vi
            : garment
              ? copy.modes[garment.mode]
              : color
                ? copy.modes[color.mode]
                : discoveryOnly
                  ? discoveryLabel
                  : copy.noOfficial}
      </span>
      {pending > 0 && (
        <span className="text-muted-foreground">
          · {pending} {copy.pendingProposals.toLowerCase()}
        </span>
      )}
    </button>
  );
}

/** A single activity view of the same authoritative, independently inherited rules. */
export function ActivityDresscodePanel({
  state,
  activityId,
  repository,
  onClose,
}: {
  state: Workflow;
  activityId: string;
  repository: DresscodeRepository;
  onClose: () => void;
}) {
  const { copy } = useDresscodeCopy();
  const [selectedProposal, setSelectedProposal] = useState<string | null>(null);
  const activity = state.activities.find((item) => item.id === activityId);
  const effective = state.effective_by_activity[activityId];
  const pending = activity
    ? state.proposals.filter(
        (proposal) =>
          ['DRAFT', 'VOTING', 'CLOSED'].includes(proposal.status) &&
          coversActivity(proposal, activity),
      )
    : [];
  const sourceProposals = [effective?.color, effective?.garment]
    .flatMap((attribute) => {
      const decision = state.decisions.find((item) => item.id === sourceDecision(attribute));
      const proposal = state.proposals.find((item) => item.id === decision?.proposal_id);
      return proposal ? [proposal] : [];
    })
    .filter((proposal, index, list) => list.findIndex((item) => item.id === proposal.id) === index);
  const selected = state.proposals.find((proposal) => proposal.id === selectedProposal);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        title={copy.details}
        description={activity?.title}
        className="sm:w-[min(94vw,40rem)]"
      >
        <div className="grid gap-4">
          <OutfitDiscovery state={state} activityId={activityId} repository={repository} />
          <section className="grid gap-3">
            <strong className="text-sm">{copy.effective}</strong>
            {(['color', 'garment'] as const).map((attribute) => {
              const current = effective?.[attribute];
              const decision = state.decisions.find((item) => item.id === sourceDecision(current));
              const proposal = state.proposals.find((item) => item.id === decision?.proposal_id);
              return (
                <div key={attribute} className="grid gap-1 rounded-xl bg-surface-muted p-3 text-sm">
                  <strong>{attribute === 'color' ? copy.color : copy.garment}</strong>
                  <RuleSummary rule={current?.rule} />
                  {proposal && (
                    <p className="text-xs text-muted-foreground">
                      {copy.sourceScope}: {scopeText(proposal, state, copy)} ·{' '}
                      {originText(
                        decision?.origins[attribute === 'color' ? 'COLOR' : 'GARMENT'],
                        copy,
                      )}
                    </p>
                  )}
                </div>
              );
            })}
          </section>
          {sourceProposals.map((proposal) => (
            <Button
              key={proposal.id}
              variant="outline"
              onClick={() => setSelectedProposal(proposal.id)}
            >
              {copy.details}: {proposal.title}
            </Button>
          ))}
          {pending.length > 0 && (
            <section className="grid gap-2">
              <strong className="text-sm">
                {copy.pendingProposals} ({pending.length})
              </strong>
              <p className="text-xs text-muted-foreground">{copy.oldActive}</p>
              {pending.map((proposal) => (
                <Button
                  key={proposal.id}
                  variant="outline"
                  onClick={() => setSelectedProposal(proposal.id)}
                >
                  {proposal.title}
                </Button>
              ))}
            </section>
          )}
          {selected && (
            <section className="grid gap-3 rounded-xl border border-border p-3">
              <strong>{selected.title}</strong>
              <p className="text-xs text-muted-foreground">{scopeText(selected, state, copy)}</p>
              {selected.instruction && (
                <p className="text-sm whitespace-pre-wrap">{selected.instruction}</p>
              )}
              {selected.questions.map((question) => (
                <div key={question.attribute} className="grid gap-2">
                  <strong className="text-sm">
                    {question.attribute === 'COLOR' ? copy.color : copy.garment}
                  </strong>
                  {question.options.map((option) => (
                    <div key={option.id} className="grid gap-2">
                      <RuleSummary rule={option.value} />
                      {option.description && (
                        <p className="text-sm whitespace-pre-wrap">{option.description}</p>
                      )}
                      {question.attribute === 'GARMENT' &&
                        option.reference_image &&
                        !option.media_ids?.length && (
                          <div className="grid max-w-64 gap-2">
                            <OutfitCard
                              name={'name' in option.value ? option.value.name : option.label}
                              selected={false}
                              onSelect={() => undefined}
                              repository={repository}
                              tripId={state.trip_id}
                              referenceImage={option.reference_image}
                              version={state.plan_version}
                              disabled
                              className="disabled:cursor-default disabled:opacity-100"
                            />
                            <p className="text-xs text-muted-foreground">{copy.outfitImageHint}</p>
                          </div>
                        )}
                      <ReferenceGallery
                        repository={repository}
                        tripId={state.trip_id}
                        mediaIds={option.media_ids ?? []}
                        version={state.plan_version}
                      />
                    </div>
                  ))}
                </div>
              ))}
            </section>
          )}
          <a
            className="min-h-11 rounded-full bg-primary px-4 py-3 text-center text-sm font-semibold text-primary-foreground"
            href={`/app/trips/${encodeURIComponent(state.trip_id)}/dress-code`}
          >
            {copy.title}
          </a>
          <Button variant="ghost" onClick={onClose}>
            {copy.close}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
