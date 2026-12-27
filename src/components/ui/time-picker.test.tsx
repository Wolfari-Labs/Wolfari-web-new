import { useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '@/i18n';
import { TimePicker } from './time-picker';

const ROW = 44;

function setup(props: Partial<Parameters<typeof TimePicker>[0]> = {}) {
  const onChange = vi.fn();
  const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
  function Example() {
    const [value, setValue] = useState(props.value ?? '');
    return (
      <form onSubmit={onSubmit}>
        <label htmlFor="from">Từ</label>
        <TimePicker
          {...props}
          id="from"
          value={value}
          onChange={(clock) => {
            onChange(clock);
            setValue(clock);
          }}
        />
        <button type="submit">Lưu</button>
      </form>
    );
  }
  render(<Example />);
  return { user: userEvent.setup(), onChange, onSubmit, box: screen.getByLabelText('Từ') };
}
const wheels = () => screen.getByRole('dialog', { name: 'Chọn giờ' });
const closed = () =>
  waitFor(() => expect(screen.queryByRole('dialog', { name: 'Chọn giờ' })).toBeNull());
const reel = (name: string) => within(wheels()).getByRole('listbox', { name });
const number = (name: string, value: string) =>
  within(reel(name)).getByRole('option', { name: value });

afterEach(() => {
  vi.useRealTimers();
});

describe('TimePicker', () => {
  it('stands on the suggested time and takes it only with "Done"', async () => {
    const { user, box, onChange } = setup({ suggest: '16:00' });
    await user.click(box);
    expect(number('Giờ', '16')).toHaveAttribute('aria-selected', 'true');
    expect(within(wheels()).getByText('Buổi chiều')).toBeInTheDocument();
    expect(box).toHaveValue('');
    await user.keyboard('{Escape}');
    await closed();
    expect(box).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
    await user.click(box);
    await user.click(within(wheels()).getByRole('button', { name: 'Xong' }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith('16:00');
    await closed();
    expect(box).toHaveFocus();
  });

  it('picks by pressing a number and with the arrow keys', async () => {
    const { user, box } = setup({ value: '09:30' });
    await user.click(box);
    await user.click(number('Giờ', '11'));
    expect(box).toHaveValue('11:30');
    await user.click(number('Phút', '45'));
    expect(box).toHaveValue('11:45');
    reel('Giờ').focus();
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(box).toHaveValue('13:45');
    await user.keyboard('{Home}');
    expect(box).toHaveValue('00:45');
    await user.keyboard('{ArrowUp}');
    expect(box).toHaveValue('00:45');
    await user.keyboard('{Enter}');
    await closed();
    expect(box).toHaveFocus();
  });

  it('picks where a wheel turned by hand comes to rest, not where it follows the typing', async () => {
    const { user, box, onChange } = setup({ value: '09:30' });
    await user.click(box);
    const hours = reel('Giờ');
    await waitFor(() => expect(hours.scrollTop).toBe(9 * ROW));
    fireEvent.scroll(hours);
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.wheel(hours);
    hours.scrollTop = 14 * ROW + 3;
    fireEvent.scroll(hours);
    await waitFor(() => expect(box).toHaveValue('14:30'));
    expect(onChange).toHaveBeenCalledTimes(1);

    // A busy page: the wheel moves only after the wait for it is over.
    await waitFor(() => expect(hours.scrollTop).toBe(14 * ROW));
    fireEvent.wheel(hours);
    await new Promise((resolve) => setTimeout(resolve, 150));
    hours.scrollTop = 16 * ROW;
    fireEvent.scroll(hours);
    await waitFor(() => expect(box).toHaveValue('16:30'));
  });

  it('takes a wheel that is still turning when "Done" is pressed', async () => {
    const { user, box } = setup({ value: '09:30' });
    await user.click(box);
    const minutes = reel('Phút');
    fireEvent.wheel(minutes);
    minutes.scrollTop = 2 * ROW;
    fireEvent.click(within(wheels()).getByRole('button', { name: 'Xong' }));
    expect(box).toHaveValue('09:10');
  });

  it('reads what is typed and keeps the exact minute while the hour changes', async () => {
    const { user, box } = setup({ value: '09:30' });
    await user.clear(box);
    await user.type(box, '9h33');
    expect(box).toHaveValue('9h33');
    expect(number('Phút', '33')).toHaveAttribute('aria-selected', 'true');
    await user.click(number('Giờ', '10'));
    expect(box).toHaveValue('10:33');
    await user.click(number('Phút', '35'));
    expect(within(reel('Phút')).queryByRole('option', { name: '33' })).toBeNull();
    expect(box).toHaveValue('10:35');
  });

  it('steps by five minutes from the box, by an hour with Shift', async () => {
    const { user, box } = setup({ value: '09:33' });
    await user.click(box);
    await user.keyboard('{ArrowUp}');
    expect(box).toHaveValue('09:35');
    await user.keyboard('{ArrowDown}');
    expect(box).toHaveValue('09:30');
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}');
    expect(box).toHaveValue('08:30');
  });

  it('drops text that is not a time, and clears when left empty', async () => {
    const { user, box, onChange } = setup({ value: '09:30' });
    await user.clear(box);
    await user.type(box, 'abc');
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(box).toHaveValue('09:30');
    expect(onChange).not.toHaveBeenCalled();
    await user.clear(box);
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith('');
    expect(box).toHaveValue('');
  });

  it('clears with its button, unless the time is needed', async () => {
    const { user, box } = setup({ value: '09:30' });
    await user.click(box);
    await user.click(within(wheels()).getByRole('button', { name: 'Bỏ giờ' }));
    expect(box).toHaveValue('');
    await closed();
  });
  it('offers no way to clear a time that is needed', async () => {
    const { user, box } = setup({ value: '09:30', clearable: false });
    await user.click(box);
    expect(within(wheels()).queryByRole('button', { name: 'Bỏ giờ' })).toBeNull();
  });

  it('hands over the chosen time, and Enter submits the form only when closed', async () => {
    const onDone = vi.fn();
    const { user, box, onSubmit } = setup({ value: '09:30', onDone });
    await user.click(box);
    await user.keyboard('{Enter}');
    expect(onDone).toHaveBeenCalledExactlyOnceWith('09:30');
    expect(onSubmit).not.toHaveBeenCalled();
    await closed();
    await user.keyboard('{Enter}');
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('closes when the focus goes elsewhere', async () => {
    const { user, box } = setup({ value: '09:30', note: 'Trùng “Ăn trưa”', warn: true });
    await user.tab();
    expect(box).toHaveFocus();
    expect(within(wheels()).getByText('Trùng “Ăn trưa”')).toHaveClass('text-warning');
    await user.click(screen.getByRole('button', { name: 'Lưu' }));
    await closed();
  });
});
