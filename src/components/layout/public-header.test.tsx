import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/app';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockTripsRepository } from '@/features/trips/trips-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';

const featureLinks = [
  ['Lịch trình', '/#step-plan'],
  ['Tìm địa điểm', '/#step-discover'],
  ['Thời tiết', '/#step-plan'],
  ['Mời bạn đồng hành', '/#step-crew'],
  ['Quỹ chung', '/#fund'],
  ['Hành lý chung', '/#step-go'],
  ['Theo dõi giá vé', '/#price-watch'],
  ['Xuất PDF & Excel', '/#export'],
] as const;

function renderHome(signedIn = false) {
  window.history.pushState({}, '', '/');
  render(
    <App
      repositories={{
        auth: createMockAuthRepository({ signedIn }),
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

beforeAll(() => {
  // Following a landing anchor scrolls to it; jsdom has no scrolling.
  Element.prototype.scrollIntoView = vi.fn();
  // Radix measures its menu viewport in a browser; jsdom has no layout observer.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe('public header', () => {
  it('keeps an Escape-dismissed menu closed past the pending hover, then allows a fresh entry', async () => {
    renderHome();
    const header = await screen.findByRole('banner', {}, { timeout: 15_000 });
    const features = within(header).getByRole('button', { name: 'Tính năng' });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const pointer = (type: 'pointerover' | 'pointermove' | 'pointerout') => {
      const event = new MouseEvent(type, { bubbles: true, relatedTarget: document.body });
      Object.defineProperty(event, 'pointerType', { value: 'mouse' });
      fireEvent(features, event);
    };

    try {
      act(() => {
        pointer('pointerover');
        pointer('pointermove');
        fireEvent.click(features);
        features.focus();
      });
      expect(features).toHaveAttribute('aria-expanded', 'true');
      fireEvent.keyDown(features, { key: 'Escape' });
      expect(features).toHaveAttribute('aria-expanded', 'false');

      // Clicking opens immediately while the initial pointer move still has a delayed open queued.
      act(() => vi.advanceTimersByTime(121));
      expect(features).toHaveAttribute('aria-expanded', 'false');

      act(() => {
        pointer('pointerout');
        pointer('pointerover');
        pointer('pointermove');
      });
      act(() => vi.advanceTimersByTime(121));
      expect(features).toHaveAttribute('aria-expanded', 'true');

      fireEvent.click(features);
      expect(features).toHaveAttribute('aria-expanded', 'false');
    } finally {
      vi.useRealTimers();
    }
  });

  it('opens the feature menu with existing destinations and closes with Escape or selection', async () => {
    const user = renderHome();
    // The first render waits for the landing route's lazy module during app hydration.
    const header = await screen.findByRole('banner', {}, { timeout: 15_000 });
    const features = within(header).getByRole('button', { name: 'Tính năng' });

    await user.click(features);
    expect(features).toHaveAttribute('aria-expanded', 'true');
    for (const [name, href] of featureLinks)
      expect(within(header).getByRole('link', { name })).toHaveAttribute('href', href);

    await user.keyboard('{Escape}');
    await waitFor(() => expect(features).toHaveAttribute('aria-expanded', 'false'));

    await user.click(features);
    await user.click(within(header).getByRole('link', { name: 'Quỹ chung' }));
    await waitFor(() => expect(features).toHaveAttribute('aria-expanded', 'false'));
  });

  it('keeps the entry just followed highlighted, like on hover', async () => {
    const user = renderHome();
    const header = await screen.findByRole('banner');
    const faq = within(header).getByRole('link', { name: 'Hỏi đáp' });
    expect(faq).not.toHaveAttribute('aria-current');

    await user.click(faq);
    expect(within(header).getByRole('link', { name: 'Hỏi đáp' })).toHaveAttribute(
      'aria-current',
      'location',
    );

    const features = () => within(header).getByRole('button', { name: 'Tính năng' });
    await user.click(features());
    await user.click(within(header).getByRole('link', { name: 'Quỹ chung' }));
    expect(within(header).getByRole('link', { name: 'Hỏi đáp' })).not.toHaveAttribute(
      'aria-current',
    );
    expect(features()).toHaveAttribute('data-active', 'true');
  });

  it('previews the feature under the pointer or keyboard focus', async () => {
    const user = renderHome();
    const header = await screen.findByRole('banner');
    await user.click(within(header).getByRole('button', { name: 'Tính năng' }));
    expect(
      within(header).getByRole('link', { name: 'Lịch trình: Xem cách hoạt động' }),
    ).toHaveAttribute('href', '/#step-plan');
    expect(within(header).getByText('Cả chuyến đi, cùng một nơi.')).toBeInTheDocument();

    await user.hover(within(header).getByRole('link', { name: 'Quỹ chung' }));
    expect(
      within(header).getByRole('link', { name: 'Quỹ chung: Xem cách hoạt động' }),
    ).toHaveAttribute('href', '/#fund');
    expect(within(header).getByText('Góp quỹ rõ ràng, không ai phải nhắc.')).toBeInTheDocument();

    within(header).getByRole('link', { name: 'Xuất PDF & Excel' }).focus();
    expect(
      await within(header).findByRole('link', { name: 'Xuất PDF & Excel: Xem cách hoạt động' }),
    ).toHaveAttribute('href', '/#export');
  });

  it('exposes navigation and existing features in the mobile menu and closes after a choice', async () => {
    const user = renderHome();
    const header = await screen.findByRole('banner');
    await user.click(within(header).getByRole('button', { name: 'Mở menu' }));
    const menu = await screen.findByRole('dialog', { name: 'Menu chính' });

    for (const [name, href] of [
      ['Cách hoạt động', '/#steps'],
      ['Điểm đến', '/#destinations'],
      ['Hỏi đáp', '/#faq'],
      ...featureLinks,
    ])
      expect(within(menu).getByRole('link', { name })).toHaveAttribute('href', href);

    await user.click(within(menu).getByRole('link', { name: 'Hành lý chung' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Menu chính' })).not.toBeInTheDocument(),
    );
  });

  it('keeps sign-in and registration opening over the current public page', async () => {
    const user = renderHome();
    const header = await screen.findByRole('banner');
    const login = within(header).getByRole('link', { name: 'Đăng nhập' });
    expect(login).toHaveAttribute('href', '/?auth=login');
    expect(within(header).getByRole('link', { name: 'Bắt đầu miễn phí' })).toHaveAttribute(
      'href',
      '/?auth=register',
    );

    await user.click(login);
    expect(await screen.findByRole('dialog', { name: /Chào mừng trở lại/ })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');
    expect(new URLSearchParams(window.location.search).get('auth')).toBe('login');
  });

  it('sends a signed-in visitor to their trips', async () => {
    renderHome(true);
    const header = await screen.findByRole('banner');
    expect(await within(header).findByRole('link', { name: 'Chuyến đi của tôi' })).toHaveAttribute(
      'href',
      '/app',
    );
    expect(within(header).queryByRole('link', { name: 'Đăng nhập' })).not.toBeInTheDocument();
  });
});
