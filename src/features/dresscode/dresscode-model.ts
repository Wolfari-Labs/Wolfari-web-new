import type {
  Attribute,
  CombinedOption,
  Decision,
  Proposal,
  Question,
  Round,
  Rule,
  Tally,
  Workflow,
} from './dresscode-types';
import type { DresscodeCopy } from './dresscode-copy';
import { vietnameseOutfitName } from './outfit-display-names';

export function hasCombinedOptions(questions: Question[]): boolean {
  return questions.some((question) =>
    question.options.some((option) => option.combination_id != null),
  );
}

/** Each complete choice owns its two option IDs, even when another choice shares a rule. */
export function combinedOptions(questions: Question[]): CombinedOption[] {
  if (
    questions.length !== 2 ||
    questions.filter((question) => question.attribute === 'COLOR').length !== 1 ||
    questions.filter((question) => question.attribute === 'GARMENT').length !== 1
  )
    return [];
  const colors = questions.find((question) => question.attribute === 'COLOR')?.options ?? [];
  const garments = questions.find((question) => question.attribute === 'GARMENT')?.options ?? [];
  if (!colors.length || colors.length !== garments.length) return [];
  if (new Set([...colors, ...garments].map((option) => option.id)).size !== colors.length * 2)
    return [];
  const result: CombinedOption[] = [];
  const seen = new Set<string>();
  for (const color of colors) {
    const id = color.combination_id;
    if (!id || seen.has(id)) return [];
    const matches = garments.filter((garment) => garment.combination_id === id);
    const garment = matches[0];
    if (matches.length !== 1 || !garment) return [];
    seen.add(id);
    result.push({ id, color, garment });
  }
  return garments.every((garment) => garment.combination_id && seen.has(garment.combination_id))
    ? result
    : [];
}

export function matchedCombination(
  questions: Question[],
  selections: Partial<Record<Attribute, string>>,
): CombinedOption | undefined {
  return combinedOptions(questions).find(
    (combination) =>
      combination.color.id === selections.COLOR && combination.garment.id === selections.GARMENT,
  );
}

export function scopeText(proposal: Proposal, state: Workflow, copy: DresscodeCopy) {
  if (proposal.scope_type === 'ACTIVITY')
    return (
      state.activities.find((activity) => activity.id === proposal.target_id)?.title ??
      copy.activity
    );
  return [
    copy.scopes[proposal.scope_type],
    proposal.plan_date,
    proposal.session ? copy.sessions[proposal.session] : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function originText(origin: Decision['origins'][Attribute], copy: DresscodeCopy) {
  return origin === 'POLL' ? copy.byPoll : origin === 'DIRECT' ? copy.direct : copy.legacySource;
}

export function latestRound(proposal: Proposal): Round | undefined {
  return [...proposal.rounds].reverse().find((round) => round.status !== 'CANCELLED');
}

export function canEnd(round: Round, now = Date.now()): boolean {
  return (
    round.status === 'CLOSED' ||
    (round.status === 'OPEN' &&
      (Date.parse(round.closes_at) <= now ||
        (round.eligible_voter_count > 0 &&
          round.completed_member_count === round.eligible_voter_count)))
  );
}

export function isReplacement(proposal: Proposal): boolean {
  return Boolean(proposal.base_decision_id || proposal.replacement_vote);
}

/** Replacement votes always wait for the published deadline, including 100% turnout. */
export function canEndProposal(proposal: Proposal, round: Round, now = Date.now()): boolean {
  if (!isReplacement(proposal)) return canEnd(round, now);
  const deadline = Date.parse(proposal.replacement_vote?.deadline_at ?? round.closes_at);
  return round.status !== 'CANCELLED' && Number.isFinite(deadline) && now >= deadline;
}

/** Zero votes are never a tied winning result. */
export function leaders(tally: Tally | undefined): string[] {
  if (!tally || tally.total_votes <= 0) return [];
  const maximum = Math.max(0, ...Object.values(tally.counts));
  return maximum > 0 ? Object.keys(tally.counts).filter((id) => tally.counts[id] === maximum) : [];
}

export function resultFor(proposal: Proposal, attribute: Attribute, now = Date.now()) {
  const round = latestRound(proposal);
  if (isReplacement(proposal) && (!round || !canEndProposal(proposal, round, now)))
    return undefined;
  const ready = proposal.ready_results[attribute];
  if (ready && leaders(ready).length) return ready;
  return round && canEndProposal(proposal, round, now) ? round.tally[attribute] : undefined;
}

/** The server counts members who selected the same whole option, including abstainers in N. */
export function winningOptions(
  proposal: Proposal,
  attribute: Attribute,
  now = Date.now(),
): string[] {
  if (!isReplacement(proposal)) return leaders(resultFor(proposal, attribute, now));
  const vote = proposal.replacement_vote;
  const round = latestRound(proposal);
  if (
    !vote ||
    !round ||
    !canEndProposal(proposal, round, now) ||
    !vote.deadline_reached ||
    !vote.has_majority ||
    vote.eligible_voter_count < 1 ||
    vote.required_votes !== Math.floor(vote.eligible_voter_count / 2) + 1 ||
    vote.support_count < vote.required_votes
  )
    return [];
  return vote.majority_option_ids[attribute] ?? [];
}

export function missingAttributes(proposal: Proposal, now = Date.now()) {
  return proposal.required_attributes.filter(
    (attribute) => winningOptions(proposal, attribute, now).length === 0,
  );
}

/** Every changed attribute of a common proposal must be ready in the same final command. */
export function validSelection(
  proposal: Proposal,
  selections: Partial<Record<Attribute, string>>,
  now = Date.now(),
) {
  return (
    (!hasCombinedOptions(proposal.questions) ||
      Boolean(matchedCombination(proposal.questions, selections))) &&
    proposal.required_attributes.every((attribute) =>
      winningOptions(proposal, attribute, now).includes(selections[attribute] ?? ''),
    )
  );
}

export function effectiveDecision(state: Workflow, proposal: Proposal): Decision | undefined {
  return [...state.decisions]
    .reverse()
    .find((decision) => decision.active && decision.scope_key === proposal.scope_key);
}

export function scopeVersion(state: Workflow, key: string) {
  return Math.max(
    0,
    ...state.decisions.filter((d) => d.scope_key === key).map((d) => d.scope_version),
  );
}

/** Localize built-in labels without changing stored catalogue names or references. */
export function outfitDisplayName(name: string): string {
  return vietnameseOutfitName(name);
}

export function ruleName(rule: Rule | undefined | null): string {
  if (!rule) return '';
  if (rule.mode === 'FIXED') return rule.primary_color.name_vi || rule.primary_color.hex;
  if (rule.mode === 'REQUIRED' || rule.mode === 'RECOMMENDED') return outfitDisplayName(rule.name);
  return rule.mode;
}

export function normalizeHex(value: string) {
  const text = value.trim().replace(/^#/, '');
  if (/^[a-f\d]{3}$/i.test(text))
    return `#${[...text]
      .map((character) => character.repeat(2))
      .join('')
      .toUpperCase()}`;
  return /^[a-f\d]{6}$/i.test(text) ? `#${text.toUpperCase()}` : null;
}
