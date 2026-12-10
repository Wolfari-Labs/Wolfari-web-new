import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MediaPicker, ReferenceGallery } from './reference-media';
import type { DresscodeRepository } from './dresscode-types';

const urls = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
beforeEach(() => {
  let nextUrl = 0;
  URL.createObjectURL = vi.fn(() => `blob:reference-${++nextUrl}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  URL.createObjectURL = urls.create;
  URL.revokeObjectURL = urls.revoke;
  vi.restoreAllMocks();
});

function repository(overrides: Partial<DresscodeRepository> = {}): DresscodeRepository {
  let nextUpload = 0;
  return {
    get: vi.fn(async () => {
      throw Error('Not used');
    }),
    preview: vi.fn(async () => ({
      affected_activity_ids: [],
      requires_revote_attributes: [],
      warnings: [],
      plan_version: 1,
    })),
    execute: vi.fn(async () => ({ plan_version: 1 })),
    uploadMedia: vi.fn(async () => ({
      image_id: `image-${++nextUpload}`,
      media_id: `media-${nextUpload}`,
      mime_type: 'image/png',
      size_bytes: 4,
    })),
    media: vi.fn(async () => new Blob(['image'], { type: 'image/png' })),
    ...overrides,
  };
}

function ControlledPicker({
  source,
  initialIds = [],
  disabled = false,
  onChange,
  onBusy,
}: {
  source: DresscodeRepository;
  initialIds?: string[];
  disabled?: boolean;
  onChange?: (ids: string[]) => void;
  onBusy?: (busy: boolean) => void;
}) {
  const [ids, setIds] = useState(initialIds);
  return (
    <MediaPicker
      repository={source}
      tripId="trip"
      mediaIds={ids}
      version={1}
      disabled={disabled}
      onChange={(next) => {
        setIds(next);
        onChange?.(next);
      }}
      onBusy={onBusy}
    />
  );
}

describe('single reference image upload', () => {
  it('replaces upload with an image and corner remove action, then restores upload for a replacement', async () => {
    const user = userEvent.setup();
    const source = repository();
    const changed = vi.fn();
    const view = render(<ControlledPicker source={source} onChange={changed} />);
    const file = new File(['image'], 'outfit.png', { type: 'image/png' });
    expect(screen.getByLabelText('Thêm ảnh')).not.toHaveAttribute('multiple');
    await user.upload(screen.getByLabelText('Thêm ảnh'), file);
    expect(await screen.findByRole('img', { name: 'Ảnh tham khảo' })).toHaveAttribute(
      'src',
      'blob:reference-1',
    );
    expect(screen.queryByLabelText('Thêm ảnh')).not.toBeInTheDocument();
    expect(screen.queryByText('Thêm ảnh', { exact: true })).not.toBeInTheDocument();
    const remove = screen.getByRole('button', { name: 'Bỏ ảnh' });
    expect(remove).not.toHaveTextContent('Bỏ ảnh');
    expect(remove.closest('a')).toBeNull();
    await user.click(remove);
    expect(changed).toHaveBeenLastCalledWith([]);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Bỏ ảnh' })).not.toBeInTheDocument();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:reference-1');
    await user.upload(screen.getByLabelText('Thêm ảnh'), file);
    expect(await screen.findByRole('img')).toHaveAttribute('src', 'blob:reference-2');
    expect(source.uploadMedia).toHaveBeenCalledTimes(2);
    expect(changed).toHaveBeenLastCalledWith(['media-2']);
    view.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:reference-2');
  });

  it('keeps the corner action disabled while the picker is disabled and allows removal after unlocking', async () => {
    const source = repository();
    const changed = vi.fn();
    const user = userEvent.setup();
    const view = render(
      <ControlledPicker source={source} initialIds={['saved']} disabled onChange={changed} />,
    );
    const remove = screen.getByRole('button', { name: 'Bỏ ảnh' });
    expect(remove).toBeDisabled();
    expect(screen.queryByLabelText('Thêm ảnh')).not.toBeInTheDocument();
    await user.click(remove);
    expect(changed).not.toHaveBeenCalled();
    view.rerender(<ControlledPicker source={source} initialIds={['saved']} onChange={changed} />);
    await user.click(screen.getByRole('button', { name: 'Bỏ ảnh' }));
    expect(changed).toHaveBeenCalledWith([]);
    expect(screen.getByLabelText('Thêm ảnh')).toBeEnabled();
  });

  it('keeps upload available after a failure, prevents concurrent uploads and retries the same file', async () => {
    let rejectUpload!: (error: Error) => void;
    const uploadMedia = vi
      .fn<NonNullable<DresscodeRepository['uploadMedia']>>()
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectUpload = reject;
          }),
      )
      .mockResolvedValue({
        image_id: 'image',
        media_id: 'uploaded',
        mime_type: 'image/png',
        size_bytes: 5,
      });
    const source = repository({ uploadMedia });
    const onBusy = vi.fn();
    const user = userEvent.setup();
    render(<ControlledPicker source={source} onBusy={onBusy} />);
    const file = new File(['image'], 'outfit.png', { type: 'image/png' });
    await user.upload(screen.getByLabelText('Thêm ảnh'), file);
    expect(screen.getByLabelText('Thêm ảnh')).toBeDisabled();
    expect(onBusy).toHaveBeenLastCalledWith(true);
    await user.upload(screen.getByLabelText('Thêm ảnh'), file);
    expect(uploadMedia).toHaveBeenCalledTimes(1);
    await act(async () => rejectUpload(Error('Offline')));
    expect(await screen.findByRole('alert')).toHaveTextContent('Chưa tải lên được ảnh');
    expect(screen.getByLabelText('Thêm ảnh')).toBeEnabled();
    expect(onBusy).toHaveBeenLastCalledWith(false);
    await user.upload(screen.getByLabelText('Thêm ảnh'), file);
    await screen.findByRole('img');
    expect(uploadMedia).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Thêm ảnh')).not.toBeInTheDocument();
  });

  it('rejects unsupported, oversized and multiple files before uploading', async () => {
    const source = repository();
    render(<ControlledPicker source={source} />);
    const png = new File(['image'], 'outfit.png', { type: 'image/png' });
    for (const files of [
      [new File(['image'], 'animation.gif', { type: 'image/gif' })],
      [new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'large.jpg', { type: 'image/jpeg' })],
      [png, png],
    ]) {
      fireEvent.change(screen.getByLabelText('Thêm ảnh'), { target: { files } });
      expect(screen.getByRole('alert')).toHaveTextContent('Chọn 1 ảnh JPEG/PNG tối đa 2 MiB');
      expect(source.uploadMedia).not.toHaveBeenCalled();
      expect(screen.getByLabelText('Thêm ảnh')).toBeEnabled();
    }
  });

  it('allows removing an unavailable saved preview so another image can be uploaded', async () => {
    const user = userEvent.setup();
    const source = repository({ media: vi.fn(async () => Promise.reject(Error('Unavailable'))) });
    render(<ControlledPicker source={source} initialIds={['missing']} />);
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Ảnh tham khảo không còn khả dụng.',
    );
    expect(screen.queryByLabelText('Thêm ảnh')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Bỏ ảnh' }));
    expect(screen.getByLabelText('Thêm ảnh')).toBeEnabled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('preserves read-only image moderation without exposing an editable remove action', async () => {
    const source = repository();
    const onCommand = vi.fn(async () => {});
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue('Ảnh không phù hợp');
    const user = userEvent.setup();
    render(
      <ReferenceGallery
        repository={source}
        tripId="trip"
        mediaIds={['saved']}
        version={1}
        owner
        onCommand={onCommand}
      />,
    );
    await screen.findByRole('img');
    expect(screen.queryByRole('button', { name: 'Bỏ ảnh' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Báo cáo ảnh' }));
    await waitFor(() =>
      expect(onCommand).toHaveBeenCalledWith({
        kind: 'media-report',
        media_id: 'saved',
        reason: 'Ảnh không phù hợp',
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Ẩn ảnh không phù hợp' }));
    await waitFor(() =>
      expect(onCommand).toHaveBeenCalledWith({
        kind: 'media-hide',
        media_id: 'saved',
        reason: 'Ảnh không phù hợp',
      }),
    );
    expect(prompt).toHaveBeenCalledTimes(2);
  });
});
