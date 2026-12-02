import React, { useEffect, useRef } from 'react';
import { animate, svg } from 'animejs';

/**
 * Editorial Neo-Renaissance Futurism geometric SVG filigree inspired by Brand Book p.21.
 * Uses Anime.js v4 svg.createDrawable for subtle, non-blocking path reveal.
 */
export const AnimeGeometryMark: React.FC<{ className?: string }> = ({ className = '' }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const paths = el.querySelectorAll('.msit-draw-path');
    if (!paths.length) return;
    const drawables = svg.createDrawable(paths);
    const anim = animate(drawables, {
      draw: ['0 0', '0 1'],
      duration: 1800,
      delay: (_el, idx) => (idx ?? 0) * 140,
      ease: 'inOut(3)',
    });

    return () => {
      anim.revert();
    };
  }, []);

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 360 200"
      aria-hidden="true"
      className={`pointer-events-none ${className}`}
      fill="none"
    >
      <circle className="msit-draw-path" cx="120" cy="100" r="68" stroke="#C6A66D" strokeOpacity="0.45" strokeWidth="1" />
      <circle className="msit-draw-path" cx="240" cy="100" r="68" stroke="#C6A66D" strokeOpacity="0.45" strokeWidth="1" />
      <circle className="msit-draw-path" cx="180" cy="100" r="92" stroke="#D7D9E0" strokeOpacity="0.25" strokeWidth="1" />
      <line className="msit-draw-path" x1="20" y1="100" x2="340" y2="100" stroke="#C6A66D" strokeOpacity="0.35" strokeWidth="1" />
      <circle cx="120" cy="100" r="3" fill="#2459E0" />
      <circle cx="180" cy="100" r="3.5" fill="#C6A66D" />
      <circle cx="240" cy="100" r="3" fill="#2459E0" />
    </svg>
  );
};
