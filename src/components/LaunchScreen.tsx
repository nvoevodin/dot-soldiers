import React, { useEffect } from 'react';
import { ChevronRight, Crosshair } from 'lucide-react';

interface LaunchScreenProps {
  onComplete: () => void;
}

export const LaunchScreen: React.FC<LaunchScreenProps> = ({ onComplete }) => {
  useEffect(() => {
    const autoTimer = window.setTimeout(() => {
      onComplete();
    }, 3200);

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
      className="relative flex min-h-screen w-full cursor-pointer flex-col items-center justify-center overflow-hidden bg-slate-950 px-6 text-slate-100 select-none"
    >
      {/* Subtle tactical grid backdrop */}
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(56,189,248,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,0.16) 1px, transparent 1px)',
          backgroundSize: '42px 42px',
          maskImage: 'radial-gradient(circle at center, black 25%, transparent 78%)',
        }}
      />

      {/* Ambient dual-faction glow */}
      <div className="pointer-events-none absolute h-96 w-96 rounded-full bg-cyan-500/10 blur-[120px]" />
      <div className="pointer-events-none absolute translate-x-24 translate-y-12 h-72 w-72 rounded-full bg-rose-500/10 blur-[110px]" />

      {/* Animated Centerpiece */}
      <div className="relative z-10 flex flex-col items-center text-center">
        {/* Rotating Radar Tactical Crest */}
        <div className="animate-ds-scale-in relative mb-7 flex h-28 w-28 items-center justify-center">
          <div className="animate-ds-radar-spin absolute inset-0 rounded-full border border-dashed border-cyan-400/40" />
          <div className="absolute inset-2 rounded-full border border-rose-400/30" />
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-cyan-400/50 bg-slate-900/90 shadow-[0_0_35px_rgba(56,189,248,0.28)]">
            <Crosshair className="h-8 w-8 text-cyan-400" />
          </div>
          {/* Orbiting soldier dots */}
          <span className="animate-ds-radar-spin absolute inset-0">
            <span className="absolute -top-1 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-cyan-400 shadow-[0_0_10px_#38bdf8]" />
            <span className="absolute -bottom-1 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-rose-400 shadow-[0_0_10px_#fb7185]" />
          </span>
        </div>

        {/* Game Title */}
        <div className="animate-ds-fade-up" style={{ animationDelay: '180ms' }}>
          <p className="mb-1.5 font-mono text-[11px] tracking-[0.35em] text-cyan-400/90 uppercase">
            Tactical Perimeter Warfare
          </p>
          <h1 className="text-4xl font-black tracking-[0.14em] text-white uppercase sm:text-6xl">
            Dot <span className="text-cyan-400">Soldiers</span>
          </h1>
        </div>

        {/* Studio Attribution */}
        <div
          className="animate-ds-fade-up mt-4 flex items-center gap-2.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-4 py-1.5"
          style={{ animationDelay: '460ms' }}
        >
          <span className="h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_8px_#fbbf24]" />
          <span className="font-mono text-xs tracking-widest text-amber-200 uppercase">
            by Soviet Nostalgia
          </span>
        </div>

        {/* Initialization Progress Bar */}
        <div
          className="animate-ds-fade-up mt-9 w-64 sm:w-72"
          style={{ animationDelay: '650ms' }}
        >
          <div className="h-1 w-full overflow-hidden rounded-full bg-slate-800/90">
            <div className="animate-ds-progress h-full w-full rounded-full bg-gradient-to-r from-cyan-400 via-sky-300 to-rose-400" />
          </div>
          <div className="mt-3 flex items-center justify-center gap-1 font-mono text-[11px] tracking-wider text-slate-400">
            <span>CLICK OR PRESS ANY KEY TO ENTER</span>
            <ChevronRight className="h-3.5 w-3.5 text-cyan-400" />
          </div>
        </div>
      </div>
    </div>
  );
};
