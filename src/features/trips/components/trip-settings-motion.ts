import styles from './trip-settings-motion.module.css';

/** Which way the menu is walked: to a later section or back to an earlier one. */
export type Way = 'on' | 'back';

const LEAVE_MS = 110;

/**
 * Fades out a still picture of the section being left, over the one that takes its place. Call it
 * just before the change. The picture is out of reach for the pointer, keyboard and screen reader.
 */
export function leave(stage: HTMLElement | null, way: Way) {
  const part = stage?.querySelector<HTMLElement>(':scope > [data-part]');
  if (!stage || !part || typeof part.animate !== 'function') return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  stage.querySelector(`:scope > .${styles.leaving}`)?.remove();

  const picture = part.cloneNode(true) as HTMLElement;
  picture.removeAttribute('data-part');
  picture.removeAttribute('data-way');
  picture.className += ` ${styles.leaving}`;
  picture.inert = true;
  picture.setAttribute('aria-hidden', 'true');
  for (const node of picture.querySelectorAll<HTMLElement>('[id], [name]'))
    if (node instanceof HTMLElement) {
      node.removeAttribute('id');
      node.removeAttribute('name');
    }
  stage.append(picture);
  const scrolled = part.querySelector(`.${styles.body}`)?.scrollTop ?? 0;
  picture.querySelector(`.${styles.body}`)?.scrollTo(0, scrolled);

  const phone = matchMedia('(max-width: 39.99rem)').matches;
  const by = way === 'on' ? -8 : 8;
  const fade = picture.animate(
    { opacity: [1, 0], translate: ['0 0', phone ? `${by}px 0` : `0 ${by}px`] },
    { duration: LEAVE_MS, easing: 'ease-in', fill: 'forwards' },
  );
  const remove = () => picture.remove();
  fade.finished.then(remove, remove);
}
