import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from '@/app/app';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { typeDate } from '@/test/dates';
import { createMockPriceWatchRepository } from './price-watch-repository.mock';
import type { PriceWatchRepository } from './price-watch-repository';

function renderPrices(
  priceWatch: PriceWatchRepository = createMockPriceWatchRepository(),
  trip = 0,
) {
  const current = MOCK_TRIPS[trip];
  if (!current) throw new Error('missing mock trip');
  window.history.pushState({}, '', `/app/trips/${current.id}/prices`);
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
        priceWatch,
      }}
    />,
  );
  return { user: userEvent.setup(), priceWatch, trip: current };
}

/** "1.390.000 ₫" with any kind of space before the currency sign. */
const vnd = (amount: string) => new RegExp(`^${amount.replaceAll('.', '\\.')}\\s₫$`);

type Halted = 'Đang tạm dừng' | 'Đã dừng theo dõi';

/** The ticket for a route, running unless said otherwise (two sample watches share SGN → DAD). */
async function card(route: string, halted?: Halted) {
  await screen.findAllByRole('article', { name: route });
  const found = screen
    .getAllByRole('article', { name: route })
    .find((item) =>
      halted
        ? within(item).queryByText(halted)
        : !within(item).queryByText(/^(Đang tạm dừng|Đã dừng theo dõi)$/),
    );
  if (!found) throw new Error(`no ${halted ?? 'running'} ticket for ${route}`);
  return found;
}

/** The same ticket with its history and actions open. */
async function opened(user: UserEvent, route: string, halted?: Halted) {
  const ticket = await card(route, halted);
  const toggle = within(ticket).getByRole('button', { name: route });
  if (toggle.getAttribute('aria-expanded') !== 'true') await user.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  return ticket;
}

const inDays = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

/** Picks a flight day on the month calendar, which reaches any month. */
async function pickFlightDay(user: UserEvent, dialog: HTMLElement, day: string) {
  const field = within(dialog).getByRole('group', { name: 'Ngày bay' });
  const month = within(field).getByRole('button', { name: 'Cả tháng' });
  if (month.getAttribute('aria-pressed') !== 'true') await user.click(month);
  const find = () => field.querySelector<HTMLElement>(`[role="grid"] [data-day="${day}"]`);
  for (let turn = 0; turn < 12 && !find(); turn += 1)
    await user.click(within(field).getByRole('button', { name: 'Tháng sau' }));
  const button = find();
  if (!button) throw new Error(`no ${day} on the calendar`);
  await user.click(button);
}

