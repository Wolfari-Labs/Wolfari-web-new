import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from '@/app/app';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { createMockPlanRepository } from './plan-repository.mock';
import { listIcon, parseItem } from './packing-model';

function renderPacking(tripIndex = 0) {
  window.history.pushState({}, '', `/app/trips/${MOCK_TRIPS[tripIndex]?.id ?? ''}/packing`);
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
  return userEvent.setup();
}

describe('packing model', () => {
  it('reads a quantity typed before or after the item name', () => {
    expect(parseItem('3x Áo thun')).toEqual({ name: 'Áo thun', quantity: '3' });
    expect(parseItem('Áo thun ×2')).toEqual({ name: 'Áo thun', quantity: '2' });
    expect(parseItem('  Kem chống nắng ')).toEqual({ name: 'Kem chống nắng', quantity: '1' });
  });

  it('guesses a list icon from whole words only', () => {
    expect(listIcon('Quần áo')).toBe('👕');
    expect(listIcon('Giấy tờ & tiền')).toBe('🪪');
    // "nhan" contains "an" but is not the word "ăn".
    expect(listIcon('Đồ cá nhân')).toBe('🎒');
  });
});

describe('packing page', () => {
  it('packs, takes an item, adds items and templates, searches and filters to mine', async () => {
    const user = renderPacking();
    const summary = await screen.findByRole('complementary', { name: 'Tổng quan hành lý' });
    expect(within(summary).getByText('4/11')).toBeInTheDocument();
    expect(within(summary).getByText(/3 món chưa có ai mang\./)).toBeInTheDocument();
    expect(screen.getByText('4 danh sách, 11 món')).toBeInTheDocument();

    const clothes = screen.getByRole('region', { name: 'Quần áo' });
    expect(within(clothes).getByText('Đã xếp 2/4')).toBeInTheDocument();
    await user.click(within(clothes).getByRole('checkbox', { name: 'Đã xếp: Đồ bơi' }));
    expect(await within(clothes).findByText('Đã xếp 3/4')).toBeInTheDocument();
    expect(within(summary).getByText('5/11')).toBeInTheDocument();

    // One tap takes an unassigned item; the button then goes away.
    await user.click(within(clothes).getByRole('button', { name: 'Tôi sẽ mang Áo khoác mỏng' }));
    expect(await within(summary).findByText(/2 món chưa có ai mang\./)).toBeInTheDocument();
    expect(
      within(clothes).queryByRole('button', { name: 'Tôi sẽ mang Áo khoác mỏng' }),
    ).not.toBeInTheDocument();

    await user.type(
      within(clothes).getByRole('textbox', { name: 'Thêm món vào Quần áo' }),
      '3x Nón{Enter}',
    );
    expect(await within(clothes).findByText('Nón')).toBeInTheDocument();
    expect(within(clothes).getByText('3x')).toBeInTheDocument();

    await user.click(within(summary).getByRole('button', { name: 'Thêm mẫu Đi biển' }));
    const beach = await screen.findByRole('region', { name: 'Đi biển' });
    expect(within(beach).getByText('Đã xếp 0/6')).toBeInTheDocument();
    expect(within(summary).getByRole('button', { name: 'Thêm mẫu Đi biển' })).toBeDisabled();

    await user.type(screen.getByRole('searchbox', { name: 'Tìm món đồ…' }), 'kem chong');
    expect(screen.queryByRole('region', { name: 'Quần áo' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Vệ sinh cá nhân' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Xoá tìm kiếm' }));

    await user.click(screen.getByRole('tab', { name: /Của tôi/ }));
    const mine = await screen.findByRole('region', { name: 'Quần áo' });
    expect(within(mine).getByText('Đã xếp 1/2')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Đi biển' })).not.toBeInTheDocument();
  });

  it('offers templates and a new list from the empty state', async () => {
    const user = renderPacking(2);
    expect(await screen.findByText('Chưa có danh sách hành lý nào')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Thêm mẫu Leo núi' }));
    const hiking = await screen.findByRole('region', { name: 'Leo núi' });
    expect(within(hiking).getByText('Đã xếp 0/6')).toBeInTheDocument();
    expect(screen.getByText('1 danh sách, 6 món')).toBeInTheDocument();
  });
});
