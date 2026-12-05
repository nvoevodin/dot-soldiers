import React, { useEffect } from 'react';
import { Crosshair, Play, Star } from 'lucide-react';
import { getTranslations } from '../i18n/translations';
import type { BoardEra, Language } from '../types/game';
import { MenuStageBackdrop } from './MenuStageBackdrop';

interface LaunchScreenProps {
  era?: BoardEra;
  lang?: Language;
  onComplete: (fromUserGesture?: boolean) => void;
}

export const LaunchScreen: React.FC<LaunchScreenProps> = ({
  era = 'classic',
  lang = 'en',
  onComplete,
}) => {
  const t = getTranslations(lang);

  useEffect(() => {
    const autoTimer = window.setTimeout(() => {
      onComplete(false);
    }, 4800);

    const handleKey = () => {
      onComplete(true);
    };

    window.addEventListener('keydown', handleKey, { once: true });
    return () => {
      window.clearTimeout(autoTimer);
      window.removeEventListener('keydown', handleKey);
    };
  }, [onComplete]);

  return (
    <div
      onClick={() => onComplete(true)}
      role="button"
      tabIndex={0}
      aria-label={t.tapToEnter}
      className="relative flex min-h-[100dvh] w-full cursor-pointer flex-col items-center justify-center overflow-hidden bg-[#03060c] px-4 text-slate-100 select-none sm:px-6"
    >
      {/* Live Animated Battlefield Diorama + Opposing Generals */}
      <MenuStageBackdrop variant="launch" era={era} view="3d" lang={lang} />
      <div className="game-sunburst animate-ds-sunburst pointer-events-none fixed inset-0 z-0 opacity-80" />
      <div className="tactical-scanlines pointer-events-none fixed inset-0 z-0 opacity-50" />

      {/* Arcade Game Title Emblem Plaque */}
      <div className="relative z-10 -mt-24 flex flex-col items-center text-center sm:-mt-28">
        {/* Golden Command Medallion Emblem */}
        <div className="animate-ds-scale-in relative mb-4 flex h-20 w-20 items-center justify-center">
          <div className="animate-ds-radar-spin absolute inset-0 rounded-full border-2 border-dashed border-amber-300/60" />
          <div className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-slate-950 bg-gradient-to-b from-amber-300 via-amber-400 to-orange-500 shadow-[inset_0_2px_0_rgba(255,255,255,0.65),0_4px_0_#78350f,0_10px_28px_rgba(245,158,11,0.45)]">
            <Crosshair className="h-8 w-8 stroke-[2.5] text-slate-950" />
          </div>
        </div>

        {/* Chiseled Game Logo + Crimson Studio Ribbon */}
        <div className="animate-ds-fade-up flex flex-col items-center" style={{ animationDelay: '120ms' }}>
          <h1 className="game-logo-text text-4xl font-black tracking-[0.08em] text-white uppercase sm:text-6xl">
            {t.brandTop} <span className="text-sky-400">{t.brandBottom}</span>
          </h1>

          {/* Studio Attribution Ribbon */}
          <div className="mt-2.5 inline-flex items-center gap-2 rounded-full border-2 border-slate-950 bg-gradient-to-b from-rose-500 to-red-700 px-4 py-1 shadow-[inset_0_1.5px_0_rgba(255,255,255,0.38),0_3px_0_#4c0519]">
            <Star className="h-3.5 w-3.5 fill-amber-300 text-amber-300" />
            <span className="font-mono text-[11px] font-black tracking-[0.2em] text-amber-100 uppercase">
              {t.studioAttribution}
            </span>
            <Star className="h-3.5 w-3.5 fill-amber-300 text-amber-300" />
          </div>
        </div>

        {/* Progress Bar + Glossy Arcade Play CTA */}
        <div
          className="animate-ds-fade-up mt-6 flex w-64 flex-col items-center sm:w-72"
          style={{ animationDelay: '340ms' }}
        >
          <div className="h-2 w-full overflow-hidden rounded-full border border-slate-950 bg-slate-900/90 p-0.5 shadow-inner">
            <div className="animate-ds-progress h-full w-full rounded-full bg-gradient-to-r from-sky-400 via-amber-300 to-lime-400" />
          </div>

          <div className="arcade-btn arcade-gold mt-4 inline-flex items-center gap-2 rounded-full px-7 py-2.5 text-sm font-black tracking-[0.14em] text-slate-950 uppercase">
            <Play className="h-4 w-4 fill-slate-950" />
            <span>{t.tapToEnter}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
