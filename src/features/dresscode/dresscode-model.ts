import type {
  Attribute,
  Decision,
  Proposal,
  Round,
  Rule,
  Tally,
  Workflow,
} from './dresscode-types';
import type { DresscodeCopy } from './dresscode-copy';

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

/** Zero votes are never a tied winning result. */
export function leaders(tally: Tally | undefined): string[] {
  if (!tally || tally.total_votes <= 0) return [];
  const maximum = Math.max(0, ...Object.values(tally.counts));
  return maximum > 0 ? Object.keys(tally.counts).filter((id) => tally.counts[id] === maximum) : [];
}

export function resultFor(proposal: Proposal, attribute: Attribute, now = Date.now()) {
  const ready = proposal.ready_results[attribute];
  if (ready && leaders(ready).length) return ready;
  const round = latestRound(proposal);
  return round && canEnd(round, now) ? round.tally[attribute] : undefined;
}

export function missingAttributes(proposal: Proposal, now = Date.now()) {
  return proposal.required_attributes.filter(
    (attribute) => leaders(resultFor(proposal, attribute, now)).length === 0,
  );
}

/** Every changed attribute of a common proposal must be ready in the same final command. */
export function validSelection(
  proposal: Proposal,
  selections: Partial<Record<Attribute, string>>,
  now = Date.now(),
) {
  return proposal.required_attributes.every((attribute) =>
    leaders(resultFor(proposal, attribute, now)).includes(selections[attribute] ?? ''),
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

export function ruleName(rule: Rule | undefined | null): string {
  if (!rule) return '';
  if (rule.mode === 'FIXED') return rule.primary_color.name_vi || rule.primary_color.hex;
  if (rule.mode === 'REQUIRED' || rule.mode === 'RECOMMENDED') return rule.name;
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
