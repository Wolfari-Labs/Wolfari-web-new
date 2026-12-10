import { StrictMode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@/i18n';
import { OutfitThumbnail, type OutfitThumbnailProps } from './outfit-thumbnail';
import type { DresscodeRepository, OutfitReferenceImage } from './dresscode-types';

const reference: OutfitReferenceImage = {
  url: 'https://images.example.test/outfit.jpg',
  source_url: 'https://example.test/source',
  attribution: 'Nguồn minh họa',
  usage_status: 'REFERENCE_ONLY',
};
const savedUrls = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
beforeEach(() => {
  let sequence = 0;
  URL.createObjectURL = vi.fn(() => `blob:thumbnail-${++sequence}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  URL.createObjectURL = savedUrls.create;
  URL.revokeObjectURL = savedUrls.revoke;
});
const props = (): OutfitThumbnailProps => ({
  name: 'Áo dài',
  repository: {},
  tripId: 'trip',
  version: 1,
});
function deferredBlob() {
  let complete: ((blob: Blob) => void) | undefined;
  let fail: ((error: Error) => void) | undefined;
  const promise = new Promise<Blob>((resolve, reject) => {
    complete = resolve;
    fail = reject;
  });
  return {
    promise,
    resolve: (blob: Blob) => complete?.(blob),
    reject: (error: Error) => fail?.(error),
  };
}

describe('compact outfit thumbnails', () => {
  it('is decorative and noninteractive inside a complete clickable row', () => {
    render(
      <button type="button">
        <OutfitThumbnail {...props()} referenceImage={reference} />
        <span>Áo dài cho ngày 1</span>
      </button>,
    );
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Áo dài cho ngày 1' })).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByAltText('')).toHaveAttribute('src', reference.url);
    expect(screen.getByAltText('')).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(screen.getByAltText('')).toHaveAttribute('loading', 'lazy');
  });

  it('uses the existing compact surface style and permits caller size overrides', () => {
    const view = render(<OutfitThumbnail {...props()} />);
    const placeholder = screen.getByTitle('Áo dài · Chưa có ảnh tham khảo');
    expect(placeholder).toHaveClass('h-14', 'w-12', 'rounded-xl', 'bg-surface-muted', 'shrink-0');
    expect(placeholder.querySelector('svg')).toBeInTheDocument();
    view.rerender(<OutfitThumbnail {...props()} className="h-16 w-16" />);
    expect(placeholder).toHaveClass('h-16', 'w-16');
    expect(placeholder).not.toHaveClass('h-14', 'w-12');
  });

  it('includes pending review in the localized title without adding a source link', async () => {
    const input = {
      ...props(),
      referenceImage: { ...reference, review_status: 'pending_visual_approval' },
    };
    render(<OutfitThumbnail {...input} />);
    expect(screen.getByTitle('Áo dài · Ảnh tham khảo đang chờ duyệt')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    expect(screen.getByTitle('Áo dài · Reference image awaiting review')).toBeInTheDocument();
  });

  it('keeps LINK_ONLY references as an icon, without embedding or linking the URL', () => {
    render(
      <OutfitThumbnail {...props()} referenceImage={{ ...reference, usage_status: 'LINK_ONLY' }} />,
    );
    expect(screen.queryByAltText('')).not.toBeInTheDocument();
    expect(
      screen.getByTitle('Áo dài · Ảnh tham khảo chỉ có thể xem tại nguồn'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it.each([
    { ...reference, url: 'http://images.example.test/outfit.jpg' },
    { ...reference, url: 'javascript:alert(1)' },
    { ...reference, url: null },
    { ...reference, source_url: 'javascript:alert(1)' },
    { ...reference, source_url: 'http://example.test/source' },
  ])('does not embed an unsafe or incomplete reference: %j', (referenceImage) => {
    render(<OutfitThumbnail {...props()} referenceImage={referenceImage} />);
    expect(screen.queryByAltText('')).not.toBeInTheDocument();
    expect(screen.getByTitle('Áo dài · Chưa có ảnh tham khảo')).toBeInTheDocument();
  });

  it('gives a private upload precedence while loading and after it resolves', async () => {
    const pending = deferredBlob();
    const media = vi.fn<NonNullable<DresscodeRepository['media']>>(() => pending.promise);
    const input = { ...props(), repository: { media } };
    const view = render(
      <OutfitThumbnail {...input} mediaId="private" referenceImage={reference} />,
    );
    expect(screen.queryByAltText('')).not.toBeInTheDocument();
    expect(screen.getByTitle('Áo dài · Đang tải ảnh trang phục')).toBeInTheDocument();
    expect(media).toHaveBeenCalledWith('trip', 'private', expect.any(AbortSignal));
    await act(async () => {
      pending.resolve(new Blob(['private'], { type: 'image/png' }));
    });
    expect(screen.getByAltText('')).toHaveAttribute('src', 'blob:thumbnail-1');
    expect(screen.getByTitle('Áo dài · Ảnh trang phục đã tải lên')).toBeInTheDocument();
    view.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:thumbnail-1');
  });

  it('aborts stale loads, ignores their completion and revokes each allocated URL', async () => {
    const first = deferredBlob();
    const media = vi
      .fn<NonNullable<DresscodeRepository['media']>>()
      .mockImplementationOnce(() => first.promise)
      .mockResolvedValue(new Blob(['current'], { type: 'image/png' }));
    const input = { ...props(), repository: { media } };
    const view = render(<OutfitThumbnail {...input} mediaId="first" />);
    const firstSignal = media.mock.calls[0]?.[2];
    view.rerender(<OutfitThumbnail {...input} mediaId="second" />);
    expect(firstSignal?.aborted).toBe(true);
    expect(screen.queryByAltText('')).not.toBeInTheDocument();
    expect(await screen.findByAltText('')).toHaveAttribute('src', 'blob:thumbnail-1');
    await act(async () => {
      first.resolve(new Blob(['stale'], { type: 'image/png' }));
    });
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    view.rerender(<OutfitThumbnail {...input} mediaId="second" version={2} />);
    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalledTimes(2));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:thumbnail-1');
    view.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:thumbnail-2');
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
  });

  it('does not allocate a URL when an unmounted request completes', async () => {
    const pending = deferredBlob();
    const media = vi.fn<NonNullable<DresscodeRepository['media']>>(() => pending.promise);
    const view = render(<OutfitThumbnail {...props()} repository={{ media }} mediaId="private" />);
    const signal = media.mock.calls[0]?.[2];
    view.unmount();
    expect(signal?.aborted).toBe(true);
    await act(async () => {
      pending.resolve(new Blob(['late'], { type: 'image/png' }));
    });
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  });

  it('allocates and revokes exactly one visible URL under StrictMode effect replay', async () => {
    const media = vi.fn(async () => new Blob(['private'], { type: 'image/png' }));
    const view = render(
      <StrictMode>
        <OutfitThumbnail {...props()} repository={{ media }} mediaId="private" />
      </StrictMode>,
    );
    await screen.findByAltText('');
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    view.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  it('shows a placeholder on private failure and never falls back to the catalog image', async () => {
    const media = vi.fn(async () => {
      throw new Error('Unavailable');
    });
    render(
      <OutfitThumbnail
        {...props()}
        repository={{ media }}
        mediaId="private"
        referenceImage={reference}
      />,
    );
    await screen.findByTitle('Áo dài · Ảnh tham khảo không còn khả dụng.');
    expect(screen.queryByAltText('')).not.toBeInTheDocument();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('replaces decode failures with an icon and recovers for a new reference', () => {
    const input = props();
    const view = render(<OutfitThumbnail {...input} referenceImage={reference} />);
    fireEvent.error(screen.getByAltText(''));
    expect(screen.queryByAltText('')).not.toBeInTheDocument();
    expect(screen.getByTitle('Áo dài · Ảnh tham khảo không còn khả dụng.')).toBeInTheDocument();
    view.rerender(
      <OutfitThumbnail {...input} referenceImage={{ ...reference, url: `${reference.url}?new` }} />,
    );
    expect(screen.getByAltText('')).toHaveAttribute('src', `${reference.url}?new`);
  });

  it('releases a private Blob URL on decode failure without double revocation on unmount', async () => {
    const media = vi.fn(async () => new Blob(['invalid image'], { type: 'image/png' }));
    const view = render(
      <OutfitThumbnail
        {...props()}
        repository={{ media }}
        mediaId="private"
        referenceImage={reference}
      />,
    );
    fireEvent.error(await screen.findByAltText(''));
    expect(screen.queryByAltText('')).not.toBeInTheDocument();
    expect(screen.getByTitle('Áo dài · Ảnh tham khảo không còn khả dụng.')).toBeInTheDocument();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:thumbnail-1');
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
    view.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  it('keeps Free choice as an icon without fetching or displaying either image source', () => {
    const media = vi.fn(async () => new Blob(['private']));
    render(
      <OutfitThumbnail
        {...props()}
        repository={{ media }}
        free
        mediaId="private"
        referenceImage={reference}
      />,
    );
    expect(media).not.toHaveBeenCalled();
    expect(screen.queryByAltText('')).not.toBeInTheDocument();
    expect(screen.getByTitle('Áo dài · Tự do')).toBeInTheDocument();
  });
});
