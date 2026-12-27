import { useRef, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import styles from './day-view.module.css';
import { listWidth } from './split-width';

/** The narrowest list, and the least the map can do with. */
const LIST_LEAST = 480;
const MAP_LEAST = 280;
const STEP = 24;
/**
 * The line between the list and the map. Drag it (or use the arrow keys) to share the width;
 * pushed all the way to the right it puts the map away, and a double click evens things out. What
 * is kept is a share of the room, so the two stay in proportion on another screen.
 */
export function Split({
  panel,
  share,
  onChange,
  onHide,
}: {
  /** The list: its `--side` follows the pointer, so the page is not redrawn on every move. */
  panel: RefObject<HTMLElement | null>;
  /** The list's part of the room, 0 to 1; null while nobody has moved the line. */
  share: number | null;
  onChange: (share: number | null) => void;
  onHide: () => void;
}) {
  const { t } = useTranslation();
  const drag = useRef<{ x: number; from: number; width: number } | null>(null);
  const whole = () => panel.current?.parentElement?.clientWidth ?? 0;
  const room = () => whole() - MAP_LEAST;
  const within = (width: number) => Math.round(Math.max(LIST_LEAST, Math.min(room(), width)));
  const show = (width: string) => panel.current?.style.setProperty('--side', width);
  const keep = (width: number) => {
    if (whole() > 0) onChange(within(width) / whole());
  };

  function down(event: PointerEvent<HTMLElement>) {
    if (event.button > 0) return;
    event.preventDefault();
    const from = panel.current?.offsetWidth ?? LIST_LEAST;
    drag.current = { x: event.clientX, from, width: from };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.dataset.held = '';
  }
  function move(event: PointerEvent<HTMLElement>) {
    if (!drag.current) return;
    drag.current.width = drag.current.from + event.clientX - drag.current.x;
    show(`${within(drag.current.width)}px`);
  }
  function up(event: PointerEvent<HTMLElement>) {
    const last = drag.current;
    drag.current = null;
    delete event.currentTarget.dataset.held;
    if (!last || last.width === last.from) return;
    show(listWidth(share));
    if (event.type === 'pointercancel') return;
    if (last.width > room() + MAP_LEAST / 2) onHide();
    else keep(last.width);
  }
  function keys(event: KeyboardEvent) {
    const width = within(panel.current?.offsetWidth ?? LIST_LEAST);
    if (event.key === 'ArrowLeft') keep(width - STEP);
    else if (event.key === 'ArrowRight' && width >= room()) onHide();
    else if (event.key === 'ArrowRight') keep(width + STEP);
    else if (event.key === 'Home') keep(LIST_LEAST);
    else return;
    event.preventDefault();
  }

  return (
    // A focusable separator is a widget (WAI-ARIA window splitter), which the rules below miss.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      role="separator"
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={t('dayView.split')}
      aria-valuenow={Math.round((share ?? 0.5) * 100)}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onDoubleClick={() => onChange(null)}
      onKeyDown={keys}
      className={styles.split}
    />
  );
}
