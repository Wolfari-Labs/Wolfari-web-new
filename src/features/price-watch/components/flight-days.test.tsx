import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import '@/i18n';
import { FlightDays } from './flight-days';

const trip = { first: '2027-01-05', last: '2027-01-08' };

function Field({ start = '', min = '2026-12-25', oneWay = true, error = '' }) {
  const [day, setDay] = useState(start);
  return (
    <>
      <FlightDays
        label="Ngày bay"
        value={day}
        onChange={setDay}
        min={min}
        trip={trip}
        oneWay={oneWay}
        error={error || undefined}
      />
      <output>{day}</output>
    </>
  );
}
const day = (name: RegExp) => screen.getByRole('button', { name });

describe('flight day field', () => {
  it('offers the first and last day of the trip and says how far any other day is', async () => {
    const user = userEvent.setup();
    render(<Field start="2027-01-05" />);
    expect(screen.getByText('Đúng ngày đi của chuyến')).toBeInTheDocument();
    expect(day(/^Ngày đi, 5\/1$/)).toHaveAttribute('aria-pressed', 'true');

    await user.click(day(/^Ngày về, 8\/1$/));
    expect(screen.getByRole('status')).toHaveTextContent('2027-01-08');
    expect(screen.getByText('Đúng ngày về của chuyến')).toBeInTheDocument();
    expect(screen.getByText('Thứ Sáu, 8 thg 1')).toBeInTheDocument();

    await user.click(day(/, 3 tháng 1/));
    expect(screen.getByText('Sớm hơn ngày đi 2 ngày')).toBeInTheDocument();
    await user.keyboard('{ArrowRight}{Enter}');
    expect(screen.getByRole('status')).toHaveTextContent('2027-01-04');
  });

  it('opens the month at the chosen day and moves the row there', async () => {
    const user = userEvent.setup();
    render(<Field start="2027-01-05" />);
    await user.click(day(/^Cả tháng$/));
    const month = screen.getByRole('grid', { name: /tháng 1 năm 2027/i });
    expect(within(month).getByRole('button', { name: /, 5 tháng 1/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(day(/^Tháng sau$/));
    await user.click(day(/^Tháng sau$/));
    await user.click(day(/, 20 tháng 3/));
    expect(screen.getByRole('status')).toHaveTextContent('2027-03-20');
    await user.click(day(/^Cả tháng$/));
    expect(day(/, 20 tháng 3/)).toHaveAttribute('aria-pressed', 'true');
    // The shortcuts bring the row back to the trip.
    await user.click(day(/^Ngày đi, 5\/1$/));
    expect(day(/, 5 tháng 1,/)).toHaveAttribute('aria-pressed', 'true');
  });

  it('hides shortcuts that do not apply and marks a missing day', () => {
    const { rerender } = render(<Field oneWay={false} error="Chọn một ngày hợp lệ." />);
    expect(screen.queryByRole('button', { name: /^Ngày về/ })).not.toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Ngày bay' })).toHaveAccessibleDescription(
      'Chọn một ngày hợp lệ.',
    );
    expect(day(/, 5 tháng 1,/)).toHaveAttribute('aria-invalid', 'true');
    rerender(<Field min="2027-02-01" />);
    expect(screen.queryByRole('button', { name: /^Ngày (đi|về)/ })).not.toBeInTheDocument();
  });
});
