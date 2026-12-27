import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import '@/i18n';
import { INVITE_CODE, type CodeKind } from '@/lib/code-entry';
import { CodeField, type CodeFault, type CodeSpin } from './code-field';

function Form({
  kind = INVITE_CODE,
  start = '',
  fault,
  spin,
}: {
  kind?: CodeKind;
  start?: string;
  fault?: CodeFault;
  spin?: CodeSpin;
}) {
  const [code, setCode] = useState(start);
  return (
    <form>
      <CodeField
        label="Mã mời"
        kind={kind}
        value={code}
        onChange={setCode}
        hint="Gõ 8 ký tự"
        fault={fault}
        spin={spin}
      />
      <button type="submit">Tiếp tục</button>
    </form>
  );
}

const field = () => screen.getByLabelText<HTMLInputElement>('Mã mời');
const cursor = () => [field().selectionStart, field().selectionEnd];

describe('CodeField', () => {
  it('reads letters the way the server does and leaves out what no code has', async () => {
    const user = userEvent.setup();
    render(<Form />);
    await user.type(field(), 'ho-1l 9zzzz');
    expect(field()).toHaveValue('H0119ZZZ');
  });

  it('moves from cell to cell, replaces the one it is on and deletes backwards', async () => {
    const user = userEvent.setup();
    render(<Form start="ABCDEFGH" />);
    field().focus();
    await user.keyboard('{Home}');
    expect(cursor()).toEqual([0, 1]);
    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(cursor()).toEqual([2, 3]);
    await user.keyboard('9');
    expect(field()).toHaveValue('AB9DEFGH');
    // On to the next cell; a sign no code has must not wipe it out.
    expect(cursor()).toEqual([3, 4]);
    await user.keyboard('-');
    expect(field()).toHaveValue('AB9DEFGH');
    expect(cursor()).toEqual([3, 4]);
    await user.keyboard('{Backspace}');
    expect(field()).toHaveValue('AB9EFGH');
    expect(cursor()).toEqual([2, 3]);
  });

  it('finds the code in a pasted message, and says so when there is none', async () => {
    const user = userEvent.setup();
    render(<Form />);
    field().focus();
    await user.paste('Vào chuyến nhé, mã là k7pq-4m2x, trước tối nay');
    expect(field()).toHaveValue('K7PQ4M2X');
    expect(screen.getByRole('status')).toHaveTextContent('Đã dán mã.');

    await user.paste('Tối nay mình gửi mã sau nhé');
    expect(field()).toHaveValue('K7PQ4M2X');
    expect(screen.getByRole('status')).toHaveTextContent('Chưa thấy mã 8 ký tự');
  });

  it('pastes with the button, or explains how when the browser does not allow it', async () => {
    const user = userEvent.setup();
    render(<Form />);
    await navigator.clipboard.writeText('https://wolfari.app/invitations#code=K7PQ-4M2X');
    await user.click(screen.getByRole('button', { name: /Dán mã/ }));
    await waitFor(() => expect(field()).toHaveValue('K7PQ4M2X'));
    expect(screen.getByRole('button', { name: 'Tiếp tục' })).toHaveFocus();

    vi.spyOn(navigator.clipboard, 'readText').mockRejectedValueOnce(new Error('blocked'));
    await user.click(screen.getByRole('button', { name: /Đã dán/ }));
    expect(await screen.findByText(/\+ V để dán/)).toBeInTheDocument();
    expect(field()).toHaveFocus();
  });

  it('points to the cell that needs another look', () => {
    const { rerender } = render(<Form start="ABC" />);
    expect(field()).toHaveAccessibleDescription('Gõ 8 ký tự');
    rerender(<Form start="ABC" fault={{ text: 'Còn thiếu 5 ký tự', at: 3 }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Còn thiếu 5 ký tự');
    expect(field()).toBeInvalid();
    expect(field()).toHaveFocus();
    expect(cursor()).toEqual([3, 3]);
  });

  it('keeps turning until there is an answer, then stops on the code', async () => {
    const onEnd = vi.fn();
    const { rerender, container } = render(
      <Form start="ABCDEFGH" spin={{ waiting: true, onEnd }} />,
    );
    const cells = () =>
      [...container.querySelectorAll('[data-cell]')].map((cell) => cell.textContent).join('');
    await waitFor(() => expect(cells()).not.toBe('ABCDEFGH'));
    expect(field()).toHaveAttribute('readonly');
    fireEvent.keyDown(field(), { key: 'Backspace' });
    expect(field()).toHaveValue('ABCDEFGH');
    expect(onEnd).not.toHaveBeenCalled();
    rerender(<Form start="ABCDEFGH" spin={{ waiting: false, onEnd }} />);
    await waitFor(() => expect(onEnd).toHaveBeenCalledOnce());
    expect(cells()).toBe('ABCDEFGH');
  });
});
