import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';

export type NavSection = 'destinations' | 'steps' | 'features' | 'faq';

/** Landing page sections and the header entry each one belongs to. */
const SECTION_OF: Record<string, NavSection> = {
  destinations: 'destinations',
  steps: 'steps',
  fund: 'features',
  'price-watch': 'features',
  export: 'features',
  faq: 'faq',
};

/** The header entry for an anchor such as `/#step-plan` or `#fund`. */
export function sectionOfHash(hash: string): NavSection | null {
  const id = hash.replace(/^.*#/, '');
  if (id.startsWith('step-')) return 'steps';
  return SECTION_OF[id] ?? null;
}

/**
 * Which header entry matches what the visitor is looking at: the anchor just followed, then the
 * landing section crossing the middle of the screen as they scroll. Null away from the landing page.
 */
export function useActiveSection() {
  const { pathname, hash } = useLocation();
  const [active, setActive] = useState<NavSection | null>(() => sectionOfHash(hash));
  const onLanding = pathname === '/';

  useEffect(() => {
    if (!onLanding || typeof IntersectionObserver === 'undefined') return;
    const visible = new Map<Element, boolean>();
    let sections: HTMLElement[] = [];
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) visible.set(entry.target, entry.isIntersecting);
        const current = sections.find((section) => visible.get(section));
        setActive(current ? (SECTION_OF[current.id] ?? null) : null);
      },
      // A thin band across the middle of the viewport: the section there is the one being read.
      { rootMargin: '-45% 0px -50% 0px' },
    );
    const scan = () => {
      const found = Object.keys(SECTION_OF)
        .map((id) => document.getElementById(id))
        .filter((element): element is HTMLElement => Boolean(element));
      if (found.length === sections.length) return;
      sections = found;
      for (const section of sections) observer.observe(section);
      if (found.length === Object.keys(SECTION_OF).length) appear.disconnect();
    };
    // The landing page is a lazy chunk (and some sections load later): watch until they appear.
    const appear = new MutationObserver(scan);
    appear.observe(document.body, { childList: true, subtree: true });
    scan();
    return () => {
      appear.disconnect();
      observer.disconnect();
    };
  }, [onLanding]);

  return { active: onLanding ? active : null, setActive };
}
