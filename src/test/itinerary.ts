import { screen, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';

/** The closest `selector` around an element that the test expects to be inside one. */
function around(element: HTMLElement, selector: string) {
  const found = element.closest<HTMLElement>(selector);
  if (!found) throw new Error(`Not inside ${selector}: ${element.outerHTML}`);
  return found;
}

/** Opens an activity in the itinerary's day view and returns its row. */
export async function openActivity(user: UserEvent, title: string) {
  const name = await screen.findByText(title, { selector: '[data-face] *' });
  const face = around(name, '[data-face]');
  if (face.getAttribute('aria-expanded') !== 'true') await user.click(face);
  return around(face, 'li');
}

const inRows = (part: string) =>
  [...document.querySelectorAll('[data-row]')].map((row) =>
    row.querySelector(`[data-face] [class*="${part}"]`)?.textContent?.trim(),
  );

/** The activities on screen, in order. */
export const activityTitles = () => inRows('_title');

/** When each activity on screen starts, or how it says that it has no time. */
export const activityStarts = () => inRows('_start');

/** The undo button of the message that says `text` (messages from earlier may still be there). */
export async function undoFor(text: string | RegExp) {
  const message = await screen.findByText(text);
  return within(around(message, 'li')).getByRole('button', { name: 'Hoàn tác' });
}
