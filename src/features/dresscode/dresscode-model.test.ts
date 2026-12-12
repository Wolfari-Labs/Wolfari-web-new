import { describe, expect, it } from 'vitest';
import {
  canEnd,
  canEndProposal,
  combinedOptions,
  hasCombinedOptions,
  leaders,
  missingAttributes,
  normalizeHex,
  matchedCombination,
  validSelection,
  winningOptions,
} from './dresscode-model';
import type { Proposal, Round } from './dresscode-types';

const deadline = '2026-12-10T10:00:00Z';
const round = (extra: Partial<Round> = {}): Round => ({
  id: 'poll',
  status: 'OPEN',
  attributes: ['COLOR', 'GARMENT'],
  closes_at: deadline,
  eligible_voter_count: 4,
  completed_member_count: 3,
  my_answers: {},
  tally: {},
  ...extra,
});
const proposal = (extra: Partial<Proposal> = {}): Proposal => ({
  id: 'proposal',
  title: 'Đại Nội',
  scope_type: 'TRIP',
  scope_key: 'TRIP',
  selection_mode: 'ALL',
  activity_ids: [],
  required_attributes: ['COLOR', 'GARMENT'],
  version: 1,
  status: 'CLOSED',
  questions: [],
  rounds: [],
  ready_results: {},
  ...extra,
});

