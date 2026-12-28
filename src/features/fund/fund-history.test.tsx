import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/app';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { session } from '@/lib/api/client';
import { createApiFundRepository } from './fund-repository';
import { createMockFundRepository } from './fund-repository.mock';
import { historyGroup, humanizeAction } from './history-model';

afterEach(() => vi.unstubAllGlobals());

describe('fund history model', () => {
  it('files each action under the part of the Fund page it belongs to', () => {
    expect(historyGroup('REPORT_TRANSFER')).toBe('contributions');
    expect(historyGroup('CONFIRM_RECEIVED')).toBe('contributions');
    expect(historyGroup('CONFIRM_BANK_TRANSFER')).toBe('payments');
    expect(historyGroup('CONFIRM_REFUND_RECEIVED')).toBe('refunds');
    expect(historyGroup('CREATE_FINANCIAL_NOTE')).toBe('expenses');
    expect(historyGroup('CREATE_PAYMENT_DESTINATION')).toBe('fund');
    expect(historyGroup('CONFIRM_HOLDER_HANDOVER')).toBe('fund');
    expect(historyGroup('LEAVE_MEMBER')).toBe('members');
  });
  it('still reads an action this client does not know yet', () =>
    expect(humanizeAction('SPLIT_EXPENSE')).toBe('Split expense'));
});

describe('fund history API', () => {
  it('pages API162 with the opaque cursor', async () => {
    session.clear();
    const fetchMock = vi.fn<typeof fetch>(async () =>
      Response.json({
        data: { items: [{ id: 'h-1', action: 'ENABLE_FUND' }], next_cursor: 'abc_1' },
        meta: { correlation_id: 'c-1' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const repository = createApiFundRepository();
    const first = await repository.history('f-1');
    expect(first).toEqual({ items: [{ id: 'h-1', action: 'ENABLE_FUND' }], nextCursor: 'abc_1' });
    await repository.history('f-1', first.nextCursor);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe('/api/v1/funds/f-1/history?limit=50');
    expect(String(fetchMock.mock.calls[1]?.[0])).toBe(
      '/api/v1/funds/f-1/history?limit=50&cursor=abc_1',
    );
  });
});

describe('fund history tab', () => {
  it('lists who did what, by day, filters by part and follows a new write', async () => {
    const trip = MOCK_TRIPS[0]!;
    window.history.pushState({}, '', `/app/trips/${trip.id}/budget?tab=history`);
    render(
      <App
        repositories={{
          auth: createMockAuthRepository(),
          trips: createMockTripsRepository(),
          plan: createMockPlanRepository(),
          fund: createMockFundRepository(),
          crew: createMockCrewRepository(),
          account: createMockAccountRepository(),
          weather: createMockWeatherRepository(),
        }}
      />,
    );
    const user = userEvent.setup();

    const log = within(
      await screen.findByRole('region', { name: 'Lịch sử thay đổi của quỹ' }, { timeout: 15_000 }),
    );
    expect(log.queryByText(/không phải sổ quỹ/)).not.toBeInTheDocument();
    // An expense row names the expense it touched.
    expect(log.getAllByText(/· Vé cáp treo Bà Nà/).length).toBeGreaterThan(0);
    // Newest first: the oldest step is on a later page.
    expect(log.queryByText('Bật quỹ chung')).not.toBeInTheDocument();
    while (!log.queryByText('Đã hết lịch sử.'))
      await user.click(await log.findByRole('button', { name: 'Tải thêm' }));
    // The Fund was turned on first, by the owner (the signed-in demo user).
    const enabled = (await log.findByText('Bật quỹ chung')).closest('li') as HTMLElement;
    expect(within(enabled).getByText(/^Bạn/)).toBeVisible();

    await user.click(log.getByRole('radio', { name: 'Đóng góp' }));
    expect(log.queryByText('Bật quỹ chung')).not.toBeInTheDocument();
    expect(
      log.getAllByText(/Tạo đợt thu|Báo đã chuyển khoản|Xác nhận đã nhận tiền/).length,
    ).toBeGreaterThan(0);
    await user.click(log.getByRole('radio', { name: 'Tất cả' }));

    // A write elsewhere on the page shows up in the history.
    await user.click(screen.getByRole('tab', { name: 'Đóng góp' }));
    const reported = (
      await within(screen.getByRole('tabpanel')).findByText('Bảo An', { selector: '.truncate' })
    ).closest('li') as HTMLElement;
    await user.click(within(reported).getByRole('button', { name: 'Đã nhận' }));
    await user.click(screen.getByRole('button', { name: 'Mục khác' }));
    await user.click(await screen.findByRole('menuitemradio', { name: /Lịch sử/ }));
    const history = within(await screen.findByRole('region', { name: 'Lịch sử thay đổi của quỹ' }));
    await waitFor(() =>
      expect(
        history
          .getAllByText('Xác nhận đã nhận tiền')
          .some((row) => within(row.closest('li') as HTMLElement).queryByText(/Bảo An/)),
      ).toBe(true),
    );
  });
});
