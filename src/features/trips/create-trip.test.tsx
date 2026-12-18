import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from '@/app/app';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockTripsRepository } from './trips-repository.mock';

function renderAt(url: string, trips = createMockTripsRepository()) {
  window.history.pushState({}, '', url);
  render(
    <App
      repositories={{
        auth: createMockAuthRepository(),
        trips,
        plan: createMockPlanRepository(),
        fund: createMockFundRepository(),
        crew: createMockCrewRepository(trips),
        account: createMockAccountRepository(),
        weather: createMockWeatherRepository(),
      }}
    />,
  );
  return userEvent.setup();
}

describe('create trip dialog', () => {
  it('creates a trip with destinations, a cover and invitations in one go', async () => {
    const trips = createMockTripsRepository();
    const user = renderAt('/app', trips);
    await user.click(await screen.findByRole('button', { name: 'Tạo chuyến đi' }));
    const dialog = await screen.findByRole('dialog', { name: 'Chuyến đi mới' });

    await user.type(within(dialog).getByLabelText('Tên chuyến đi'), 'Hội An mùa lồng đèn');
    const destination = within(dialog).getByLabelText('Điểm đến (không bắt buộc)');
    await user.type(destination, 'Phố cổ Hội An{Enter}');
    await user.type(destination, 'Atlantis{Enter}');
    expect(within(dialog).getByRole('button', { name: 'Bỏ Atlantis' })).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Ngày đi' }));
    let calendar = await screen.findByRole('dialog', { name: 'Ngày đi' });
    for (
      let step = 0;
      step < 36 && !within(calendar).queryByRole('grid', { name: 'tháng 9 năm 2027' });
      step += 1
    )
      await user.click(within(calendar).getByRole('button', { name: 'Tháng sau' }));
    // 2 September is National Day, and the calendar says so.
    expect(
      within(calendar).getByRole('button', { name: /, 2 tháng 9, 2027 · Quốc khánh/ }),
    ).toBeInTheDocument();
    await user.click(within(calendar).getByRole('button', { name: /, 1 tháng 9, 2027/ }));
    expect(within(dialog).getByRole('button', { name: 'Ngày đi' })).toHaveTextContent(
      '1 thg 9, 2027',
    );

    // The end calendar opens on the start month and will not go before it.
    await user.click(within(dialog).getByRole('button', { name: 'Ngày về' }));
    calendar = await screen.findByRole('dialog', { name: 'Ngày về' });
    expect(within(calendar).getByRole('grid', { name: 'tháng 9 năm 2027' })).toBeInTheDocument();
    await user.click(within(calendar).getByRole('button', { name: 'Tháng trước' }));
    expect(within(calendar).getByRole('button', { name: /, 31 tháng 8, 2027/ })).toBeDisabled();
    await user.click(within(calendar).getByRole('button', { name: 'Tháng sau' }));
    await user.click(within(calendar).getByRole('button', { name: /, 4 tháng 9, 2027/ }));
    expect(within(dialog).getByText('4 ngày')).toBeInTheDocument();

    const budget = within(dialog).getByLabelText<HTMLInputElement>(
      'Ngân sách dự kiến (VND, không bắt buộc)',
    );
    await user.type(budget, 'abc-15e000000');
    expect(budget).toHaveValue('15.000.000');
    budget.setSelectionRange(1, 1);
    await user.keyboard('2');
    expect(budget).toHaveValue('125.000.000');
    expect(budget.selectionStart).toBe(2);
    await user.keyboard('{Backspace}');
    expect(budget).toHaveValue('15.000.000');
    budget.setSelectionRange(2, 2);
    await user.keyboard('{Delete}');
    expect(budget).toHaveValue('1.500.000');
    await user.clear(budget);
    expect(budget).toHaveValue('');
    await user.paste('VND 15.000.000 ₫');
    expect(budget).toHaveValue('15.000.000');

    const photo = new File(['x'], 'cover.png', { type: 'image/png' });
    await user.upload(within(dialog).getByLabelText('Ảnh bìa'), photo);
    expect(within(dialog).getByRole('button', { name: 'Đổi ảnh' })).toBeInTheDocument();

    const email = within(dialog).getByLabelText('Email người được mời');
    await user.type(email, 'không-phải-email{Enter}');
    expect(within(dialog).getByText('Email chưa đúng định dạng.')).toBeInTheDocument();
    await user.clear(email);
    await user.type(email, 'lan@example.com{Enter}');
    expect(within(dialog).getByText('lan@example.com')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Tạo chuyến đi' }));
    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: 'Hội An mùa lồng đèn' },
        { timeout: 12_000 },
      ),
    ).toBeInTheDocument();
    expect(
      (await trips.list()).items.find((trip) => trip.name === 'Hội An mùa lồng đèn')?.budget_amount,
    ).toBe('15000000');
    // A new trip opens on its overview with a welcome. The trip exists either way; what could
    // not be done is said there, each with a way to finish it.
    const welcome = within(await screen.findByRole('region', { name: 'Chuyến đi đã sẵn sàng' }));
    expect(welcome.getByText('Chuyến đi đã tạo, còn vài việc chưa xong')).toBeInTheDocument();
    expect(welcome.getByText(/Chưa tìm thấy Atlantis/)).toBeInTheDocument();
    expect(welcome.getByRole('link', { name: /Tìm trên bản đồ/ })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/explore$/),
    );
    // Steps tick themselves off from the trip's data: a place was added, a friend invited.
    expect(await welcome.findByText(/Đã xong 2\/4 bước/)).toBeInTheDocument();
    expect(welcome.getByRole('link', { name: /Lên lịch cho từng ngày/ })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/itinerary$/),
    );
    await user.click(welcome.getByRole('button', { name: 'Ẩn lời chào' }));
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Chuyến đi đã sẵn sàng' })).toBeNull(),
    );
    expect(await screen.findByText(/1 điểm đến/)).toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: 'Mọi thứ trong chuyến đi' });
    await user.click(within(nav).getByRole('link', { name: /Lịch trình/ }));
    const route = await screen.findByRole('list', { name: 'Các điểm đến theo thứ tự' });
    expect(await within(route).findByText('Phố cổ Hội An')).toBeInTheDocument();

    await user.click(within(nav).getByRole('link', { name: /Thành viên/ }));
    expect(await screen.findByText('lan@example.com')).toBeInTheDocument();
  }, 40_000);
});
