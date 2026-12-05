import React, { useEffect } from 'react';
import { ChevronRight, Crosshair } from 'lucide-react';
import type { BoardEra } from '../types/game';
import { MenuStageBackdrop } from './MenuStageBackdrop';

interface LaunchScreenProps {
  era?: BoardEra;
  onComplete: () => void;
}

export const LaunchScreen: React.FC<LaunchScreenProps> = ({ era = 'modern', onComplete }) => {
  useEffect(() => {
    const autoTimer = window.setTimeout(() => {
      onComplete();
    }, 4800);

    const handleKey = () => {
      onComplete();
    };

    window.addEventListener('keydown', handleKey, { once: true });
    return () => {
      window.clearTimeout(autoTimer);
      window.removeEventListener('keydown', handleKey);
    };
  }, [onComplete]);

  return (
    <div
      onClick={onComplete}
      role="button"
      tabIndex={0}
      aria-label="Enter Dot Soldiers Main Menu"
      className="relative flex min-h-[100dvh] w-full cursor-pointer flex-col items-center justify-center overflow-hidden bg-[#03060c] px-4 text-slate-100 select-none sm:px-6"
    >
      {/* Live Animated Battlefield Diorama + Opposing Generals */}
      <MenuStageBackdrop variant="launch" era={era} view="3d" />
      <div className="tactical-scanlines pointer-events-none fixed inset-0 z-0 opacity-70" />

      {/* Hero Title Plaque Centered Slightly Upper So Low-3D Battlefield & Generals Shine */}
      <div className="relative z-10 -mt-24 flex flex-col items-center text-center sm:-mt-28">
        <div className="animate-ds-scale-in relative mb-5 flex h-20 w-20 items-center justify-center">
          <div className="animate-ds-radar-spin absolute inset-0 rounded-full border border-dashed border-cyan-400/50" />
          <div className="absolute inset-2 rounded-full border border-rose-400/35" />
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-cyan-400/60 bg-slate-900/90 shadow-[0_0_30px_rgba(56,189,248,0.35)]">
            <Crosshair className="h-6 w-6 text-cyan-400" />
          </div>
          <span className="animate-ds-radar-spin absolute inset-0">
            <span className="absolute -top-1 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-cyan-300 shadow-[0_0_10px_#38bdf8]" />
            <span className="absolute -bottom-1 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-rose-400 shadow-[0_0_10px_#fb7185]" />
          </span>
        </div>

        {/* Game Title */}
        <div className="animate-ds-fade-up" style={{ animationDelay: '150ms' }}>
          <p className="mb-1.5 font-mono text-[11px] font-semibold tracking-[0.38em] text-cyan-300 uppercase drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
            Tactical Perimeter Warfare
          </p>
          <h1 className="text-4xl font-black tracking-[0.14em] text-white uppercase drop-shadow-[0_4px_24px_rgba(2,6,23,0.95)] sm:text-6xl">
            Dot <span className="text-cyan-400">Soldiers</span>
          </h1>
        </div>

        {/* Studio Crest */}
        <div
          className="animate-ds-fade-up mt-3.5 flex items-center gap-2.5 rounded-full border border-amber-400/45 bg-slate-950/80 px-4 py-1.5 backdrop-blur-md shadow-[0_0_24px_rgba(251,191,36,0.16)]"
          style={{ animationDelay: '380ms' }}
        >
          <span className="h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_8px_#fbbf24]" />
          <span className="font-mono text-xs font-bold tracking-[0.22em] text-amber-200 uppercase">
            by Soviet Nostalgia
          </span>
        </div>

        {/* Initialization Progress & Enter Command CTA */}
        <div
          className="animate-ds-fade-up mt-7 flex w-64 flex-col items-center sm:w-72"
          style={{ animationDelay: '580ms' }}
        >
          <div className="h-1 w-full overflow-hidden rounded-full bg-slate-800/90">
            <div className="animate-ds-progress h-full w-full rounded-full bg-gradient-to-r from-cyan-400 via-sky-200 to-rose-400" />
          </div>
          <div className="game-cut-sm mt-4 inline-flex items-center gap-1.5 border border-cyan-400/45 bg-slate-900/80 px-4 py-1.5 font-mono text-[11px] font-bold tracking-wider text-cyan-200 uppercase backdrop-blur-md transition hover:border-cyan-300 hover:text-white">
            <span>Click or Press Any Key</span>
            <ChevronRight className="h-3.5 w-3.5 text-cyan-300" />
          </div>
        </div>
      </div>
    </div>
  );
};
