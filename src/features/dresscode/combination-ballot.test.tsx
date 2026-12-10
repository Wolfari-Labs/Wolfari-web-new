import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { CombinationBallot } from './combination-ballot';
import { CombinationProposalDialog } from './combination-proposal-dialog';
import type { DresscodeRepository, Proposal, Workflow } from './dresscode-types';

function proposal(): Proposal {
  return {
    id: 'proposal',
    title: 'Dresscode Bà Nà',
    scope_type: 'TRIP',
    scope_key: 'TRIP',
    selection_mode: 'ALL',
    activity_ids: [],
    required_attributes: ['COLOR', 'GARMENT'],
    version: 1,
    status: 'VOTING',
    ready_results: {},
    questions: [
      {
        attribute: 'COLOR',
        options: [
          {
            id: 'white-linen',
            combination_id: 'linen-white',
            label: 'Trắng',
            value: { mode: 'FIXED', primary_color: { name_vi: 'Trắng', hex: '#FFFFFF' } },
          },
          {
            id: 'purple-linen',
            combination_id: 'linen-purple',
            label: 'Tím',
            value: { mode: 'FIXED', primary_color: { name_vi: 'Tím', hex: '#6F4BA3' } },
          },
          {
            id: 'free-color',
            combination_id: 'free-color-style',
            label: 'Tự do',
            value: { mode: 'FREE' },
          },
        ],
      },
      {
        attribute: 'GARMENT',
        options: [
          {
            id: 'linen-1',
            combination_id: 'linen-white',
            label: 'Linen',
            value: { mode: 'REQUIRED', name: 'Linen' },
          },
          {
            id: 'linen-2',
            combination_id: 'linen-purple',
            label: 'Linen',
            value: { mode: 'REQUIRED', name: 'Linen' },
          },
          {
            id: 'free-style',
            combination_id: 'free-color-style',
            label: 'Tự do',
            value: { mode: 'FREE' },
          },
        ],
      },
    ],
    rounds: [
      {
        id: 'poll',
        status: 'OPEN',
        attributes: ['COLOR', 'GARMENT'],
        closes_at: '2026-12-11T12:00:00Z',
        eligible_voter_count: 4,
        completed_member_count: 3,
        my_answers: {},
        tally: {
          COLOR: {
            counts: { 'white-linen': 2, 'purple-linen': 1 },
            total_votes: 3,
            winning_option_ids: ['white-linen'],
          },
          GARMENT: {
            counts: { 'linen-1': 2, 'linen-2': 1 },
            total_votes: 3,
            winning_option_ids: ['linen-1'],
          },
        },
      },
    ],
  };
}

function state(value: Proposal): Workflow {
  return {
    schema_version: 2,
    trip_id: 'trip',
    plan_version: 1,
    export_revision: 1,
    permissions: { can_edit: true, can_vote: true, can_confirm: true },
    activities: [],
    proposals: [value],
    decisions: [],
    effective_by_activity: {},
    legacy: [],
  };
}

function repository(): DresscodeRepository {
  return {
    get: vi.fn(),
    preview: vi.fn(),
    execute: vi.fn(),
    library: vi.fn(async () => ({ outfits: [], assets: [] })),
    recommendations: vi.fn(async () => ({ colors: [] })),
    notices: vi.fn(async () => ({})),
  };
}

function wrap(children: React.ReactNode) {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      {children}
    </QueryClientProvider>,
  );
}

