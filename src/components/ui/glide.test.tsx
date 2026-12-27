import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { Glide } from './glide';

const WIDTH = 80;
const NAMES = ['Tất cả', 'Chưa đọc', 'Lời mời'];

/** jsdom lays nothing out: the buttons stand side by side, each 80 px wide. */
function layOut() {
  vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.parentElement;
  });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const at = NAMES.indexOf(this.textContent);
    return at < 0 ? new DOMRect(0, 0, 400, 40) : new DOMRect(at * WIDTH, 0, WIDTH, 40);
  });
}

function Row({ start }: { start: number | null }) {
  const [chosen, setChosen] = useState(start);
  return (
    <div data-testid="row">
      <Glide />
      {NAMES.map((name, at) => (
        <button key={name} aria-pressed={at === chosen} onClick={() => setChosen(at)}>
          {name}
        </button>
      ))}
    </div>
  );
}

const mark = () => screen.getByTestId('row').querySelector('span')!;

afterEach(() => vi.restoreAllMocks());

it('sits behind the chosen button without sliding in', () => {
  layOut();
  render(<Row start={1} />);
  expect(mark()).toHaveAttribute('data-on');
  expect(mark()).not.toHaveAttribute('data-moving');
  expect(mark().style.width).toBe('80px');
  expect(mark().style.transform).toBe('translate(80px, 0px)');
});

it('slides over to the next chosen button', async () => {
  layOut();
  render(<Row start={0} />);
  await userEvent.click(screen.getByRole('button', { name: 'Lời mời' }));
  await waitFor(() => expect(mark().style.transform).toBe('translate(160px, 0px)'));
  expect(mark()).toHaveAttribute('data-moving');
});

it('stays hidden while nothing is chosen, then appears in place', async () => {
  layOut();
  render(<Row start={null} />);
  expect(mark()).not.toHaveAttribute('data-on');
  await userEvent.click(screen.getByRole('button', { name: 'Chưa đọc' }));
  await waitFor(() => expect(mark()).toHaveAttribute('data-on'));
  expect(mark()).not.toHaveAttribute('data-moving');
});
