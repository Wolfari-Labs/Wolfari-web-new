import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from '@/app/app';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockPlanRepository } from './plan-repository.mock';
import type { PlanRepository } from './plan-repository';

const trip = MOCK_TRIPS[0]!; // Đà Nẵng – Hội An, 20–23 Dec 2026

function renderAt(path: string, plan: PlanRepository = createMockPlanRepository()) {
  window.history.pushState({}, '', `/app/trips/${trip.id}/${path}`);
  const trips = createMockTripsRepository();
  render(
    <App
      repositories={{
        auth: createMockAuthRepository(),
        trips,
        plan,
        fund: createMockFundRepository(),
        crew: createMockCrewRepository(trips),
        account: createMockAccountRepository(),
        weather: createMockWeatherRepository(),
      }}
    />,
  );
  return userEvent.setup();
}

/** The same plan, seen by a member who may not edit it. */
function readOnly(plan: PlanRepository): PlanRepository {
  return {
    ...plan,
    async get(tripId, signal) {
      const current = await plan.get(tripId, signal);
      return { ...current, permissions: { ...current.permissions, can_edit: false } };
    },
  };
}

const rowTitles = (day: HTMLElement) =>
  within(day)
    .getAllByRole('checkbox', { name: /^Đánh dấu xong: / })
    .map((box) => box.getAttribute('aria-label')?.replace('Đánh dấu xong: ', ''));

