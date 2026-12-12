import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OutfitCard, type OutfitCardProps } from './outfit-card';
import type { DresscodeRepository, OutfitReferenceImage } from './dresscode-types';

const reference: OutfitReferenceImage = {
  url: 'https://images.example.test/outfit.jpg',
  source_url: 'https://example.test/source',
  attribution: 'Nguồn minh họa',
  usage_status: 'REFERENCE_ONLY',
};

const urls = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:outfit');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  URL.createObjectURL = urls.create;
  URL.revokeObjectURL = urls.revoke;
});

const props = (): OutfitCardProps => ({
  name: 'Áo dài',
  selected: false,
  onSelect: vi.fn(),
  repository: {},
  tripId: 'trip',
  version: 1,
});

describe('selectable outfit image cards', () => {
  it('shows a loading placeholder until the reference image loads and resets it for a different image', () => {
    const input = props();
    const view = render(<OutfitCard {...input} referenceImage={reference} />);
    expect(screen.getByText('Đang tải ảnh…')).toBeInTheDocument();
    fireEvent.load(screen.getByRole('img'));
    expect(screen.queryByText('Đang tải ảnh…')).not.toBeInTheDocument();
    view.rerender(<OutfitCard {...input} referenceImage={reference} version={2} />);
    expect(screen.queryByText('Đang tải ảnh…')).not.toBeInTheDocument();
    view.rerender(
      <OutfitCard {...input} referenceImage={{ ...reference, url: `${reference.url}?other` }} />,
    );
    expect(screen.getByText('Đang tải ảnh…')).toBeInTheDocument();
    fireEvent.error(screen.getByRole('img'));
    expect(screen.queryByText('Đang tải ảnh…')).not.toBeInTheDocument();
    expect(screen.getByText('Ảnh tham khảo không còn khả dụng.')).toBeVisible();
  });

  it('shows the exact catalog image without a source caption', () => {
    const input = props();
    render(<OutfitCard {...input} referenceImage={reference} />);
    expect(screen.getByRole('img')).toHaveAttribute('src', reference.url);
    expect(screen.getByRole('img')).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(screen.queryByRole('link', { name: reference.attribution })).not.toBeInTheDocument();
    expect(input.onSelect).not.toHaveBeenCalled();
  });

  it('prefers a private upload and keeps catalog errors as safe placeholders', async () => {
    const media = vi.fn(async () => new Blob(['own'], { type: 'image/png' }));
    const input = { ...props(), repository: { media } };
    const view = render(<OutfitCard {...input} mediaId="own-image" referenceImage={reference} />);
    expect(await screen.findByRole('img')).toHaveAttribute('src', 'blob:outfit');
    view.rerender(<OutfitCard {...input} referenceImage={reference} />);
    const image = screen.getByRole('img');
    expect(image).toHaveAttribute('src', reference.url);
    fireEvent.error(image);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('Ảnh tham khảo không còn khả dụng.')).toBeVisible();
    view.rerender(
      <OutfitCard {...input} referenceImage={{ ...reference, url: `${reference.url}?new` }} />,
    );
    expect(screen.getByRole('img')).toHaveAttribute('src', `${reference.url}?new`);
  });

  it('never renders an unsafe reference image or source URL', () => {
    const unsafe = { ...reference, source_url: 'javascript:alert(1)' };
    render(<OutfitCard {...props()} referenceImage={unsafe} />);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('Chưa có ảnh tham khảo')).toBeVisible();
  });

  it('keeps LINK_ONLY references as source links and never embeds their image URL', () => {
    render(
      <OutfitCard
        {...props()}
        referenceImage={{
          ...reference,
          usage_status: 'LINK_ONLY',
          review_status: 'pending_visual_approval',
          license_url: null,
        }}
      />,
    );
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xem ảnh tham khảo tại nguồn' })).toHaveAttribute(
      'href',
      reference.source_url,
    );
    expect(screen.getByText('Ảnh tham khảo đang chờ duyệt')).toBeVisible();
  });

  it('shows v4 reference credits and review status without treating the picture as an approved outfit', () => {
    render(
      <OutfitCard
        {...props()}
        referenceImage={{
          ...reference,
          review_status: 'pending_visual_approval',
          review_notes: 'Chất liệu chưa được xác minh.',
          license_url: 'https://example.test/license',
        }}
      />,
    );
    expect(screen.getByRole('img')).toHaveAttribute('src', reference.url);
    expect(screen.getByRole('link', { name: reference.attribution })).toHaveAttribute(
      'href',
      reference.source_url,
    );
    expect(screen.getByText('Ảnh tham khảo đang chờ duyệt')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Điều kiện sử dụng ảnh' })).toHaveAttribute(
      'href',
      'https://example.test/license',
    );
  });

  it('supports toggling with a named no-photo placeholder and selected indicator', async () => {
    const input = props();
    const view = render(<OutfitCard {...input} />);
    const card = screen.getByRole('button', { name: 'Áo dài' });
    expect(card).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Chưa có ảnh tham khảo')).toBeVisible();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    await userEvent.setup().click(card);
    expect(input.onSelect).toHaveBeenCalledTimes(1);
    view.rerender(<OutfitCard {...input} selected />);
    expect(card).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Đã chọn')).toBeInTheDocument();
    await userEvent.setup().click(card);
    expect(input.onSelect).toHaveBeenCalledTimes(2);
  });

  it('preserves radio semantics, descriptions and disabled state for the ballot', async () => {
    const input = props();
    render(
      <>
        <p id="rule">Bắt buộc · Màu được hỏi riêng</p>
        <OutfitCard
          {...input}
          selected
          role="radio"
          aria-checked
          aria-label="Áo dài bắt buộc"
          aria-describedby="rule"
          disabled
        />
      </>,
    );
    const card = screen.getByRole('radio', { name: 'Áo dài bắt buộc' });
    expect(card).toHaveAttribute('aria-checked', 'true');
    expect(card).not.toHaveAttribute('aria-pressed');
    expect(card).toHaveAccessibleDescription('Bắt buộc · Màu được hỏi riêng');
    await userEvent.setup().click(card);
    expect(input.onSelect).not.toHaveBeenCalled();
  });

  it('discards a stale private image and revokes each visible blob URL', async () => {
    let first!: (blob: Blob) => void;
    const media = vi
      .fn<NonNullable<DresscodeRepository['media']>>()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            first = resolve;
          }),
      )
      .mockResolvedValue(new Blob(['second'], { type: 'image/png' }));
    const input = { ...props(), repository: { media } };
    const view = render(<OutfitCard {...input} mediaId="first" />);
    await waitFor(() => expect(media).toHaveBeenCalledTimes(1));
    const firstSignal = media.mock.calls[0]?.[2];
    view.rerender(<OutfitCard {...input} mediaId="second" />);
    expect(firstSignal?.aborted).toBe(true);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    await screen.findByRole('img', { name: 'Ảnh tham khảo' });
    await act(async () => {
      first(new Blob(['stale'], { type: 'image/png' }));
    });
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    view.rerender(<OutfitCard {...input} mediaId="second" version={2} />);
    await waitFor(() => expect(media).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalledTimes(2));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:outfit');
    view.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
  });

  it('uses a safe placeholder for failed loads and image decode errors', async () => {
    const media = vi
      .fn<NonNullable<DresscodeRepository['media']>>()
      .mockRejectedValueOnce(new Error('Unavailable'))
      .mockResolvedValue(new Blob(['invalid image'], { type: 'image/png' }));
    const input = { ...props(), repository: { media } };
    const view = render(<OutfitCard {...input} mediaId="missing" />);
    expect(await screen.findByText('Ảnh tham khảo không còn khả dụng.')).toBeVisible();
    view.rerender(<OutfitCard {...input} mediaId="invalid" />);
    const image = await screen.findByRole('img', { name: 'Ảnh tham khảo' });
    fireEvent.error(image);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('Ảnh tham khảo không còn khả dụng.')).toBeVisible();
  });
});
