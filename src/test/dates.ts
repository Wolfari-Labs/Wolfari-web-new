import { within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';

/** Types a day (YYYY-MM-DD) into a date picker through its keyboard mode. */
export async function typeDate(user: UserEvent, scope: HTMLElement, label: string, day: string) {
  const field = label.toLocaleLowerCase('vi-VN');
  const toggle = within(scope).queryByRole('button', { name: `Gõ ${field} bằng bàn phím` });
  if (toggle) await user.click(toggle);
  const input = within(scope).getByLabelText(label);
  await user.clear(input);
  await user.type(input, `${day.split('-').reverse().join('/')}{Enter}`);
}
