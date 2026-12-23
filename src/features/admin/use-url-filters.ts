import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';

/** Filters live in the URL, so a view can be reloaded and shared. Typing is applied after a pause. */
export function useUrlFilters() {
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') ?? '').slice(0, 100);
  const [text, setText] = useState(q);
  // Back and forward change the URL from outside the box.
  const [seen, setSeen] = useState(q);
  if (seen !== q) {
    setSeen(q);
    if (text.trim() !== q) setText(q);
  }
  const setFilter = (key: string, value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  useEffect(() => {
    if (text.trim() === q) return;
    const timer = setTimeout(() => setFilter('q', text.trim()), 300);
    return () => clearTimeout(timer);
    // Only typing starts the delay.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  return { params, q, text, setText, setFilter, clear: () => setParams({}, { replace: true }) };
}
