import { useEffect, useRef, useState } from 'react';

/** Keep the same map and camera mounted when enlarging the workspace, including on iOS. */
export function useMapFullscreen() {
  const [fullscreen, setFullscreen] = useState(false);
  const region = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!fullscreen || !region.current) return;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const hidden: HTMLElement[] = [];
    // Only isolate this app's other panels. Dialog portals must stay interactive.
    let node: HTMLElement | null = region.current;
    while (node.parentElement && node.parentElement !== document.body) {
      for (const sibling of node.parentElement.children) {
        if (sibling instanceof HTMLElement && sibling !== node && !sibling.inert) {
          sibling.inert = true;
          hidden.push(sibling);
        }
      }
      node = node.parentElement;
    }
    const escape = (event: KeyboardEvent) => {
      if (
        event.key === 'Escape' &&
        !event.defaultPrevented &&
        !document.querySelector('[role="dialog"][data-state="open"]')
      ) {
        setFullscreen(false);
      }
    };
    window.addEventListener('keydown', escape);
    return () => {
      document.body.style.overflow = oldOverflow;
      hidden.forEach((element) => {
        element.inert = false;
      });
      window.removeEventListener('keydown', escape);
    };
  }, [fullscreen]);
  return { region, fullscreen, toggle: () => setFullscreen((open) => !open) };
}