describe('editing activities', () => {
  it('renames, times and moves an activity to another day', async () => {
    const user = renderAt('itinerary?view=days');
    const lastDay = await screen.findByRole('listitem', { name: /23 tháng 12/i });
    await user.click(within(lastDay).getByRole('button', { name: 'Sửa Mua quà và ra sân bay' }));
    const form = within(lastDay).getByRole('form', { name: 'Sửa hoạt động Mua quà và ra sân bay' });
    await user.clear(within(form).getByLabelText('Tên hoạt động'));
    await user.type(within(form).getByLabelText('Tên hoạt động'), 'Mua quà chợ Hàn');
    await user.selectOptions(within(form).getByLabelText('Ngày'), '2026-12-22');
    fireEvent.change(within(form).getByLabelText('Bắt đầu'), { target: { value: '16:00' } });
    await user.click(within(form).getByRole('button', { name: 'Lưu thay đổi' }));

    const thirdDay = screen.getByRole('listitem', { name: /22 tháng 12/i });
    expect(await within(thirdDay).findByText('Mua quà chợ Hàn')).toBeInTheDocument();
    expect(rowTitles(thirdDay)).toEqual([
      'Thúng chai rừng dừa',
      'Mua quà chợ Hàn',
      'Thả hoa đăng sông Hoài',
    ]);
    expect(within(thirdDay).getByText('16:00')).toBeInTheDocument();
    expect(within(lastDay).queryByText('Mua quà chợ Hàn')).not.toBeInTheDocument();
  });

  it('reorders with the keyboard and keeps focus on the moved activity', async () => {
    const user = renderAt('itinerary?view=days');
    const day = await screen.findByRole('listitem', { name: /23 tháng 12/i });
    await user.click(within(day).getByRole('button', { name: 'Thêm hoạt động' }));
    await user.type(within(day).getByRole('textbox', { name: 'Tên hoạt động' }), 'Cà phê sáng');
    await user.click(within(day).getByRole('button', { name: 'Thêm' }));
    await within(day).findByText('Cà phê sáng');
    expect(rowTitles(day)).toEqual(['Mua quà và ra sân bay', 'Cà phê sáng']);

    within(day).getByRole('button', { name: 'Đưa Cà phê sáng lên trên' }).focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(rowTitles(day)).toEqual(['Cà phê sáng', 'Mua quà và ra sân bay']));
    expect(
      await screen.findByText('Đã chuyển Cà phê sáng tới vị trí 1/2 trong ngày.'),
    ).toBeInTheDocument();
    // At the top it cannot go further up, so focus moves to its other arrow.
    await waitFor(() =>
      expect(document.activeElement).toHaveAccessibleName('Đưa Cà phê sáng xuống dưới'),
    );
  });

  it('asks before a move that clears a time, then saves it', async () => {
    const user = renderAt('itinerary?view=days');
    const day = await screen.findByRole('listitem', { name: /22 tháng 12/i });
    await user.click(
      within(day).getByRole('button', { name: 'Đưa Thả hoa đăng sông Hoài lên trên' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Đổi thứ tự sẽ bỏ giờ' });
    expect(within(dialog).getByText('Thúng chai rừng dừa')).toBeInTheDocument();
    expect(within(dialog).getByText('09:00')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Vẫn đổi thứ tự' }));

    await waitFor(() =>
      expect(rowTitles(day)).toEqual(['Thả hoa đăng sông Hoài', 'Thúng chai rừng dừa']),
    );
    const moved = within(day).getByText('Thúng chai rừng dừa').closest('li') as HTMLElement;
    expect(within(moved).getByText('Cả ngày')).toBeInTheDocument();
  });

  it('explains when someone else saved first, and shows their change', async () => {
    const plan = createMockPlanRepository();
    const user = renderAt('itinerary?view=days', plan);
    const day = await screen.findByRole('listitem', { name: /23 tháng 12/i });
    // Another member saves a change the screen has not seen yet.
    const current = await plan.get(trip.id);
    await plan.createActivity(trip.id, current.plan_version, {
      title: 'Ghé tiệm bánh',
      activityType: 'OTHER',
      scheduledDate: '2026-12-23',
      startsAt: null,
      endsAt: null,
      selectedLocationId: null,
      position: current.activities.length,
    });

    await user.click(within(day).getByRole('button', { name: 'Sửa Mua quà và ra sân bay' }));
    await user.type(within(day).getByLabelText('Tên hoạt động'), ' sớm');
    await user.click(within(day).getByRole('button', { name: 'Lưu thay đổi' }));

    const notice = await screen.findByRole('alertdialog');
    expect(notice).toHaveTextContent('Lịch trình vừa được người khác thay đổi');
    expect(await within(day).findByText('Ghé tiệm bánh')).toBeInTheDocument();
    await user.click(within(notice).getByRole('button', { name: 'Xem bản mới nhất' }));
    expect(screen.queryByText('Lịch trình vừa được người khác thay đổi')).not.toBeInTheDocument();
  });

  it('shows no editing controls to members who cannot edit the plan', async () => {
    renderAt('itinerary?view=days', readOnly(createMockPlanRepository()));
    const day = await screen.findByRole('listitem', { name: /21 tháng 12/i });
    expect(within(day).getByText('Tắm biển sớm')).toBeInTheDocument();
    expect(within(day).queryByRole('button', { name: /^Sửa / })).not.toBeInTheDocument();
    expect(within(day).queryByRole('button', { name: /^Đưa / })).not.toBeInTheDocument();
    expect(within(day).queryByRole('button', { name: /Gợi ý thứ tự/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Đặt ghim' })).not.toBeInTheDocument();
  });
});

describe('route suggestions', () => {
  it('offers a shorter order for a day and applies it with the real reorder', async () => {
    const user = renderAt('itinerary?view=days');
    const day = await screen.findByRole('listitem', { name: /21 tháng 12/i });
    // Only the day that goes back and forth gets an offer.
    expect(screen.getAllByRole('button', { name: /Gợi ý thứ tự đi ngắn hơn/ })).toHaveLength(1);
    await user.click(within(day).getByRole('button', { name: /Gợi ý thứ tự đi ngắn hơn khoảng/ }));

    const panel = within(day).getByRole('region', { name: 'Gợi ý thứ tự cho ngày 2' });
    expect(
      within(panel)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      '1Tắm biển sớmBiển Mỹ Khê',
      '2Ăn trưa hải sảnBiển Mỹ Khê',
      '3Ăn sáng trên đỉnh Bà NàBà Nà Hills',
      '4Cáp treo lên Bà NàBà Nà Hills',
    ]);
    expect(within(panel).getByRole('note')).toHaveTextContent(
      'Áp dụng sẽ bỏ giờ của 2 hoạt động: Ăn sáng trên đỉnh Bà Nà (08:20), Cáp treo lên Bà Nà (13:00)',
    );
    // Real routes for both orders, by the chosen way of travelling.
    expect(await within(panel).findByText('Theo tuyến đường (Ô tô):')).toBeInTheDocument();

    await user.click(within(panel).getByRole('button', { name: 'Dùng thứ tự này' }));
    await waitFor(() =>
      expect(rowTitles(day)).toEqual([
        'Tắm biển sớm',
        'Ăn trưa hải sản',
        'Ăn sáng trên đỉnh Bà Nà',
        'Cáp treo lên Bà Nà',
      ]),
    );
    expect(within(day).queryByRole('region', { name: /Gợi ý thứ tự/ })).not.toBeInTheDocument();
  });
});

describe('pins and travel modes', () => {
  it('adds a pin by coordinates, edits it and removes it', async () => {
    const user = renderAt('itinerary');
    const route = await screen.findByRole('list', { name: 'Các điểm đến theo thứ tự' });
    await user.click(screen.getByRole('button', { name: 'Nhập toạ độ' }));
    let dialog = await screen.findByRole('dialog', { name: 'Thêm ghim' });
    await user.click(within(dialog).getByRole('button', { name: 'Thêm ghim' }));
    expect(within(dialog).getByText('Vui lòng nhập tên địa điểm.')).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText('Tên địa điểm'), 'Khách sạn Sông Hàn');
    await user.click(within(dialog).getByLabelText('Vĩ độ'));
    await user.paste('16.0717, 108.2264');
    expect(within(dialog).getByLabelText('Kinh độ')).toHaveValue('108.2264');
    await user.click(within(dialog).getByRole('button', { name: 'Thêm ghim' }));
    expect(await within(route).findByText('Khách sạn Sông Hàn')).toBeInTheDocument();
    expect(within(route).getAllByRole('listitem')).toHaveLength(7);

    await user.click(
      within(route).getByRole('button', { name: 'Tuỳ chọn cho Khách sạn Sông Hàn' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Sửa địa điểm' }));
    dialog = await screen.findByRole('dialog', { name: 'Sửa địa điểm' });
    expect(within(dialog).getByLabelText('Vĩ độ')).toHaveValue('16.0717');
    await user.clear(within(dialog).getByLabelText('Tên địa điểm'));
    await user.type(within(dialog).getByLabelText('Tên địa điểm'), 'Khách sạn của nhóm');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect(await within(route).findByText('Khách sạn của nhóm')).toBeInTheDocument();

    await user.click(
      within(route).getByRole('button', { name: 'Tuỳ chọn cho Khách sạn của nhóm' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Bỏ khỏi lộ trình' }));
    await waitFor(() => expect(within(route).queryByText('Khách sạn của nhóm')).toBeNull());
  });

  it('switches route legs between car, walking and cycling, with the route credits', async () => {
    const user = renderAt('itinerary');
    const route = await screen.findByRole('list', { name: 'Các điểm đến theo thứ tự' });
    const modes = screen.getByRole('radiogroup', { name: 'Cách di chuyển' });
    expect(within(modes).getByRole('radio', { name: 'Ô tô' })).toBeChecked();
    const second = within(route).getAllByRole('listitem')[1]!;
    expect(await within(second).findByText(/km$/)).toBeInTheDocument();
    expect(within(second).getByText('Ô tô')).toBeInTheDocument();
    expect(screen.getAllByText(/thời gian đi ô tô là ước tính/i).length).toBeGreaterThan(0);

    await user.click(within(modes).getByRole('radio', { name: 'Đi bộ' }));
    expect(within(modes).getByRole('radio', { name: 'Đi bộ' })).toBeChecked();
    expect(await within(second).findByText('Đi bộ')).toBeInTheDocument();
    expect(localStorage.getItem('wolfari.itinerary.mode')).toBe('WALKING');
    expect(
      screen.getAllByRole('link', { name: 'OpenStreetMap (dữ liệu mô phỏng)' })[0],
    ).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');

    // Arrow keys move between the choices.
    await user.keyboard('{ArrowRight}');
    expect(within(modes).getByRole('radio', { name: 'Xe đạp' })).toBeChecked();
    expect(within(modes).getByRole('radio', { name: 'Xe đạp' })).toHaveFocus();
  });
});
