import React from 'react';
import {
  BookOpen,
  Bot,
  Box,
  Check,
  ChevronRight,
  Crosshair,
  Flame,
  Layers,
  Link2,
  Music,
  Play,
  Shield,
  SkipForward,
  Swords,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { TrackInfo } from '../audio/music';
import type { BoardEra, BoardSize, BoardView, GameMode } from '../types/game';

interface MainMenuProps {
  selectedSize: BoardSize;
  selectedMode: GameMode;
  selectedView: BoardView;
  selectedEra: BoardEra;
  soundEnabled: boolean;
  musicEnabled: boolean;
  trackInfo: TrackInfo;
  linkCopied: boolean;
  onSelectSize: (size: BoardSize) => void;
  onSelectMode: (mode: GameMode) => void;
  onSelectView: (view: BoardView) => void;
  onSelectEra: (era: BoardEra) => void;
  onToggleSound: () => void;
  onToggleMusic: () => void;
  onNextTrack: () => void;
  onOpenRules: () => void;
  onCopyShareLink: () => void;
  onStartMatch: () => void;
}

const MODE_OPTIONS: {
  mode: GameMode;
  title: string;
  tag: string;
  desc: string;
  accent?: 'cyan' | 'amber' | 'rose';
}[] = [
  {
    mode: 'easy',
    title: 'Recon Training',
    tag: 'AI Easy',
    desc: 'Relaxed skirmish doctrine around central sectors',
  },
  {
    mode: 'tactical',
    title: 'Command Skirmish',
    tag: 'AI Tactical',
    desc: 'Completes captures, blocks 1-move threats & avoids traps',
  },
  {
    mode: 'advanced',
    title: 'Frontline Doctrine',
    tag: 'AI Advanced',
    desc: 'Sets 2-move forks, chokes enemy exits & checks counter-threats',
    accent: 'amber',
  },
  {
    mode: 'insane',
    title: 'Grandmaster Warlord',
    tag: 'AI Insane',
    desc: 'Multi-ply Minimax lookahead for ruthless encirclements & liberations',
    accent: 'rose',
  },
  {
    mode: 'pvp',
    title: 'Head-to-Head',
    tag: 'Pass & Play (2P)',
    desc: 'Two commanders alternating on the same battlefield',
  },
];

const SIZE_OPTIONS: {
  size: BoardSize;
  label: string;
  title: string;
}[] = [
  { size: 9, label: '9×9', title: 'Blitz Skirmish' },
  { size: 13, label: '13×13', title: 'Classic Standard' },
  { size: 19, label: '19×19', title: 'Tournament Grid' },
  { size: 25, label: '25×25', title: 'Brigade Sector (Pan & Zoom)' },
  { size: 31, label: '31×31', title: 'Theater Frontline (Pan & Zoom)' },
  { size: 39, label: '39×39', title: 'Grand Conquest (Pan & Zoom)' },
];

export const MainMenu: React.FC<MainMenuProps> = ({
  selectedSize,
  selectedMode,
  selectedView,
  selectedEra,
  soundEnabled,
  musicEnabled,
  trackInfo,
  linkCopied,
  onSelectSize,
  onSelectMode,
  onSelectView,
  onSelectEra,
  onToggleSound,
  onToggleMusic,
  onNextTrack,
  onOpenRules,
  onCopyShareLink,
  onStartMatch,
}) => {
  const activeSizeMeta = SIZE_OPTIONS.find((s) => s.size === selectedSize);

  return (
    <div className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-y-auto bg-[#040812] px-4 py-8 text-slate-100 select-none">
      {/* Atmospheric Tactical Grid & Radar Backdrop */}
      <div
        className="pointer-events-none fixed inset-0 opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(56,189,248,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,0.18) 1px, transparent 1px)',
          backgroundSize: '44px 44px',
          maskImage: 'radial-gradient(circle at center, black 15%, transparent 78%)',
        }}
      />
      <div className="tactical-scanlines pointer-events-none fixed inset-0" />
      <div className="pointer-events-none fixed top-1/3 left-1/4 h-80 w-80 -translate-x-1/2 -translate-y-1/2 rounded-full bg-cyan-500/12 blur-[120px]" />
      <div className="pointer-events-none fixed right-1/4 bottom-1/4 h-80 w-80 translate-x-1/2 translate-y-1/2 rounded-full bg-rose-500/12 blur-[120px]" />

      {/* Decorative Ambient Radar Rings */}
      <div className="pointer-events-none fixed inset-0 flex items-center justify-center overflow-hidden">
        <div className="animate-ds-radar-spin h-[620px] w-[620px] rounded-full border border-dashed border-cyan-500/10" />
        <div className="absolute h-[420px] w-[420px] rounded-full border border-rose-500/10" />
      </div>

      {/* Top-Right Floating Audio / Manual Pills */}
      <div className="fixed top-4 right-4 z-20 flex items-center gap-1.5">
        <button
          type="button"
          onClick={onCopyShareLink}
          className="game-cut-sm flex items-center gap-1.5 border border-slate-700/70 bg-slate-900/85 px-3 py-1.5 font-mono text-[11px] text-slate-300 backdrop-blur-md transition hover:border-cyan-400/50 hover:text-white"
          title="Copy match link"
        >
          {linkCopied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              <span className="text-emerald-300">COPIED</span>
            </>
          ) : (
            <>
              <Link2 className="h-3.5 w-3.5 text-cyan-400" />
              <span className="hidden sm:inline">LINK</span>
            </>
          )}
        </button>

        <div className="flex items-center">
          <button
            type="button"
            onClick={onToggleMusic}
            className={`game-cut-sm flex items-center gap-1.5 border px-2.5 py-1.5 font-mono text-[11px] backdrop-blur-md transition ${
              musicEnabled
                ? 'border-cyan-500/40 bg-slate-900/85 text-cyan-300'
                : 'border-slate-800 bg-slate-900/60 text-slate-500'
            }`}
            aria-label={musicEnabled ? 'Mute background music' : 'Enable background music'}
            title={`Track ${trackInfo.index + 1}/${trackInfo.total}: ${trackInfo.title}`}
          >
            <Music className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {trackInfo.index + 1}/{trackInfo.total} · {trackInfo.title}
            </span>
            <span className="sm:hidden">BGM</span>
          </button>
          <button
            type="button"
            onClick={onNextTrack}
            className="game-cut-sm ml-1 border border-slate-800 bg-slate-900/85 p-1.5 text-slate-300 backdrop-blur-md transition hover:border-cyan-400/50 hover:text-white"
            aria-label="Next 8-bit track"
            title="Skip to next 8-bit track"
          >
            <SkipForward className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleSound}
          className={`game-cut-sm border p-1.5 backdrop-blur-md transition ${
            soundEnabled
              ? 'border-cyan-500/40 bg-slate-900/85 text-cyan-300'
              : 'border-slate-800 bg-slate-900/60 text-slate-500'
          }`}
          aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
          title={soundEnabled ? 'SFX On' : 'SFX Muted'}
        >
          {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
        </button>
      </div>

      {/* Centered Game Menu Stack */}
      <div className="relative z-10 flex w-full max-w-lg flex-col items-center">
        {/* Title & Studio Crest */}
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-2 flex items-center gap-2 rounded-full border border-amber-500/35 bg-amber-500/10 px-3 py-1">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400 shadow-[0_0_8px_#fbbf24]" />
            <span className="font-mono text-[10px] font-semibold tracking-[0.25em] text-amber-200 uppercase">
              Soviet Nostalgia
            </span>
          </div>

          <div className="flex items-center gap-3">
            <Crosshair className="h-7 w-7 text-cyan-400 drop-shadow-[0_0_12px_rgba(56,189,248,0.6)]" />
            <h1 className="text-4xl font-black tracking-[0.12em] text-white uppercase sm:text-5xl">
              Dot <span className="text-cyan-400">Soldiers</span>
            </h1>
          </div>

          <div className="mt-2 h-px w-48 bg-gradient-to-r from-transparent via-cyan-400/60 to-transparent" />
        </div>

        {/* Game Menu Panel */}
        <div className="game-cut w-full border border-slate-700/70 bg-slate-900/80 p-5 shadow-[0_0_60px_rgba(8,145,178,0.14)] backdrop-blur-xl sm:p-6">
          {/* Combat Mode Stack */}
          <div className="space-y-1.5">
            {MODE_OPTIONS.map((opt) => {
              const active = selectedMode === opt.mode;
              const activeClasses =
                opt.accent === 'rose'
                  ? 'border-rose-400/80 bg-gradient-to-r from-rose-500/20 via-rose-500/10 to-transparent shadow-[inset_3px_0_0_#fb7185]'
                  : opt.accent === 'amber'
                    ? 'border-amber-400/80 bg-gradient-to-r from-amber-500/20 via-amber-500/10 to-transparent shadow-[inset_3px_0_0_#fbbf24]'
                    : 'border-cyan-400/80 bg-gradient-to-r from-cyan-500/20 via-sky-500/10 to-transparent shadow-[inset_3px_0_0_#38bdf8]';
              const iconClasses =
                opt.accent === 'rose'
                  ? 'border-rose-400/50 bg-rose-500/15 text-rose-300'
                  : opt.accent === 'amber'
                    ? 'border-amber-400/50 bg-amber-500/15 text-amber-300'
                    : 'border-cyan-400/50 bg-cyan-500/15 text-cyan-300';
              const tagClasses =
                opt.accent === 'rose'
                  ? 'text-rose-300'
                  : opt.accent === 'amber'
                    ? 'text-amber-300'
                    : 'text-cyan-300';

              return (
                <button
                  key={opt.mode}
                  type="button"
                  onClick={() => onSelectMode(opt.mode)}
                  className={`game-cut-sm group flex w-full items-center justify-between border px-3.5 py-2.5 text-left transition ${
                    active
                      ? activeClasses
                      : 'border-slate-800/90 bg-slate-950/60 hover:border-slate-700 hover:bg-slate-900/90'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                        active
                          ? iconClasses
                          : 'border-slate-800 bg-slate-900 text-slate-400 group-hover:text-slate-200'
                      }`}
                    >
                      {opt.mode === 'pvp' ? (
                        <Users className="h-4 w-4" />
                      ) : opt.mode === 'insane' ? (
                        <Flame className="h-4 w-4" />
                      ) : opt.mode === 'advanced' ? (
                        <Swords className="h-4 w-4" />
                      ) : (
                        <Bot className="h-4 w-4" />
                      )}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-extrabold tracking-wide text-white uppercase sm:text-sm">
                          {opt.title}
                        </span>
                        <span
                          className={`font-mono text-[10px] font-semibold uppercase ${
                            active ? tagClasses : 'text-slate-500'
                          }`}
                        >
                          // {opt.tag}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">{opt.desc}</p>
                    </div>
                  </div>
                  <ChevronRight
                    className={`h-4 w-4 shrink-0 transition ${
                      active
                        ? `translate-x-0.5 ${tagClasses}`
                        : 'text-slate-600 group-hover:text-slate-400'
                    }`}
                  />
                </button>
              );
            })}
          </div>

          {/* Grid Size & View Selector Strip */}
          <div className="mt-4 space-y-3 border-t border-slate-800/90 pt-4">
            {/* Grid Size */}
            <div>
              <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] tracking-wider uppercase">
                <span className="text-slate-400">Grid Size</span>
                <span className="text-cyan-300">
                  {activeSizeMeta?.label} · {activeSizeMeta?.title}
                </span>
              </div>
              <div className="grid grid-cols-6 gap-1.5" role="group" aria-label="Battlefield Size">
                {SIZE_OPTIONS.map((opt) => {
                  const active = selectedSize === opt.size;
                  return (
                    <button
                      key={opt.size}
                      type="button"
                      onClick={() => onSelectSize(opt.size)}
                      className={`game-cut-sm border py-1.5 font-mono text-xs font-bold transition ${
                        active
                          ? 'border-cyan-400/80 bg-cyan-500/20 text-white shadow-[0_0_12px_rgba(56,189,248,0.2)]'
                          : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Camera View Version */}
            <div className="flex items-center justify-between gap-3">
              <span className="w-20 shrink-0 font-mono text-[10px] tracking-wider text-slate-400 uppercase">
                Perspective
              </span>
              <div className="grid flex-1 grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onSelectView('2d')}
                  className={`game-cut-sm flex items-center justify-center gap-1.5 border py-1.5 font-mono text-xs font-bold uppercase transition ${
                    selectedView === '2d'
                      ? 'border-cyan-400/80 bg-cyan-500/20 text-cyan-200'
                      : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>2D Tactical</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectView('3d')}
                  className={`game-cut-sm flex items-center justify-center gap-1.5 border py-1.5 font-mono text-xs font-bold uppercase transition ${
                    selectedView === '3d'
                      ? 'border-amber-400/80 bg-amber-500/20 text-amber-200'
                      : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Box className="h-3.5 w-3.5" />
                  <span>3D Table</span>
                </button>
              </div>
            </div>

            {/* Army & General Era */}
            <div className="flex items-center justify-between gap-3">
              <span className="w-20 shrink-0 font-mono text-[10px] tracking-wider text-slate-400 uppercase">
                Troop Era
              </span>
              <div className="grid flex-1 grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onSelectEra('modern')}
                  className={`game-cut-sm flex items-center justify-center gap-1.5 border py-1.5 font-mono text-xs font-bold uppercase transition ${
                    selectedEra === 'modern'
                      ? 'border-sky-400/80 bg-sky-500/20 text-sky-200'
                      : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  <span>Modern Era</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectEra('classic')}
                  className={`game-cut-sm flex items-center justify-center gap-1.5 border py-1.5 font-mono text-xs font-bold uppercase transition ${
                    selectedEra === 'classic'
                      ? 'border-amber-400/80 bg-amber-500/20 text-amber-200'
                      : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Shield className="h-3.5 w-3.5" />
                  <span>Classic (17–18c)</span>
                </button>
              </div>
            </div>
          </div>

          {/* Primary Play Action + Field Manual */}
          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              onClick={onStartMatch}
              className="game-cut flex flex-1 items-center justify-center gap-2.5 bg-gradient-to-r from-cyan-400 via-sky-400 to-cyan-300 px-6 py-3.5 text-sm font-black tracking-[0.16em] text-slate-950 uppercase shadow-[0_0_30px_rgba(56,189,248,0.35)] transition hover:brightness-110 active:scale-[0.99]"
            >
              <Play className="h-4 w-4 fill-slate-950" />
              <span>Start Operation</span>
            </button>

            <button
              type="button"
              onClick={onOpenRules}
              className="game-cut flex items-center justify-center gap-2 border border-slate-700 bg-slate-950/90 px-4 py-3 font-mono text-xs font-bold tracking-wider text-slate-200 uppercase transition hover:border-cyan-400/60 hover:text-white"
            >
              <BookOpen className="h-4 w-4 text-cyan-400" />
              <span>Rules</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
