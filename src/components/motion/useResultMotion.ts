import { useEffect, useRef } from 'react';
import { animate, stagger } from 'animejs';

/** Keep results readable while drawing attention to a changed selection. */
export function useResultMotion<T extends HTMLElement>(selection: string) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const panel = ref.current;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!panel || preference.matches) return;
    const items = Array.from(panel.children).slice(0, 6);
    if (!items.length) return;
    const animation = animate(items, {
      opacity: [0.75, 1],
      translateY: [5, 0],
      duration: 240,
      delay: stagger(22),
      ease: 'out(3)',
    });
    const restore = () => animation.revert();
    preference.addEventListener('change', restore);
    return () => {
      preference.removeEventListener('change', restore);
      restore();
    };
  }, [selection]);
  return ref;
}
