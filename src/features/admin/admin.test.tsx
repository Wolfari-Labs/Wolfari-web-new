import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type * as ConfigModule from '@/lib/config';
import { App } from '@/app/app';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockTripsRepository } from '@/features/trips/trips-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockAdminRepository } from './admin-repository.mock';

// The console only exists behind its flag; this build is the real-API one with the flag on.
vi.mock('@/lib/config', async (importOriginal) => {
  const actual = await importOriginal<typeof ConfigModule>();
  return {
    ...actual,
    config: { ...actual.config, features: { ...actual.config.features, admin: true } },
  };
});

describe('admin mock', () => {
  it('never locks an operator, retries failed jobs only, and logs each change', async () => {
    const admin = createMockAdminRepository();
    const [operator, someone] = await admin.users();
    await expect(admin.setUserStatus(operator!.id, 'LOCKED')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    const before = (await admin.overview()).locked_users;
    await admin.setUserStatus(someone!.id, 'LOCKED');
    expect((await admin.overview()).locked_users).toBe(before + 1);
    expect((await admin.users('gia bao')).map((user) => user.full_name)).toEqual(['Đỗ Gia Bảo']);

    const jobs = await admin.jobs();
    const running = jobs.find((job) => job.status === 'RUNNING')!;
    await expect(admin.retryJob(running.id)).rejects.toMatchObject({ code: 'STATE_CONFLICT' });
    const failed = jobs.find((job) => job.status === 'FAILED')!;
    expect(await admin.retryJob(failed.id)).toMatchObject({ status: 'RUNNING', error: null });

    const [latest, previous] = await admin.audit();
    expect(latest).toMatchObject({ action: 'JOB_RETRIED', target: failed.id });
    expect(previous).toMatchObject({ action: 'USER_LOCKED', target: someone!.full_name });
  });
});

describe('admin page', () => {
  it('locks an account, turns a service off and retries a job, with a preview warning', async () => {
    window.history.pushState({}, '', '/admin');
    const trips = createMockTripsRepository();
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
          admin: createMockAdminRepository(),
        }}
      />,
    );
    const user = userEvent.setup();

    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: 'Quản trị hệ thống' },
        { timeout: 15_000 },
      ),
    ).toBeVisible();
    expect(screen.getByRole('note')).toHaveTextContent(/dữ liệu mô phỏng/);
    expect(await screen.findByText('1 tài khoản đang khoá')).toBeVisible();

    await user.click(screen.getByRole('tab', { name: 'Người dùng' }));
    await user.type(
      await screen.findByRole('searchbox', { name: 'Tìm theo tên hoặc email' }),
      'lan',
    );
    const row = await screen.findByRole('row', { name: /Vũ Ngọc Lan/ });
    await user.click(within(row).getByRole('button', { name: 'Khoá tài khoản Vũ Ngọc Lan' }));
    expect(await screen.findByText('Đã khoá tài khoản Vũ Ngọc Lan.')).toBeVisible();
    expect(
      await within(row).findByRole('button', { name: 'Mở khoá tài khoản Vũ Ngọc Lan' }),
    ).toBeVisible();
    await user.clear(screen.getByRole('searchbox', { name: 'Tìm theo tên hoặc email' }));
    expect(
      within(await screen.findByRole('row', { name: /Quản trị Wolfari/ })).queryByRole('button'),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Dịch vụ ngoài' }));
    const prices = await screen.findByRole('switch', { name: 'Bật hoặc tắt Giá vé' });
    expect(prices).toHaveAttribute('aria-checked', 'true');
    await user.click(prices);
    await waitFor(() => expect(prices).toHaveAttribute('aria-checked', 'false'));

    await user.click(screen.getByRole('tab', { name: 'Tác vụ nền' }));
    await user.click(await screen.findByRole('radio', { name: 'Cần xử lý' }));
    await user.click(screen.getByRole('button', { name: 'Chạy lại job_exp_882' }));
    expect(await screen.findByText('Đã cho chạy lại job_exp_882.')).toBeVisible();
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Chạy lại job_exp_882' }),
      ).not.toBeInTheDocument(),
    );

    await user.click(screen.getByRole('tab', { name: 'Tổng quan' }));
    const audit = within(await screen.findByRole('list', { name: 'Thao tác quản trị gần đây' }));
    expect(audit.getByText('Chạy lại job_exp_882')).toBeVisible();
    expect(audit.getByText('Tắt Giá vé')).toBeVisible();
    expect(audit.getByText('Khoá tài khoản Vũ Ngọc Lan')).toBeVisible();
    expect(screen.getByText('2 tài khoản đang khoá')).toBeVisible();
  });
});
