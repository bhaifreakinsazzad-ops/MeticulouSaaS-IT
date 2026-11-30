import React, { useEffect, useRef } from 'react';
import { animate } from 'animejs';

export const OFFICIAL_LOGO_SRC = '/brand/MeticulousSaaS__Infinity_Globe_Emblem_86578265.png';
export const OFFICIAL_LOGO_ID = 'MSIT-LOGO-001';

interface OfficialLogoTileProps {
  sizeClassName?: string;
  animateReveal?: boolean;
  variant?: 'standard' | 'atelier';
  alt?: string;
}

/**
 * Renders the founder-supplied MSIT-LOGO-001 Infinity Globe Emblem unmodified.
 * - Preserves full black (#000000) square canvas
 * - Enforces >= 5% external clear space around the original artwork
 * - Never crops, recolors, distorts, or reconstructs lettering
 */
export const OfficialLogoTile: React.FC<OfficialLogoTileProps> = ({
  sizeClassName = 'w-[320px] max-w-full',
  animateReveal = false,
  variant = 'standard',
  alt = 'MeticulouSaaS IT — Powered by Synthetic Intelligence (MSIT-LOGO-001)',
}) => {
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!animateReveal || !imgRef.current) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const anim = animate(imgRef.current, {
      opacity: [0.85, 1],
      scale: [0.985, 1],
      duration: 2200,
      ease: 'out(3)',
    });
    return () => {
      anim.pause();
    };
  }, [animateReveal]);

  return (
    <div
      data-testid="official-logo-tile"
      data-asset-id={OFFICIAL_LOGO_ID}
      className={`relative aspect-square bg-[#000000] p-[6%] flex items-center justify-center overflow-hidden rounded-xl border border-[var(--border-gold)] ${
        variant === 'atelier'
          ? 'shadow-[0_24px_60px_-20px_rgba(0,0,0,0.75)] ring-1 ring-[#C6A66D]/20'
          : ''
      } ${sizeClassName}`}
    >
      {variant === 'atelier' && (
        <>
          <span aria-hidden="true" className="pointer-events-none absolute top-2.5 left-2.5 h-3 w-3 border-t border-l border-[#C6A66D]/60" />
          <span aria-hidden="true" className="pointer-events-none absolute top-2.5 right-2.5 h-3 w-3 border-t border-r border-[#C6A66D]/60" />
          <span aria-hidden="true" className="pointer-events-none absolute bottom-2.5 left-2.5 h-3 w-3 border-b border-l border-[#C6A66D]/60" />
          <span aria-hidden="true" className="pointer-events-none absolute bottom-2.5 right-2.5 h-3 w-3 border-b border-r border-[#C6A66D]/60" />
        </>
      )}
      <img
        ref={imgRef}
        src={OFFICIAL_LOGO_SRC}
        alt={alt}
        width={1254}
        height={1254}
        referrerPolicy="no-referrer"
        className="w-full h-full object-contain select-none"
      />
    </div>
  );
};
