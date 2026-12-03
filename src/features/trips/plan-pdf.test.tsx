import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/app';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { ApiError } from '@/lib/api/client';
import { pdfFileName } from './plan-pdf';
import { createMockTripsRepository, MOCK_TRIPS } from './trips-repository.mock';

function renderAt(url: string) {
  window.history.pushState({}, '', url);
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
      }}
    />,
  );
  return { user: userEvent.setup(), trips };
}

const [danang] = MOCK_TRIPS;
const objectUrls = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
let saved: HTMLAnchorElement[] = [];

describe('plan PDF', () => {
  beforeEach(() => {
    saved = [];
    // jsdom has no object URLs and does not download: record the link that would be clicked.
    URL.createObjectURL = vi.fn(() => 'blob:plan');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push(this);
    });
  });
  afterEach(() => {
    URL.createObjectURL = objectUrls.create;
    URL.revokeObjectURL = objectUrls.revoke;
    vi.restoreAllMocks();
  });

  it('names the file after the trip, without accents', () => {
    expect(pdfFileName({ name: 'Đà Nẵng – Hội An cùng gia đình' })).toBe(
      'wolfari-da-nang-hoi-an-cung-gia-dinh.pdf',
    );
    expect(pdfFileName({ name: '!!!' })).toBe('wolfari-ke-hoach.pdf');
  });

  it('serves a real PDF offline, and only to members', async () => {
    const trips = createMockTripsRepository();
    const blob = await trips.planPdf(danang!.id);
    expect(blob.type).toBe('application/pdf');
    const text = await blob.text();
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('Da Nang');
    await expect(trips.planPdf('10000000-0000-4000-8000-000000000999')).rejects.toMatchObject({
      status: 404,
    });
  });

  it('downloads the plan from the trip menu while showing progress', async () => {
    const { user, trips } = renderAt(`/app/trips/${danang?.id}/itinerary`);
    let finish: (blob: Blob) => void = () => undefined;
    vi.spyOn(trips, 'planPdf').mockReturnValueOnce(
      new Promise<Blob>((resolve) => {
        finish = resolve;
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Thêm tuỳ chọn cho chuyến đi' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Tải kế hoạch (PDF)' }));
    expect(await screen.findByRole('menuitem', { name: 'Đang tạo PDF…' })).toHaveAttribute(
      'aria-busy',
      'true',
    );

    await act(async () => finish(new Blob(['%PDF-1.4'], { type: 'application/pdf' })));
    expect((await screen.findAllByText('Đã tải file PDF.'))[0]).toBeInTheDocument();
    expect(saved).toHaveLength(1);
    expect(saved[0]?.download).toBe('wolfari-da-nang-hoi-an-cung-gia-dinh.pdf');
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  });

  it('explains when the plan is too large to export', async () => {
    const { user, trips } = renderAt(`/app/trips/${danang?.id}/itinerary`);
    vi.spyOn(trips, 'planPdf').mockRejectedValueOnce(
      new ApiError({ status: 409, code: 'STATE_CONFLICT' }),
    );
    await user.click(await screen.findByRole('button', { name: 'Thêm tuỳ chọn cho chuyến đi' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Cài đặt chuyến đi' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cài đặt chuyến đi' });
    await user.click(within(dialog).getByRole('tab', { name: 'Xuất file' }));
    await user.click(within(dialog).getByRole('button', { name: 'Tải PDF' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Kế hoạch có quá nhiều mục để xuất PDF',
    );
    expect(saved).toHaveLength(0);

    await user.click(within(dialog).getByRole('button', { name: 'Tải PDF' }));
    await waitFor(() => expect(saved).toHaveLength(1));
  });
});
