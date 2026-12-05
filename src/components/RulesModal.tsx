import React from 'react';
import { ShieldAlert, ShieldCheck, Crosshair, RotateCcw, X } from 'lucide-react';

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Dot Soldiers Tactical Rules"
      onClick={onClose}
    >
      <div
        className="relative max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-3xl border-2 border-cyan-300/35 bg-[#07152c]/95 p-5 text-slate-200 shadow-[0_20px_60px_rgba(2,6,23,0.85)] sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between border-b border-cyan-300/20 pb-3">
          <div>
            <p className="font-mono text-[10px] font-bold tracking-widest text-amber-300 uppercase">
              Battlefield Guide
            </p>
            <h2 className="game-logo-text text-xl font-black tracking-wide text-white uppercase">
              How to Play Dot Soldiers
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
              Deployment &amp; 8-Way Links
            </div>
            <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
              Players alternate deploying soldiers onto any empty, unlocked grid intersection.
              Active friendly soldiers link across all <strong>8 directions</strong> (orthogonal and
              diagonal) to form encirclements.
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-400/25 bg-slate-900/70 p-3.5">
            <div className="mb-1 flex items-center gap-2 font-black text-emerald-300 uppercase">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-400 text-xs text-slate-950">
                2
              </span>
              <ShieldCheck className="h-4 w-4" />
              Captures &amp; Territory Sealing
            </div>
            <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
              When your 8-way soldier chain seals off an interior from the outer edges (4-way flood
              check—<strong>board edges never act as walls</strong>) containing at least one{' '}
              <strong>active enemy soldier</strong>:
            </p>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-slate-300">
              <li>Every active enemy inside is captured (<strong>+1 pt</strong> each).</li>
              <li>Empty intersections inside lock against future deployments.</li>
              <li>The perimeter polygon shades in your team&apos;s color.</li>
            </ul>
          </div>

          <div className="rounded-2xl border border-amber-400/25 bg-slate-900/70 p-3.5">
            <div className="mb-1 flex items-center gap-2 font-black text-amber-300 uppercase">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-400 text-xs text-slate-950">
                3
              </span>
              <RotateCcw className="h-4 w-4" />
              Liberation &amp; Counter-Capture
            </div>
            <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
              Surround an opponent&apos;s perimeter wall and close a valid capture around it to
              capture their wall and <strong>liberate</strong> any captured friendly soldiers inside.
            </p>
          </div>

          <div className="rounded-2xl border border-rose-400/25 bg-slate-900/70 p-3.5">
            <div className="mb-1 flex items-center gap-2 font-black text-rose-300 uppercase">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-rose-400 text-xs text-slate-950">
                4
              </span>
              <ShieldAlert className="h-4 w-4" />
              Empty Loops &amp; Match End
            </div>
            <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
              Closing a ring with <strong>no active enemies</strong> inside stays open to both
              players. Two consecutive passes or a full grid ends the match—highest score wins!
            </p>
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="arcade-btn arcade-gold rounded-full px-6 py-2 font-mono text-xs font-black tracking-wider text-slate-950 uppercase"
          >
            Back to Battle
          </button>
        </div>
      </div>
    </div>
  );
};
