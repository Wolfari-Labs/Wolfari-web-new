import { describe, expect, it } from 'vitest';
import { findDresscodeScopeConflict } from './dresscode-scope-conflict';
import type { Decision, Proposal, Scope, Workflow } from './dresscode-types';

const trip: Scope = { scope_type: 'TRIP', selection_mode: 'ALL', activity_ids: [] };
const day: Scope = { ...trip, scope_type: 'DAY', plan_date: '2026-12-10' };
const session: Scope = { ...day, scope_type: 'SESSION', session: 'MORNING' };
const activity: Scope = { ...trip, scope_type: 'ACTIVITY', target_id: 'visit-1' };

function proposal(scope: Scope = trip, patch: Partial<Proposal> = {}): Proposal {
  const key =
    scope.scope_type === 'TRIP'
      ? 'TRIP'
      : scope.scope_type === 'DAY'
        ? `DAY:${scope.plan_date}`
        : scope.scope_type === 'SESSION'
          ? `SESSION:${scope.plan_date}:${scope.session}`
          : `ACTIVITY:${scope.target_id}`;
  return {
    ...scope,
    id: 'proposal-1',
    title: 'Trang phục đã có',
    scope_key: key,
    status: 'DRAFT',
    version: 1,
    required_attributes: ['GARMENT'],
    questions: [],
    rounds: [],
    ready_results: {},
    ...patch,
  };
}

function decision(p: Proposal, patch: Partial<Decision> = {}): Decision {
  return {
    id: 'decision-1',
    proposal_id: p.id,
    scope_key: p.scope_key,
    scope_version: 1,
    active: true,
    values: { GARMENT: { mode: 'FREE' } },
    origins: { GARMENT: 'DIRECT' },
    ...patch,
  };
}

function state(proposals: Proposal[] = [], decisions: Decision[] = []): Workflow {
  return {
    schema_version: 2,
    trip_id: 'trip',
    plan_version: 1,
    export_revision: 1,
    permissions: { can_edit: true, can_confirm: true, can_vote: true },
    activities: [],
    proposals,
    decisions,
    effective_by_activity: {},
    legacy: [],
  };
}