describe('dress code confirmation boundaries', () => {
  it('reads complete combinations without merging repeated colour or garment rules', () => {
    const current = proposal({
      questions: [
        {
          attribute: 'COLOR',
          options: ['one', 'two'].map((combination_id, index) => ({
            id: `color-${index}`,
            combination_id,
            label: 'Tự do',
            value: { mode: 'FREE' },
          })),
        },
        {
          attribute: 'GARMENT',
          options: ['one', 'two'].map((combination_id, index) => ({
            id: `garment-${index}`,
            combination_id,
            label: 'Áo nhóm',
            value: { mode: 'REQUIRED', name: 'Áo nhóm' },
          })),
        },
      ],
    });
    expect(hasCombinedOptions(current.questions)).toBe(true);
    expect(combinedOptions(current.questions).map((pair) => pair.id)).toEqual(['one', 'two']);
    expect(
      matchedCombination(current.questions, { COLOR: 'color-0', GARMENT: 'garment-1' }),
    ).toBeUndefined();
    expect(
      matchedCombination(current.questions, { COLOR: 'color-1', GARMENT: 'garment-1' })?.id,
    ).toBe('two');
    current.ready_results = {
      COLOR: { counts: { 'color-0': 1, 'color-1': 1 }, total_votes: 2, winning_option_ids: [] },
      GARMENT: {
        counts: { 'garment-0': 1, 'garment-1': 1 },
        total_votes: 2,
        winning_option_ids: [],
      },
    };
    expect(validSelection(current, { COLOR: 'color-0', GARMENT: 'garment-1' })).toBe(false);
    expect(validSelection(current, { COLOR: 'color-0', GARMENT: 'garment-0' })).toBe(true);
    current.questions[1]!.options[1]!.combination_id = null;
    expect(hasCombinedOptions(current.questions)).toBe(true);
    expect(combinedOptions(current.questions)).toEqual([]);
    expect(validSelection(current, { COLOR: 'color-0', GARMENT: 'garment-0' })).toBe(false);
  });

  it('permits deadline or every eligible member, but never an empty electorate', () => {
    const before = Date.parse(deadline) - 1;
    expect(canEnd(round(), before)).toBe(false);
    expect(canEnd(round({ completed_member_count: 4 }), before)).toBe(true);
    expect(canEnd(round({ eligible_voter_count: 0, completed_member_count: 0 }), before)).toBe(
      false,
    );
    expect(
      canEnd(round({ eligible_voter_count: 12, completed_member_count: 1 }), Date.parse(deadline)),
    ).toBe(true);
  });

  it('requires max votes, preserves ties, and does not invent zero-vote winners', () => {
    expect(leaders({ counts: { a: 5, b: 4 }, total_votes: 9, winning_option_ids: ['b'] })).toEqual([
      'a',
    ]);
    expect(leaders({ counts: { a: 2, b: 2 }, total_votes: 4, winning_option_ids: [] })).toEqual([
      'a',
      'b',
    ]);
    expect(
      leaders({ counts: { a: 0, b: 0 }, total_votes: 0, winning_option_ids: ['a', 'b'] }),
    ).toEqual([]);
  });

  it('keeps a ready colour pending until the missing outfit result is ready', () => {
    const current = proposal({
      ready_results: {
        COLOR: { counts: { purple: 1 }, total_votes: 1, winning_option_ids: ['purple'] },
      },
      rounds: [
        round({
          status: 'CLOSED',
          tally: { GARMENT: { counts: { aodai: 0 }, total_votes: 0, winning_option_ids: [] } },
        }),
      ],
    });
    expect(missingAttributes(current)).toEqual(['GARMENT']);
    expect(validSelection(current, { COLOR: 'purple' })).toBe(false);
    current.ready_results.GARMENT = {
      counts: { aodai: 1 },
      total_votes: 1,
      winning_option_ids: ['aodai'],
    };
    expect(validSelection(current, { COLOR: 'purple', GARMENT: 'aodai' })).toBe(true);
    expect(validSelection(current, { COLOR: 'other', GARMENT: 'aodai' })).toBe(false);
  });

  it('normalizes one main colour without accepting arbitrary CSS', () => {
    expect(normalizeHex('#abc')).toBe('#AABBCC');
    expect(normalizeHex('6f4ba3')).toBe('#6F4BA3');
    expect(normalizeHex('url(x)')).toBeNull();
  });

  it.each([
    [4, 2, false],
    [4, 3, true],
    [6, 3, false],
    [6, 4, true],
    [10, 2, false],
    [10, 5, false],
    [10, 6, true],
  ])(
    'requires an absolute majority of %s members, not only the %s who voted',
    (members, votes, allowed) => {
      const current = proposal({
        base_decision_id: 'official',
        required_attributes: ['GARMENT'],
        rounds: [round({ status: 'CLOSED', eligible_voter_count: members })],
        ready_results: {
          GARMENT: {
            counts: { shirt: votes },
            total_votes: votes,
            winning_option_ids: ['shirt'],
          },
        },
        replacement_vote: {
          eligible_voter_count: members,
          required_votes: Math.floor(members / 2) + 1,
          support_count: votes,
          deadline_at: deadline,
          deadline_reached: true,
          has_majority: allowed,
          majority_option_ids: allowed ? { GARMENT: ['shirt'] } : {},
        },
      });
      expect(validSelection(current, { GARMENT: 'shirt' }, Date.parse(deadline))).toBe(allowed);
    },
  );

  it.each(['OPEN', 'CLOSED'] as const)(
    'does not finalize a replacement before its deadline even with 100%% turnout and round status %s',
    (status) => {
      const current = proposal({ base_decision_id: 'official' });
      const complete = round({ status, completed_member_count: 4 });
      expect(canEndProposal(current, complete, Date.parse(deadline) - 1)).toBe(false);
      expect(canEndProposal(current, complete, Date.parse(deadline))).toBe(true);
    },
  );

  it('fails closed when separate attribute leaders do not have coherent whole-option majority support', () => {
    const current = proposal({
      base_decision_id: 'official',
      rounds: [round({ status: 'CLOSED', eligible_voter_count: 5 })],
      ready_results: {
        COLOR: { counts: { blue: 3 }, total_votes: 5, winning_option_ids: ['blue'] },
        GARMENT: { counts: { shirt: 3 }, total_votes: 5, winning_option_ids: ['shirt'] },
      },
      replacement_vote: {
        eligible_voter_count: 5,
        required_votes: 3,
        support_count: 1,
        deadline_at: deadline,
        deadline_reached: true,
        has_majority: false,
        majority_option_ids: {},
      },
    });
    expect(validSelection(current, { COLOR: 'blue', GARMENT: 'shirt' })).toBe(false);
    expect(missingAttributes(current)).toEqual(['COLOR', 'GARMENT']);
    delete current.replacement_vote;
    expect(winningOptions(current, 'COLOR')).toEqual([]);
    expect(validSelection(current, { COLOR: 'blue', GARMENT: 'shirt' })).toBe(false);
  });
});
