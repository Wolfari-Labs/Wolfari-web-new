import { useEffect, useRef, type RefObject } from 'react';
import { createPortal } from 'react-dom';

/**
 * The name of an icon in a folded menu, beside it while it is pointed at or focused. One label
 * serves the whole menu and slides from icon to icon. Items name themselves with `data-tip`.
 */
export function NavTip({ nav }: { nav: RefObject<HTMLElement | null> }) {
  const label = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const menu = nav.current;
    const tip = label.current;
    if (!menu || !tip) return;
    const hide = () => tip.removeAttribute('data-on');
    const show = (target: EventTarget | null) => {
      const item = target instanceof Element ? target.closest<HTMLElement>('[data-tip]') : null;
      if (!item) return hide();
      const { right, top, height } = item.getBoundingClientRect();
      tip.textContent = item.dataset.tip ?? '';
      // It appears in place, and only slides while it is already showing.
      tip.toggleAttribute('data-slides', tip.hasAttribute('data-on'));
      tip.style.translate = `${right + 14}px calc(${top + height / 2}px - 50%)`;
      tip.setAttribute('data-on', '');
    };
    const point = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') show(event.target);
    };
    const focus = (event: FocusEvent) => {
      if (event.target instanceof Element && event.target.matches(':focus-visible'))
        show(event.target);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hide();
    };
    menu.addEventListener('pointerover', point);
    menu.addEventListener('pointerleave', hide);
    menu.addEventListener('focusin', focus);
    menu.addEventListener('focusout', hide);
    menu.addEventListener('keydown', key);
    menu.addEventListener('scroll', hide, true);
    return () => {
      menu.removeEventListener('pointerover', point);
      menu.removeEventListener('pointerleave', hide);
      menu.removeEventListener('focusin', focus);
      menu.removeEventListener('focusout', hide);
      menu.removeEventListener('keydown', key);
      menu.removeEventListener('scroll', hide, true);
    };
  }, [nav]);

  return createPortal(
    <span
      ref={label}
      aria-hidden="true"
      className="pointer-events-none fixed top-0 left-0 z-40 hidden rounded-lg bg-ink px-2.5 py-1.5 text-xs font-bold whitespace-nowrap text-surface opacity-0 shadow-pop transition-opacity duration-150 data-on:opacity-100 data-slides:transition-[opacity,translate] data-slides:ease-out motion-reduce:transition-none lg:block"
    />,
    document.body,
  );
}
