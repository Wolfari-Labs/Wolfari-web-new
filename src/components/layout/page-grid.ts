/**
 * One page grid for the public site, so every section's content starts and ends on the same two
 * lines (68rem wide at most, 1.5rem / 2.5rem from the viewport edge on phones / larger screens).
 *
 * - CONTAINER: content of an open section.
 * - PANEL: a rounded band (cream, ink, video) inset from the viewport edge.
 * - PANEL_CONTAINER: content inside a PANEL; the panel margin is subtracted from its padding so the
 *   content lines up exactly with CONTAINER.
 * - BLEED / PANEL_BLEED: padding for a full-width horizontal scroller whose first card starts on the
 *   content line and whose cards scroll out to the edge. Percent padding resolves against the
 *   scroller's parent, which is the page (BLEED) or the panel (PANEL_BLEED).
 */
export const CONTAINER = 'mx-auto w-full max-w-[73rem] px-6 sm:px-10';
export const PANEL = 'mx-2 overflow-hidden rounded-[2rem] sm:mx-4 sm:rounded-[2.5rem]';
export const PANEL_CONTAINER = 'mx-auto w-full max-w-[71rem] px-4 sm:px-6';
export const BLEED =
  'px-[max(1.5rem,calc((100%_-_68rem)/2))] scroll-px-[max(1.5rem,calc((100%_-_68rem)/2))] sm:px-[max(2.5rem,calc((100%_-_68rem)/2))] sm:scroll-px-[max(2.5rem,calc((100%_-_68rem)/2))]';
export const PANEL_BLEED =
  'px-[max(1rem,calc((100%_-_68rem)/2))] scroll-px-[max(1rem,calc((100%_-_68rem)/2))] sm:px-[max(1.5rem,calc((100%_-_68rem)/2))] sm:scroll-px-[max(1.5rem,calc((100%_-_68rem)/2))]';