describe('fare watch tab', () => {
  it('lists the trip watches as tickets with their latest fare, state and who may change them', async () => {
    const { user } = renderPrices();
    expect(await screen.findByRole('heading', { name: 'Giá vé' })).toBeInTheDocument();

    // The first ticket is already open, with its fare history.
    expect(await screen.findAllByRole('region', { name: /^Lịch sử giá/ })).toHaveLength(1);
    const mine = await opened(user, 'TP.HCM (SGN) đến Đà Nẵng (DAD)');
    expect(await within(mine).findByText(vnd('1.390.000'))).toBeInTheDocument();
    expect(within(mine).getByText(vnd('1.500.000'))).toBeInTheDocument();
    expect(within(mine).getByText('Đã dưới mức báo')).toBeInTheDocument();
    for (const action of ['Sửa', 'Tạm dừng', 'Dừng hẳn'])
      expect(within(mine).getByRole('button', { name: action })).toBeInTheDocument();

    // Made by another member: the trip owner may only stop it.
    const theirs = await opened(user, 'Hà Nội (HAN) đến Đà Nẵng (DAD)');
    // One ticket is open at a time.
    expect(within(mine).queryByRole('button', { name: 'Sửa' })).not.toBeInTheDocument();
    // A failed check is one short line; the safe error code stays in its tooltip.
    expect(within(theirs).getByText('Lần kiểm tra gần nhất bị lỗi')).toHaveAttribute(
      'title',
      'Mã lỗi: PROVIDER_TIMEOUT',
    );
    expect(within(theirs).queryByRole('button', { name: 'Sửa' })).not.toBeInTheDocument();
    expect(within(theirs).getByRole('button', { name: 'Dừng hẳn' })).toBeInTheDocument();

    const paused = await opened(user, 'Đà Nẵng (DAD) đến TP.HCM (SGN)', 'Đang tạm dừng');
    expect(within(paused).getByRole('button', { name: 'Tiếp tục' })).toBeInTheDocument();
    expect(within(paused).queryByText('Đã dưới mức báo')).not.toBeInTheDocument();

    const stopped = await opened(user, 'TP.HCM (SGN) đến Đà Nẵng (DAD)', 'Đã dừng theo dõi');
    expect(within(stopped).getByText(/Khứ hồi · 2 người lớn, 1 trẻ em · Thương gia/)).toBeVisible();
    expect(within(stopped).queryByRole('button', { name: 'Dừng hẳn' })).not.toBeInTheDocument();

    // Pressing an open ticket closes it.
    await user.click(
      within(stopped).getByRole('button', { name: 'TP.HCM (SGN) đến Đà Nẵng (DAD)' }),
    );
    expect(screen.queryByRole('region', { name: /^Lịch sử giá/ })).not.toBeInTheDocument();
  });

  it('shows the fare history as a chart with a keyboard crosshair and as a table', async () => {
    const { user } = renderPrices();
    const mine = await opened(user, 'TP.HCM (SGN) đến Đà Nẵng (DAD)');
    const history = await within(mine).findByRole('region', {
      name: 'Lịch sử giá TP.HCM (SGN) đến Đà Nẵng (DAD)',
    });
    const chart = await within(history).findByRole('slider', {
      name: 'Biểu đồ giá TP.HCM (SGN) → Đà Nẵng (DAD) theo thời gian',
    });
    expect(chart).toHaveAttribute('aria-valuemax', '83');
    // The alert price, lowest, highest and the change since the first fare sit above the chart.
    const terms = within(history)
      .getAllByRole('term')
      .map((term) => term.textContent);
    expect(terms.slice(0, 3)).toEqual(['Báo khi dưới', 'Thấp nhất', 'Cao nhất']);
    expect(terms[3]).toMatch(/^Từ \d+\/\d+$/);
    const values = within(history)
      .getAllByRole('definition')
      .map((value) => value.textContent);
    expect(values[0]).toMatch(/^[\d.]+\s₫$/);
    expect(values[3]).toMatch(/^[-−]\d+(,\d)?%$/);
    chart.focus();
    expect(chart.getAttribute('aria-valuetext')).toMatch(/1\.390\.000\s₫, Đã dưới mức báo$/);
    await user.keyboard('{ArrowLeft}');
    expect(chart).toHaveAttribute('aria-valuenow', '82');
    await user.keyboard('{Home}');
    expect(chart).toHaveAttribute('aria-valuenow', '0');

    await user.click(within(history).getByRole('button', { name: 'Bảng' }));
    const table = within(history).getByRole('table', {
      name: 'Giá TP.HCM (SGN) → Đà Nẵng (DAD) theo thời gian',
    });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(85);
    expect(rows[1]).toHaveTextContent(/1\.390\.000\s₫/);
    expect(rows[1]).toHaveTextContent('Đã dưới mức báo');
  });

  it('builds the create form from the source capabilities and checks it before sending', async () => {
    const { user } = renderPrices();
    await user.click(await screen.findByRole('button', { name: 'Theo dõi chặng mới' }));
    const dialog = await screen.findByRole('dialog', { name: 'Theo dõi chặng mới' });

    expect(
      within(dialog).getByText(/Google Flights \(qua SearchApi\) so sánh vé một chiều, Phổ thông/),
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole('radio')).toBeNull();
    expect(within(dialog).queryByRole('spinbutton')).toBeNull();

    await user.click(within(dialog).getByRole('button', { name: 'Bắt đầu theo dõi' }));
    expect(within(dialog).getAllByText('Chọn sân bay trong danh sách gợi ý.')).toHaveLength(2);
    expect(within(dialog).getByText('Chọn một ngày hợp lệ.')).toBeInTheDocument();
    expect(within(dialog).getByText('Nhập số tiền VND lớn hơn 0.')).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText('Sân bay đi'), 'sgn');
    await user.type(within(dialog).getByLabelText('Sân bay đến'), 's-g n');
    await user.click(within(dialog).getByRole('button', { name: 'Bắt đầu theo dõi' }));
    expect(within(dialog).getByText('Sân bay đến phải khác sân bay đi.')).toBeInTheDocument();

    await user.clear(within(dialog).getByLabelText('Sân bay đến'));
    await user.type(within(dialog).getByLabelText('Sân bay đến'), 'PQC');
    await pickFlightDay(user, dialog, inDays(30));
    await user.type(within(dialog).getByLabelText('Báo khi giá dưới'), '1.200.000');
    expect(within(dialog).getByLabelText('Báo khi giá dưới')).toHaveValue('1.200.000');
    await user.click(within(dialog).getByRole('button', { name: 'Bắt đầu theo dõi' }));

    expect(
      await screen.findByText('Đã bắt đầu theo dõi TP.HCM (SGN) → Phú Quốc (PQC).'),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const created = await opened(user, 'TP.HCM (SGN) đến Phú Quốc (PQC)');
    expect(within(created).getByText('Chưa có giá')).toBeInTheDocument();
    expect(within(created).getByText(vnd('1.200.000'))).toBeInTheDocument();
  });

  it('offers round trips and more passengers only when the source compares them', async () => {
    const { user } = renderPrices(
      createMockPriceWatchRepository({ capabilities: { provider: 'MOCK_FLIGHT' } }),
    );
    await user.click(await screen.findByRole('button', { name: 'Theo dõi chặng mới' }));
    const dialog = await screen.findByRole('dialog', { name: 'Theo dõi chặng mới' });
    expect(within(dialog).getByRole('spinbutton', { name: 'Người lớn' })).toBeEnabled();
    expect(within(dialog).getByRole('radio', { name: 'Phổ thông' })).toBeChecked();
    expect(within(dialog).getByRole('radio', { name: 'Thương gia' })).toBeEnabled();
    await user.click(within(dialog).getByRole('radio', { name: 'Khứ hồi' }));
    await pickFlightDay(user, dialog, inDays(30));
    await typeDate(user, dialog, 'Ngày về', inDays(20));
    await user.click(within(dialog).getByRole('button', { name: 'Bắt đầu theo dõi' }));
    expect(within(dialog).getByText('Ngày về phải từ ngày bay trở đi.')).toBeInTheDocument();
  });

  it('locks new watches while the fare source is not ready, but keeps existing ones usable', async () => {
    const { user } = renderPrices(
      createMockPriceWatchRepository({ capabilities: { available: false } }),
    );
    expect(
      await screen.findByText(/Nguồn giá chưa sẵn sàng nên chưa tạo được theo dõi mới/),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Theo dõi chặng mới' })).toBeDisabled();
    const mine = await opened(user, 'TP.HCM (SGN) đến Đà Nẵng (DAD)');
    expect(within(mine).queryByRole('button', { name: 'Sửa' })).not.toBeInTheDocument();
    expect(within(mine).getByRole('button', { name: 'Tạm dừng' })).toBeInTheDocument();
  });

  it('pauses, resumes and stops watches with the version on screen', async () => {
    const { user } = renderPrices();
    const mine = await opened(user, 'TP.HCM (SGN) đến Đà Nẵng (DAD)');
    await user.click(within(mine).getByRole('button', { name: 'Tạm dừng' }));
    expect(
      await screen.findByText('Đã tạm dừng theo dõi TP.HCM (SGN) → Đà Nẵng (DAD).'),
    ).toBeInTheDocument();

    const paused = await opened(user, 'TP.HCM (SGN) đến Đà Nẵng (DAD)', 'Đang tạm dừng');
    await user.click(within(paused).getByRole('button', { name: 'Tiếp tục' }));
    expect(
      await screen.findByText('Đã tiếp tục theo dõi TP.HCM (SGN) → Đà Nẵng (DAD).'),
    ).toBeInTheDocument();
    await card('TP.HCM (SGN) đến Đà Nẵng (DAD)');

    // The trip owner stops a watch another member made, after confirming.
    const theirs = await opened(user, 'Hà Nội (HAN) đến Đà Nẵng (DAD)');
    await user.click(within(theirs).getByRole('button', { name: 'Dừng hẳn' }));
    const confirm = await screen.findByRole('dialog', {
      name: 'Dừng theo dõi Hà Nội (HAN) → Đà Nẵng (DAD)?',
    });
    expect(within(confirm).getByText(/Lịch sử giá vẫn được giữ/)).toBeInTheDocument();
    await user.click(within(confirm).getByRole('button', { name: 'Dừng theo dõi' }));
    expect(
      await screen.findByText('Đã dừng theo dõi Hà Nội (HAN) → Đà Nẵng (DAD).'),
    ).toBeInTheDocument();
    const stopped = await opened(user, 'Hà Nội (HAN) đến Đà Nẵng (DAD)', 'Đã dừng theo dõi');
    expect(within(stopped).queryByRole('button', { name: 'Dừng hẳn' })).not.toBeInTheDocument();
  });

  it('refuses an edit made on an old version, reloads it, then saves on the new one', async () => {
    const { user, priceWatch, trip } = renderPrices();
    const mine = await opened(user, 'TP.HCM (SGN) đến Đà Nẵng (DAD)');
    // Someone changes the watch elsewhere after the page loaded.
    const page = await priceWatch.list(trip.id, null);
    const stale = page.items.find(
      (item) => item.normalized_query.origin === 'SGN' && item.status === 'ACTIVE',
    );
    if (!stale) throw new Error('missing sample watch');
    await priceWatch.update(stale, { threshold_price: '1450000' });

    await user.click(within(mine).getByRole('button', { name: 'Sửa' }));
    const dialog = await screen.findByRole('dialog', { name: 'Sửa theo dõi giá' });
    const threshold = within(dialog).getByLabelText('Báo khi giá dưới');
    await user.clear(threshold);
    await user.type(threshold, '1400000');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Theo dõi vừa được thay đổi ở nơi khác. Đã tải lại, bạn thử lại nhé.',
    );

    // The list reloads behind the dialog; saving again applies the change to the new version.
    await waitFor(() => expect(screen.getByText(vnd('1.450.000'))).toBeInTheDocument());
    await user.click(within(dialog).getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await screen.findByText('Đã lưu thay đổi.')).toBeInTheDocument();
    expect(
      within(await card('TP.HCM (SGN) đến Đà Nẵng (DAD)')).getByText(vnd('1.400.000')),
    ).toBeInTheDocument();
  });

  it('finds airports by name, swaps cities and submits the selected codes', async () => {
    const { user, priceWatch, trip } = renderPrices();
    await user.click(await screen.findByRole('button', { name: 'Theo dõi chặng mới' }));
    const dialog = await screen.findByRole('dialog', { name: 'Theo dõi chặng mới' });
    const from = within(dialog).getByRole('combobox', { name: 'Sân bay đi' });
    const to = within(dialog).getByRole('combobox', { name: 'Sân bay đến' });
    await user.click(from);
    expect(screen.getByRole('option', { name: /Hà Nội Nội Bài HAN/ })).toBeVisible();
    await user.type(from, 'da nang');
    await user.keyboard('{ArrowDown}{Enter}');
    expect(from).toHaveValue('Đà Nẵng (DAD)');
    await user.type(to, 'sai gon');
    await user.click(screen.getByRole('option', { name: /TP.HCM Tân Sơn Nhất SGN/ }));
    expect(to).toHaveValue('TP.HCM (SGN)');
    await user.click(within(dialog).getByRole('button', { name: 'Đổi chiều chặng bay' }));
    expect(from).toHaveValue('TP.HCM (SGN)');
    expect(to).toHaveValue('Đà Nẵng (DAD)');

    await pickFlightDay(user, dialog, inDays(31));
    await user.type(within(dialog).getByLabelText('Báo khi giá dưới'), '1234000');
    await user.click(within(dialog).getByRole('button', { name: 'Bắt đầu theo dõi' }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    const page = await priceWatch.list(trip.id, null);
    expect(
      page.items.find((item) => item.threshold_price === '1234000')?.normalized_query,
    ).toMatchObject({ origin: 'SGN', destination: 'DAD' });
  });

  it('uses server aliases and the origin time zone and clears errors after corrections', async () => {
    const { user } = renderPrices(
      createMockPriceWatchRepository({
        capabilities: {
          airports: [
            {
              code: 'LHR',
              city: 'London',
              name: 'Heathrow',
              aliases: ['Luân Đôn'],
              timezone: 'Europe/London',
            },
          ],
        },
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Theo dõi chặng mới' }));
    const dialog = await screen.findByRole('dialog', { name: 'Theo dõi chặng mới' });
    const from = within(dialog).getByLabelText('Sân bay đi');
    const to = within(dialog).getByLabelText('Sân bay đến');
    await user.type(from, 'luan don');
    await user.tab();
    expect(from).toHaveValue('London (LHR)');
    await user.click(within(dialog).getByRole('button', { name: 'Đổi giờ' }));
    expect(within(dialog).getByLabelText(/Europe\/London/)).toBeInTheDocument();
    await user.type(to, 'Nội Bài');
    await user.click(within(dialog).getByRole('button', { name: 'Đổi chiều chặng bay' }));
    const time = within(dialog).getByLabelText('Dừng theo dõi lúc (giờ UTC)');
    await user.clear(time);
    await user.tab();
    await user.clear(from);
    await user.type(from, 'Hà Nộ');
    await user.click(within(dialog).getByRole('button', { name: 'Bắt đầu theo dõi' }));
    expect(within(dialog).getByText('Chọn sân bay trong danh sách gợi ý.')).toBeVisible();
    expect(within(dialog).getByText('Nhập giờ dạng HH:mm.')).toBeVisible();
    await user.clear(from);
    await user.type(from, 'ha noi');
    await user.type(time, '22:00');
    await user.tab();
    expect(from).toHaveValue('Hà Nội (HAN)');
    expect(time).toHaveValue('22:00');
    expect(within(dialog).queryByText('Nhập giờ dạng HH:mm.')).toBeNull();
    expect(within(dialog).queryByText('Chọn sân bay trong danh sách gợi ý.')).toBeNull();
  });

  it('is read-only on an archived trip', async () => {
    renderPrices(createMockPriceWatchRepository(), 4);
    expect(
      await screen.findByText(
        'Chuyến đi đã lưu trữ. Bạn vẫn xem được giá nhưng không thay đổi được.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Chuyến đi này không có theo dõi giá nào.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Theo dõi chặng mới' })).not.toBeInTheDocument();
  });
});
