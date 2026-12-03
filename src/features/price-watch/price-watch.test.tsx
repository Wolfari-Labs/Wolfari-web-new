import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

/** The watch card for a route in a given status (two sample watches share SGN → DAD). */
async function card(route: string, status = 'Đang theo dõi') {
  await screen.findAllByRole('article', { name: route });
  const found = screen
    .getAllByRole('article', { name: route })
    .find((item) => within(item).queryAllByText(status, { selector: 'span' }).length > 0);
  if (!found) throw new Error(`no ${status} card for ${route}`);
  return found;
}

const inDays = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

describe('fare watch tab', () => {
  it('lists the trip watches with their latest fare, status, last check and who may change them', async () => {
    renderPrices();
    expect(await screen.findByRole('heading', { name: 'Theo dõi giá vé' })).toBeInTheDocument();

    const mine = await card('SGN đến DAD');
    expect(within(mine).getByText(vnd('1.390.000'))).toBeInTheDocument();
    expect(within(mine).getByText(vnd('1.500.000'))).toBeInTheDocument();
    expect(within(mine).getByText('Dưới ngưỡng')).toBeInTheDocument();
    expect(within(mine).getByText('Bạn tạo')).toBeInTheDocument();
    expect(within(mine).getByText(/Đã báo .* lúc/)).toBeInTheDocument();
    for (const action of ['Sửa', 'Tạm dừng', 'Dừng'])
      expect(within(mine).getByRole('button', { name: action })).toBeInTheDocument();

    // Made by another member: the trip owner may only stop it.
    const theirs = await card('HAN đến DAD');
    expect(within(theirs).getByText('Thu Hà tạo')).toBeInTheDocument();
    expect(within(theirs).getByText('Kiểm tra bị lỗi')).toBeInTheDocument();
    expect(within(theirs).getByText(/Nguồn giá phản hồi quá lâu/)).toBeInTheDocument();
    expect(within(theirs).getByText('Mã lỗi: PROVIDER_TIMEOUT')).toBeInTheDocument();
    expect(
      within(theirs).getByText(
        'Chỉ Thu Hà mới sửa hoặc tạm dừng được. Bạn là chủ chuyến nên có thể dừng theo dõi.',
      ),
    ).toBeInTheDocument();
    expect(within(theirs).queryByRole('button', { name: 'Sửa' })).not.toBeInTheDocument();
    expect(within(theirs).getByRole('button', { name: 'Dừng' })).toBeInTheDocument();

    const paused = await card('DAD đến SGN', 'Tạm dừng');
    expect(within(paused).getByRole('button', { name: 'Tiếp tục' })).toBeInTheDocument();
    expect(within(paused).getByText('Chưa dưới ngưỡng')).toBeInTheDocument();

    const stopped = await card('SGN đến DAD', 'Đã dừng');
    expect(within(stopped).getByText(/Khứ hồi · 2 người lớn, 1 trẻ em · Thương gia/)).toBeVisible();
    expect(within(stopped).queryByRole('button', { name: 'Dừng' })).not.toBeInTheDocument();
  });

  it('shows the fare history as a chart with a keyboard crosshair and as a table', async () => {
    const { user } = renderPrices();
    const mine = await card('SGN đến DAD');
    await user.click(within(mine).getByRole('button', { name: 'Xem lịch sử giá' }));

    const history = await screen.findByRole('region', { name: 'Lịch sử giá SGN đến DAD' });
    const chart = await within(history).findByRole('slider', {
      name: 'Biểu đồ giá SGN → DAD theo thời gian',
    });
    expect(within(history).getByText('Gồm 84 lần ghi nhận đã tải.')).toBeInTheDocument();
    expect(chart).toHaveAttribute('aria-valuemax', '83');
    chart.focus();
    expect(chart.getAttribute('aria-valuetext')).toMatch(/1\.390\.000\s₫, Dưới ngưỡng$/);
    await user.keyboard('{ArrowLeft}');
    expect(chart).toHaveAttribute('aria-valuenow', '82');
    await user.keyboard('{Home}');
    expect(chart).toHaveAttribute('aria-valuenow', '0');

    await user.click(within(history).getByRole('button', { name: 'Bảng' }));
    const table = within(history).getByRole('table', { name: 'Giá SGN → DAD theo thời gian' });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(85);
    expect(rows[1]).toHaveTextContent(/1\.390\.000\s₫/);
    expect(rows[1]).toHaveTextContent('Dưới ngưỡng');
    expect(within(history).getByRole('region', { name: 'Các lần ghi nhận giá' })).toBeVisible();
    expect(within(history).getAllByText('Kết quả tìm chuyến').length).toBeGreaterThan(0);
  });

  it('builds the create form from the source capabilities and checks it before sending', async () => {
    const { user } = renderPrices();
    await user.click(await screen.findByRole('button', { name: 'Tạo theo dõi' }));
    const dialog = await screen.findByRole('dialog', { name: 'Tạo theo dõi giá' });

    expect(
      within(dialog).getByText(/Google Flights \(qua SearchApi\) so sánh vé một chiều, Phổ thông/),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: 'Một chiều' })).toBeChecked();
    expect(within(dialog).getByRole('radio', { name: 'Khứ hồi' })).toBeDisabled();
    expect(within(dialog).getByRole('radio', { name: 'Phổ thông' })).toBeChecked();
    expect(within(dialog).getByRole('radio', { name: 'Thương gia' })).toBeDisabled();
    expect(within(dialog).getByRole('spinbutton', { name: 'Người lớn' })).toBeDisabled();
    expect(
      within(dialog).getByText('Nguồn giá hiện tại chỉ so sánh giá cho 1 người lớn.'),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Bắt đầu theo dõi' }));
    expect(within(dialog).getAllByText('Nhập mã sân bay gồm 3 chữ cái.')).toHaveLength(2);
    expect(within(dialog).getByText('Chọn một ngày hợp lệ.')).toBeInTheDocument();
    expect(within(dialog).getByText('Nhập số tiền VND lớn hơn 0.')).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText('Sân bay đi'), 'sgn');
    await user.type(within(dialog).getByLabelText('Sân bay đến'), 's-g n');
    await user.click(within(dialog).getByRole('button', { name: 'Bắt đầu theo dõi' }));
    expect(within(dialog).getByText('Sân bay đến phải khác sân bay đi.')).toBeInTheDocument();

    await user.clear(within(dialog).getByLabelText('Sân bay đến'));
    await user.type(within(dialog).getByLabelText('Sân bay đến'), 'PQC');
    await typeDate(user, dialog, 'Ngày bay', inDays(30));
    await user.type(within(dialog).getByLabelText('Báo khi giá dưới (VND)'), '1.200.000');
    expect(within(dialog).getByLabelText('Báo khi giá dưới (VND)')).toHaveValue('1.200.000');
    await user.click(within(dialog).getByRole('button', { name: 'Bắt đầu theo dõi' }));

    expect(await screen.findByText('Đã bắt đầu theo dõi SGN → PQC.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const created = await card('SGN đến PQC');
    expect(within(created).getByText('Chưa có giá')).toBeInTheDocument();
    expect(within(created).getByText(vnd('1.200.000'))).toBeInTheDocument();
  });

  it('offers round trips and more passengers only when the source compares them', async () => {
    const { user } = renderPrices(
      createMockPriceWatchRepository({ capabilities: { provider: 'MOCK_FLIGHT' } }),
    );
    await user.click(await screen.findByRole('button', { name: 'Tạo theo dõi' }));
    const dialog = await screen.findByRole('dialog', { name: 'Tạo theo dõi giá' });
    expect(within(dialog).getByRole('spinbutton', { name: 'Người lớn' })).toBeEnabled();
    await user.click(within(dialog).getByRole('radio', { name: 'Khứ hồi' }));
    await typeDate(user, dialog, 'Ngày bay', inDays(30));
    await typeDate(user, dialog, 'Ngày về', inDays(20));
    await user.click(within(dialog).getByRole('button', { name: 'Bắt đầu theo dõi' }));
    expect(within(dialog).getByText('Ngày về phải từ ngày bay trở đi.')).toBeInTheDocument();
  });

  it('locks new watches while the fare source is not ready, but keeps existing ones usable', async () => {
    renderPrices(createMockPriceWatchRepository({ capabilities: { available: false } }));
    expect(
      await screen.findByText(/Nguồn giá chưa sẵn sàng nên chưa tạo được theo dõi mới/),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tạo theo dõi' })).toBeDisabled();
    const mine = await card('SGN đến DAD');
    expect(within(mine).queryByRole('button', { name: 'Sửa' })).not.toBeInTheDocument();
    expect(within(mine).getByRole('button', { name: 'Tạm dừng' })).toBeInTheDocument();
    expect(
      within(mine).getByText(
        'Nguồn giá của theo dõi này đang tắt, nên chưa sửa hoặc tiếp tục được.',
      ),
    ).toBeInTheDocument();
  });

  it('pauses, resumes and stops watches with the version on screen', async () => {
    const { user } = renderPrices();
    const mine = await card('SGN đến DAD');
    await user.click(within(mine).getByRole('button', { name: 'Tạm dừng' }));
    expect(await screen.findByText('Đã tạm dừng theo dõi SGN → DAD.')).toBeInTheDocument();

    const paused = await card('SGN đến DAD', 'Tạm dừng');
    await user.click(within(paused).getByRole('button', { name: 'Tiếp tục' }));
    expect(await screen.findByText('Đã tiếp tục theo dõi SGN → DAD.')).toBeInTheDocument();
    await card('SGN đến DAD');

    // The trip owner stops a watch another member made, after confirming.
    const theirs = await card('HAN đến DAD');
    await user.click(within(theirs).getByRole('button', { name: 'Dừng' }));
    const confirm = await screen.findByRole('dialog', { name: 'Dừng theo dõi HAN → DAD?' });
    expect(within(confirm).getByText(/Lịch sử giá vẫn được giữ/)).toBeInTheDocument();
    await user.click(within(confirm).getByRole('button', { name: 'Dừng theo dõi' }));
    expect(await screen.findByText('Đã dừng theo dõi HAN → DAD.')).toBeInTheDocument();
    const stopped = await card('HAN đến DAD', 'Đã dừng');
    expect(within(stopped).queryByRole('button', { name: 'Dừng' })).not.toBeInTheDocument();
  });

  it('refuses an edit made on an old version, reloads it, then saves on the new one', async () => {
    const { user, priceWatch, trip } = renderPrices();
    const mine = await card('SGN đến DAD');
    // Someone changes the watch elsewhere after the page loaded.
    const page = await priceWatch.list(trip.id, null);
    const stale = page.items.find(
      (item) => item.normalized_query.origin === 'SGN' && item.status === 'ACTIVE',
    );
    if (!stale) throw new Error('missing sample watch');
    await priceWatch.update(stale, { threshold_price: '1450000' });

    await user.click(within(mine).getByRole('button', { name: 'Sửa' }));
    const dialog = await screen.findByRole('dialog', { name: 'Sửa theo dõi giá' });
    const threshold = within(dialog).getByLabelText('Báo khi giá dưới (VND)');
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
    expect(within(await card('SGN đến DAD')).getByText(vnd('1.400.000'))).toBeInTheDocument();
  });

  it('is read-only on an archived trip', async () => {
    renderPrices(createMockPriceWatchRepository(), 4);
    expect(
      await screen.findByText(
        'Chuyến đi đã lưu trữ. Bạn vẫn xem được giá nhưng không thay đổi được.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Chuyến đi này không có theo dõi giá nào.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tạo theo dõi' })).not.toBeInTheDocument();
  });
});