describe('complete Dresscode options', () => {
  it('renders one radio per style-colour pair, preserving repeated style names and pair totals', async () => {
    const value = proposal();
    const onSelect = vi.fn();
    wrap(
      <CombinationBallot
        proposal={value}
        state={state(value)}
        repository={repository()}
        round={value.rounds[0]}
        onSelect={onSelect}
      />,
    );
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('radio', { name: 'Linen · Trắng' })).toBeEnabled();
    expect(screen.getByRole('radio', { name: 'Linen · Tím' })).toBeEnabled();
    expect(screen.getByText('67%')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: 'Linen · Tím' }));
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'linen-purple',
        color: expect.objectContaining({ id: 'purple-linen' }),
        garment: expect.objectContaining({ id: 'linen-2' }),
      }),
    );
  });

  it('moves keyboard focus and selection only between complete eligible pairs', async () => {
    const value = proposal();
    const onSelect = vi.fn();
    wrap(
      <CombinationBallot
        proposal={value}
        state={state(value)}
        repository={repository()}
        onSelect={onSelect}
        selectableIds={['linen-white', 'free-color-style']}
      />,
    );
    const first = screen.getByRole('radio', { name: 'Linen · Trắng' });
    expect(screen.getByRole('radio', { name: 'Linen · Tím' })).toBeDisabled();
    first.focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('radio', { name: 'Tự do · Màu tự do' })).toHaveFocus();
    expect(onSelect).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'free-color-style' }));
    await userEvent.keyboard('{Home}');
    expect(first).toHaveFocus();
    expect(onSelect).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'linen-white' }));
  });

  it('fails closed if round snapshot contains an incomplete combination', () => {
    const value = proposal();
    const round = {
      ...value.rounds[0]!,
      questions: value.questions.map((question) => ({
        ...question,
        options: question.attribute === 'COLOR' ? question.options.slice(1) : question.options,
      })),
    };
    wrap(
      <CombinationBallot
        proposal={value}
        state={state(value)}
        repository={repository()}
        round={round}
        onSelect={vi.fn()}
      />,
    );
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.getByRole('alert')).toHaveTextContent('Phương án chưa đủ');
  });

  it('requires a complete contribution and submits style and colour atomically', async () => {
    const value = proposal();
    const onSend = vi.fn(async () => undefined);
    const onClose = vi.fn();
    wrap(
      <CombinationProposalDialog
        proposal={value}
        state={state(value)}
        repository={repository()}
        busy={false}
        onSend={onSend}
        onClose={onClose}
      />,
    );
    const send = screen.getByRole('button', { name: 'Gửi phương án' });
    expect(send).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Tạo kiểu mới' }));
    await userEvent.type(screen.getByLabelText('Tên concept / kiểu dáng'), 'Áo dài riêng');
    expect(send).toBeDisabled();
    await userEvent.click(
      within(screen.getByRole('group', { name: 'Màu được gợi ý' })).getByRole('button', {
        name: 'Tự do',
      }),
    );
    expect(send).toBeEnabled();
    await userEvent.click(send);
    expect(onSend).toHaveBeenCalledWith({
      kind: 'add-combination',
      proposal_id: 'proposal',
      color: { label: 'Tự do', value: { mode: 'FREE' } },
      garment: {
        label: 'Áo dài riêng',
        value: { mode: 'REQUIRED', name: 'Áo dài riêng' },
        media_ids: [],
      },
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('rejects an existing complete pair while allowing an existing style with a different colour', async () => {
    const value = proposal();
    const onSend = vi.fn(async () => undefined);
    wrap(
      <CombinationProposalDialog
        proposal={value}
        state={state(value)}
        repository={repository()}
        busy={false}
        onSend={onSend}
        onClose={vi.fn()}
      />,
    );
    await userEvent.click(
      within(screen.getByRole('group', { name: 'Trang phục' })).getByRole('button', {
        name: 'Tự do',
      }),
    );
    await userEvent.click(
      within(screen.getByRole('group', { name: 'Màu được gợi ý' })).getByRole('button', {
        name: 'Tự do',
      }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Gửi phương án' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Phương án này đã có');
    expect(onSend).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Thêm màu' }));
    await userEvent.type(screen.getByLabelText('Tên màu'), 'Xanh riêng');
    await userEvent.type(screen.getByLabelText('Mã HEX'), '#327456');
    await userEvent.click(screen.getByRole('button', { name: 'Gửi phương án' }));
    expect(onSend).toHaveBeenCalledWith(
      expect.objectContaining({
        color: {
          label: 'Xanh riêng',
          value: { mode: 'FIXED', primary_color: { name_vi: 'Xanh riêng', hex: '#327456' } },
        },
        garment: expect.objectContaining({ value: { mode: 'FREE' } }),
      }),
    );
  });
});
