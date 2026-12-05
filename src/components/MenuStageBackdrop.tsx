import React, { useEffect, useRef } from 'react';
import { renderMenuGameStage } from '../canvas/drawMenuDiorama';
import type { BoardEra, BoardView, Language } from '../types/game';

interface MenuStageBackdropProps {
  variant: 'launch' | 'menu';
  era: BoardEra;
  view: BoardView;
  lang?: Language;
  commandPulseAt?: number;
}

export const MenuStageBackdrop: React.FC<MenuStageBackdropProps> = ({
  variant,
  era,
  view,
  lang = 'en',
  commandPulseAt = 0,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ variant, era, view, lang, commandPulseAt });
  propsRef.current = { variant, era, view, lang, commandPulseAt };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const mountTime = Date.now();
    let dims = { width: window.innerWidth, height: window.innerHeight };

    const syncSize = () => {
      const w = Math.max(320, window.innerWidth);
      const h = Math.max(320, window.innerHeight);
      dims = { width: w, height: h };
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    };

    syncSize();
    window.addEventListener('resize', syncSize);

    let rafId = 0;
    const tick = () => {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const now = Date.now();
        const cur = propsRef.current;
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderMenuGameStage({
          ctx,
          width: dims.width,
          height: dims.height,
          variant: cur.variant,
          era: cur.era,
          view: cur.view,
          lang: cur.lang,
          now,
          elapsedSinceMount: now - mountTime,
          commandPulseAt: cur.commandPulseAt,
        });
        ctx.restore();
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.removeEventListener('resize', syncSize);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  );
};
