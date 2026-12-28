import { useEffect, useEffectEvent } from 'react';

/**
 * Runs when the browser's Back button brings this page back exactly as it was left, without a
 * reload. A button still waiting for the redirect to Google would otherwise stay locked.
 */
export function usePageRestored(onRestore: () => void) {
  const restored = useEffectEvent(onRestore);
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) restored();
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);
}
