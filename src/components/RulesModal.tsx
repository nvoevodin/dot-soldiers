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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Dot Soldiers Tactical Rules"
      onClick={onClose}
    >
      <div
        className="game-cut relative max-h-[88vh] w-full max-w-xl overflow-y-auto border border-slate-700/80 bg-slate-900/95 p-6 text-slate-200 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <p className="font-mono text-[11px] tracking-widest text-cyan-400 uppercase">
              Field Manual // Rules of Engagement
            </p>
            <h2 className="text-xl font-bold tracking-tight text-white">
              Dot Soldiers Tactical Grid
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 bg-slate-800/80 p-2 text-slate-400 transition hover:border-slate-600 hover:text-white"
            aria-label="Close rules"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 text-sm leading-relaxed text-slate-300">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
            <div className="mb-1.5 flex items-center gap-2 font-semibold text-cyan-300">
              <Crosshair className="h-4 w-4" />
              1. Deployment &amp; 8-Way Tactical Links
            </div>
            <p className="text-slate-300">
              Players alternate deploying soldiers onto any empty, unlocked grid intersection.
              Active friendly soldiers link across all <strong>8 directions</strong> (orthogonal and
              diagonal) to form defensive and encircling perimeters.
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
            <div className="mb-1.5 flex items-center gap-2 font-semibold text-emerald-300">
              <ShieldCheck className="h-4 w-4" />
              2. Valid Captures &amp; Territory Sealing
            </div>
            <p className="text-slate-300">
              When your 8-way soldier chain completely encloses an interior region from the outer
              edges (4-way orthogonal flood check—<strong>board edges never act as walls</strong>),
              and that interior contains at least one <strong>active enemy soldier</strong>:
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-300">
              <li>Every active enemy soldier inside is captured (<strong>+1 pt</strong> each).</li>
              <li>All empty intersections inside are sealed and locked against future drops.</li>
              <li>The perimeter polygon shades in your team&apos;s color.</li>
            </ul>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
            <div className="mb-1.5 flex items-center gap-2 font-semibold text-amber-300">
              <RotateCcw className="h-4 w-4" />
              3. Liberation &amp; Counter-Capture
            </div>
            <p className="text-slate-300">
              If you surround an opponent&apos;s perimeter wall and close a valid capture around it,
              their wall soldiers are captured and any of your previously captured soldiers inside
              are <strong>liberated</strong> back to active duty (removing those points from the
              opponent).
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
            <div className="mb-1.5 flex items-center gap-2 font-semibold text-rose-300">
              <ShieldAlert className="h-4 w-4" />
              4. Empty Loops &amp; Match End
            </div>
            <p className="text-slate-300">
              Closing a ring with <strong>no active enemy soldiers</strong> inside does not lock or
              score territory—both players may still deploy inside it. The match ends when no valid
              intersections remain or after <strong>two consecutive passes</strong>. Highest
              captured count wins.
            </p>
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="game-cut-sm bg-cyan-400 px-5 py-2 font-mono text-xs font-black tracking-wider text-slate-950 uppercase transition hover:bg-cyan-300"
          >
            Return to Command
          </button>
        </div>
      </div>
    </div>
  );
};
