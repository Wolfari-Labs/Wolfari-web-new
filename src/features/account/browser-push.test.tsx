import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '@/app/app';
import { createMockAuthRepository, MOCK_USER } from '@/features/auth/auth-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockTripsRepository } from '@/features/trips/trips-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockAccountRepository } from './account-repository.mock';
import {
  createMockPushAdapter,
  createWebPushAdapter,
  forgetBrowserPush,
  readSavedPush,
  writeSavedPush,
} from './browser-push';

function renderSettings(push = createMockPushAdapter()) {
  window.history.pushState({}, '', '/app/settings?tab=notifications');
  const trips = createMockTripsRepository();
  const account = createMockAccountRepository({ push });
  render(
    <App
      repositories={{
        auth: createMockAuthRepository(),
        trips,
        plan: createMockPlanRepository(),
        fund: createMockFundRepository(),
        crew: createMockCrewRepository(trips),
        account,
        weather: createMockWeatherRepository(),
      }}
    />,
  );
  return { user: userEvent.setup(), account, push };
}

const panel = () => screen.findByRole('region', { name: 'Thông báo đẩy trên trình duyệt này' });

describe('browser push', () => {
  it('asks for permission only on a click, registers the browser, then turns it off', async () => {
    const { user, account, push } = renderSettings();
    const ask = vi.spyOn(push, 'requestPermission');
    const register = vi.spyOn(account, 'registerDevice');
    const remove = vi.spyOn(account, 'removeDevice');
    const section = within(await panel());
    expect(await section.findByText('Trình duyệt này chưa được đăng ký.')).toBeInTheDocument();
    expect(ask).not.toHaveBeenCalled();

    await user.click(section.getByRole('button', { name: 'Bật cho trình duyệt này' }));
    // Our own explanation comes first; the browser is asked only after "Allow".
    expect(ask).not.toHaveBeenCalled();
    await user.click(await screen.findByRole('button', { name: 'Cho phép' }));
    expect(await section.findByText('Đã đăng ký trình duyệt này.')).toBeInTheDocument();
    expect(ask).toHaveBeenCalledOnce();
    expect(register).toHaveBeenCalledOnce();
    expect(register.mock.calls[0]?.[0]).toMatch(/^\{"endpoint":/);
    const saved = readSavedPush();
    expect(saved?.userId).toBe(MOCK_USER.id);

    await user.click(section.getByRole('button', { name: 'Tắt cho trình duyệt này' }));
    expect(await section.findByText('Trình duyệt này chưa được đăng ký.')).toBeInTheDocument();
    expect(remove).toHaveBeenCalledWith(saved?.deviceId);
    expect(readSavedPush()).toBeNull();
  });

  it('explains a blocked permission and does not register', async () => {
    const { user, account } = renderSettings(createMockPushAdapter({ answer: 'denied' }));
    const register = vi.spyOn(account, 'registerDevice');
    const section = within(await panel());
    await user.click(await section.findByRole('button', { name: 'Bật cho trình duyệt này' }));
    await user.click(await screen.findByRole('button', { name: 'Cho phép' }));
    expect(await section.findByText(/Bạn đã chặn thông báo của Wolfari/)).toBeInTheDocument();
    expect(
      section.queryByRole('button', { name: 'Bật cho trình duyệt này' }),
    ).not.toBeInTheDocument();
    expect(register).not.toHaveBeenCalled();
  });

  it('says when the browser cannot do push, or the build has no key', async () => {
    renderSettings(createMockPushAdapter({ demo: 'unsupported' }));
    expect(
      await within(await panel()).findByText(/Trình duyệt này không hỗ trợ thông báo đẩy/),
    ).toBeInTheDocument();
  });

  it('says when this build has no push key', async () => {
    renderSettings(createMockPushAdapter({ demo: 'missing-config' }));
    const section = within(await panel());
    expect(await section.findByText(/chưa có khoá thông báo đẩy \(VAPID\)/)).toBeInTheDocument();
    expect(
      section.queryByRole('button', { name: 'Bật cho trình duyệt này' }),
    ).not.toBeInTheDocument();
  });

  it('needs a public key and Push API support for real browser push', async () => {
    expect(createWebPushAdapter(null).configured).toBe(false);
    const adapter = createWebPushAdapter('B'.repeat(87));
    expect(adapter.configured).toBe(true);
    // jsdom has no PushManager, like an unsupported browser.
    expect(await adapter.supported()).toBe(false);
  });

  it('unregisters this browser on logout only for the account that registered it', async () => {
    const account = createMockAccountRepository();
    const remove = vi.spyOn(account, 'removeDevice');
    const revoke = vi.spyOn(account.browserPush, 'revoke');
    writeSavedPush({ userId: 'someone-else', deviceId: 'device-1' });
    await forgetBrowserPush(account, MOCK_USER.id);
    expect(remove).not.toHaveBeenCalled();

    writeSavedPush({ userId: MOCK_USER.id, deviceId: 'device-2' });
    await forgetBrowserPush(account, MOCK_USER.id);
    expect(remove).toHaveBeenCalledWith('device-2');
    expect(revoke).toHaveBeenCalledOnce();
    await waitFor(() => expect(readSavedPush()).toBeNull());
  });
});