describe('dresscode scope reservation', () => {
  it.each(['DRAFT', 'VOTING', 'CLOSED'] as const)(
    'blocks a %s proposal in the selected scope',
    (status) => {
      const existing = proposal(session, { status });
      expect(findDresscodeScopeConflict(session, state([existing]))).toEqual({
        id: existing.id,
        title: existing.title,
        status,
      });
    },
  );

  it.each([trip, day, session, activity])('reserves each logical scope: $scope_type', (scope) => {
    const existing = proposal(scope, {
      selection_mode: 'SELECTED',
      activity_ids: ['visit-1'],
    });
    expect(findDresscodeScopeConflict(scope, state([existing]))?.id).toBe(existing.id);
    expect(
      findDresscodeScopeConflict(
        { ...scope, selection_mode: 'SELECTED', activity_ids: ['visit-2'] },
        state([existing]),
      )?.id,
    ).toBe(existing.id);
  });

  it('allows nested overrides, other dates, other sessions and other activity occurrences', () => {
    const workflow = state([proposal(trip), proposal(day), proposal(session), proposal(activity)]);
    expect(findDresscodeScopeConflict({ ...day, plan_date: '2026-12-11' }, workflow)).toBeNull();
    expect(findDresscodeScopeConflict({ ...session, session: 'AFTERNOON' }, workflow)).toBeNull();
    expect(findDresscodeScopeConflict({ ...activity, target_id: 'visit-2' }, workflow)).toBeNull();
    expect(findDresscodeScopeConflict(activity, state([proposal(trip)]))).toBeNull();
    expect(findDresscodeScopeConflict(session, state([proposal(day)]))).toBeNull();
  });

  it.each(['DRAFT', 'VOTING', 'CLOSED', 'CONFIRMED'] as const)(
    'allows whole-day and session dresscodes to coexist when the existing record is %s',
    (status) => {
      const wholeDay = proposal(day, { status });
      const morning = proposal(session, { status });
      const withDay = state([wholeDay], status === 'CONFIRMED' ? [decision(wholeDay)] : []);
      const withMorning = state([morning], status === 'CONFIRMED' ? [decision(morning)] : []);
      expect(findDresscodeScopeConflict(session, withDay)).toBeNull();
      expect(findDresscodeScopeConflict(day, withMorning)).toBeNull();
      expect(findDresscodeScopeConflict(day, withDay)?.title).toBe(wholeDay.title);
      expect(findDresscodeScopeConflict(session, withMorning)?.title).toBe(morning.title);
    },
  );

  it('allows individual sessions alongside a saved legacy whole-day dresscode', () => {
    const workflow = state();
    workflow.legacy = [
      {
        id: 'saved-day',
        label: 'Dresscode cả ngày',
        scope_type: 'DAY',
        plan_date: day.plan_date,
      },
    ];
    expect(findDresscodeScopeConflict(session, workflow)).toBeNull();
    expect(findDresscodeScopeConflict({ ...session, session: 'AFTERNOON' }, workflow)).toBeNull();
    expect(findDresscodeScopeConflict(day, workflow)?.id).toBe('saved-day');
  });

  it('ignores cancelled proposals and inactive confirmed history', () => {
    const cancelled = proposal(trip, { status: 'CANCELLED' });
    const confirmed = proposal(trip, { id: 'old', status: 'CONFIRMED' });
    const workflow = state([cancelled, confirmed], [decision(confirmed, { active: false })]);
    expect(findDresscodeScopeConflict(trip, workflow)).toBeNull();
  });

  it('excludes the edited draft without allowing it to bypass an active rule', () => {
    const confirmed = proposal(trip, { id: 'official', status: 'CONFIRMED' });
    const replacement = proposal();
    const workflow = state([confirmed, replacement], [decision(confirmed)]);
    expect(
      findDresscodeScopeConflict(trip, workflow, { excludeProposalId: replacement.id }),
    ).toEqual({ id: 'decision-1', title: confirmed.title, status: 'CONFIRMED' });
    expect(
      findDresscodeScopeConflict(trip, state([replacement]), {
        excludeProposalId: replacement.id,
      }),
    ).toBeNull();
  });

  it('allows only an explicit replacement of the current active decision', () => {
    const confirmed = proposal(trip, { status: 'CONFIRMED' });
    const workflow = state([confirmed], [decision(confirmed)]);
    expect(findDresscodeScopeConflict(trip, workflow, { baseDecisionId: 'decision-1' })).toBeNull();
    expect(findDresscodeScopeConflict(trip, workflow, { baseDecisionId: 'old-decision' })?.id).toBe(
      'decision-1',
    );
    const pending = proposal(trip, { id: 'pending' });
    workflow.proposals.push(pending);
    expect(findDresscodeScopeConflict(trip, workflow, { baseDecisionId: 'decision-1' })?.id).toBe(
      pending.id,
    );
  });

  it('blocks active decisions even if their original proposal is absent', () => {
    const workflow = state([], [decision(proposal())]);
    expect(findDresscodeScopeConflict(trip, workflow)).toEqual({
      id: 'decision-1',
      title: 'TRIP',
      status: 'CONFIRMED',
    });
  });

  it('reserves standalone saved dresscodes and ignores explicitly inactive historical mirrors', () => {
    const workflow = state();
    workflow.legacy = [
      {
        id: 'mirror',
        title: 'Bản lịch sử',
        scope_type: 'TRIP',
        source: 'v11',
        reserves_scope: false,
      },
      { id: 'inactive', label: 'Đã xóa', scope_type: 'TRIP', active: false },
    ];
    expect(findDresscodeScopeConflict(trip, workflow)).toBeNull();
    workflow.legacy.push({
      id: 'saved',
      label: 'Trang phục đã lưu',
      scope_type: 'TRIP',
      source: 'MANUAL',
    });
    expect(findDresscodeScopeConflict(trip, workflow)).toEqual({
      id: 'saved',
      title: 'Trang phục đã lưu',
      status: 'CONFIRMED',
    });
  });

  it('keeps independent saved legacy reservations when explicitly replacing a typed decision', () => {
    const confirmed = proposal(trip, { status: 'CONFIRMED' });
    const workflow = state([confirmed], [decision(confirmed)]);
    workflow.legacy = [{ id: 'saved', label: 'Đã lưu trước đây', scope_type: 'TRIP' }];
    expect(findDresscodeScopeConflict(trip, workflow, { baseDecisionId: 'decision-1' })).toEqual({
      id: 'saved',
      title: 'Đã lưu trước đây',
      status: 'CONFIRMED',
    });
  });

  it('matches saved date, session and activity identities while preserving nested overrides', () => {
    const workflow = state();
    workflow.legacy = [
      {
        id: 'saved-session',
        label: 'Buổi sáng',
        scope_type: 'SESSION',
        plan_date: '2026-12-10',
        session: 'MORNING',
      },
      {
        id: 'saved-activity',
        label: 'Áo tại điểm đến',
        scope_type: 'ACTIVITY',
        activity_id: 'visit-1',
      },
    ];
    expect(findDresscodeScopeConflict(session, workflow)?.id).toBe('saved-session');
    expect(findDresscodeScopeConflict(activity, workflow)?.id).toBe('saved-activity');
    expect(findDresscodeScopeConflict({ ...session, session: 'AFTERNOON' }, workflow)).toBeNull();
    expect(findDresscodeScopeConflict(day, workflow)).toBeNull();
    expect(findDresscodeScopeConflict({ ...activity, target_id: 'visit-2' }, workflow)).toBeNull();
  });

  it('does not report conflicts while a date, session or activity is still unselected', () => {
    const workflow = state([proposal(trip), proposal(day), proposal(session), proposal(activity)]);
    expect(findDresscodeScopeConflict({ ...day, plan_date: null }, workflow)).toBeNull();
    expect(findDresscodeScopeConflict({ ...session, session: null }, workflow)).toBeNull();
    expect(findDresscodeScopeConflict({ ...activity, target_id: null }, workflow)).toBeNull();
  });
});
