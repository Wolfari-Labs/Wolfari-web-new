import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { outfitDisplayName } from './dresscode-model';
import { OutfitLibraryDialog } from './outfit-library-dialog';
import type { DresscodeRepository, OutfitSuggestion } from './dresscode-types';

describe('outfit library search', () => {
  it('finds the Vietnamese display name and canonical name while keeping the picked outfit intact', async () => {
    const outfit: OutfitSuggestion = {
      id: 'linen_casual',
      name: 'Linen Casual',
      accepted_variants: ['Linen nhẹ'],
    };
    const repository: DresscodeRepository = {
      get: vi.fn(),
      execute: vi.fn(),
      preview: vi.fn(),
    };
    const onPick = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(
      <OutfitLibraryDialog
        outfits={[outfit, { id: 'royalty', name: 'European Royalty' }]}
        selectedNames={new Set(['linen casual'])}
        repository={repository}
        tripId="trip"
        version={1}
        onPick={onPick}
        onClose={onClose}
      />,
    );
    const dialog = within(screen.getByRole('dialog', { name: 'Thư viện kiểu trang phục' }));
    const search = dialog.getByRole('textbox', { name: 'Tìm kiểu trang phục' });
    const displayName = outfitDisplayName(outfit.name);
    const searchName = displayName.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd');
    await user.type(search, searchName);
    const result = dialog.getByRole('button', { name: displayName });
    expect(result).toHaveAttribute('aria-pressed', 'true');
    expect(
      dialog.queryByRole('button', { name: outfitDisplayName('European Royalty') }),
    ).not.toBeInTheDocument();
    await user.clear(search);
    await user.type(search, 'Linen Casual');
    await user.click(dialog.getByRole('button', { name: displayName }));
    const preview = within(screen.getByRole('dialog', { name: 'Chi tiết mẫu trang phục' }));
    expect(preview.getByRole('heading', { name: displayName })).toBeVisible();
    expect(onPick).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    await user.click(preview.getByRole('button', { name: 'Dùng mẫu này' }));
    expect(onPick).toHaveBeenCalledExactlyOnceWith(outfit);
    expect(onClose).toHaveBeenCalledExactlyOnceWith();
    expect(outfit.name).toBe('Linen Casual');
  });
});
