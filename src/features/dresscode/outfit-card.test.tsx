import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OutfitCard, type OutfitCardProps } from './outfit-card';
import type { DresscodeRepository } from './dresscode-types';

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
