import React from 'react';
import { ShieldAlert, ShieldCheck, Crosshair, RotateCcw, X } from 'lucide-react';
import { getTranslations } from '../i18n/translations';
import type { Language } from '../types/game';

interface RulesModalProps {
  open: boolean;
  lang?: Language;
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({
  open,
  lang = 'en',
  onClose,
}) => {
  if (!open) return null;
  const r = getTranslations(lang).rulesModal;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={r.title}
      onClick={onClose}
    >
      <div
        className="relative max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-3xl border-2 border-cyan-300/35 bg-[#07152c]/95 p-5 text-slate-200 shadow-[0_20px_60px_rgba(2,6,23,0.85)] sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between border-b border-cyan-300/20 pb-3">
          <div>
            <p className="font-mono text-[10px] font-bold tracking-widest text-amber-300 uppercase">
              {r.badge}
            </p>
            <h2 className="game-logo-text text-xl font-black tracking-wide text-white uppercase">
              {r.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="arcade-btn arcade-red rounded-xl p-1.5 text-white"
            aria-label="Close rules"
          >
            <X className="h-4 w-4 stroke-[3]" />
          </button>
        </div>

        <div className="space-y-3 text-sm leading-relaxed text-slate-200">
          <div className="rounded-2xl border border-sky-400/25 bg-slate-900/70 p-3.5">
            <div className="mb-1 flex items-center gap-2 font-black text-sky-300 uppercase">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-sky-500 text-xs text-slate-950">
                1
              </span>
              <Crosshair className="h-4 w-4" />
              {r.sec1Title}
            </div>
            <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
              {r.sec1Body}
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-400/25 bg-slate-900/70 p-3.5">
            <div className="mb-1 flex items-center gap-2 font-black text-emerald-300 uppercase">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-400 text-xs text-slate-950">
                2
              </span>
              <ShieldCheck className="h-4 w-4" />
              {r.sec2Title}
            </div>
            <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
              {r.sec2Body}
            </p>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-slate-300">
              {r.sec2List.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-amber-400/25 bg-slate-900/70 p-3.5">
            <div className="mb-1 flex items-center gap-2 font-black text-amber-300 uppercase">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-400 text-xs text-slate-950">
                3
              </span>
              <RotateCcw className="h-4 w-4" />
              {r.sec3Title}
            </div>
            <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
              {r.sec3Body}
            </p>
          </div>

          <div className="rounded-2xl border border-rose-400/25 bg-slate-900/70 p-3.5">
            <div className="mb-1 flex items-center gap-2 font-black text-rose-300 uppercase">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-rose-400 text-xs text-slate-950">
                4
              </span>
              <ShieldAlert className="h-4 w-4" />
              {r.sec4Title}
            </div>
            <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
              {r.sec4Body}
            </p>
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="arcade-btn arcade-gold rounded-full px-6 py-2 font-mono text-xs font-black tracking-wider text-slate-950 uppercase"
          >
            {r.cta}
          </button>
        </div>
      </div>
    </div>
  );
};
