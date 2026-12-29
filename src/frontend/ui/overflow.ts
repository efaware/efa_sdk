import { useEffect, useState } from 'react';
import type React from 'react';

/** Liegt rechts vom sichtbaren Ausschnitt noch Inhalt? 1 px Toleranz gegen Rundung bei Zoom. */
export function hasOverflowRight(el: Pick<HTMLElement, 'scrollWidth' | 'clientWidth' | 'scrollLeft'>): boolean {
  return el.scrollWidth - el.clientWidth - el.scrollLeft > 1;
}

/** Beobachtet {@link hasOverflowRight} für ein scrollendes Element; `measure` gehört an dessen `onScroll`. */
export function useOverflowRight(ref: React.RefObject<HTMLElement | null>): { more: boolean; measure: () => void } {
  const [more, setMore] = useState(false);
  const measure = () => { if (ref.current) setMore(hasOverflowRight(ref.current)); };
  // Nach jedem Rendern: Beschriftungen und Badges ändern die Breite, ohne dass der Rahmen wächst.
  useEffect(measure);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setMore(hasOverflowRight(el)));
    observer.observe(el);
    // Auch der Inhalt: Eine spät geladene Schrift macht ihn breiter, ohne neu zu rendern.
    for (const child of el.children) observer.observe(child);
    return () => observer.disconnect();
  }, [ref]);
  return { more, measure };
}
