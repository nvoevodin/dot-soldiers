import React, { useState } from 'react';
import {
  ArrowLeft,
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
  Star,
  Swords,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { TrackInfo } from '../audio/music';
import type { BoardEra, BoardSize, BoardView, GameMode } from '../types/game';
import { MenuStageBackdrop } from './MenuStageBackdrop';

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

type MenuStep = 'mode' | 'difficulty' | 'setup';
type AIDifficulty = Exclude<GameMode, 'pvp'>;

const AI_DIFFICULTY_OPTIONS: {
  mode: AIDifficulty;
  title: string;
  desc: string;
  tone: 'blue' | 'amber' | 'red';
}[] = [
  {
    mode: 'easy',
    title: 'Easy · Recruit',
    desc: 'Light patrol AI',
    tone: 'blue',
  },
  {
    mode: 'tactical',
    title: 'Tactical · Captain',
    desc: 'Captures & defense',
    tone: 'blue',
  },
  {
    mode: 'advanced',
    title: 'Advanced · Major',
    desc: '2-move forks & chokes',
    tone: 'amber',
  },
  {
    mode: 'insane',
    title: 'Insane · Warlord',
    desc: 'Ruthless lookahead AI',
    tone: 'red',
  },
];

const SIZE_OPTIONS: {
  size: BoardSize;
  label: string;
  title: string;
}[] = [
  { size: 9, label: '9×9', title: 'Blitz' },
  { size: 13, label: '13×13', title: 'Classic' },
  { size: 19, label: '19×19', title: 'Tourney' },
  { size: 25, label: '25×25', title: 'Brigade' },
  { size: 31, label: '31×31', title: 'Theater' },
  { size: 39, label: '39×39', title: 'Conquest' },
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
  const [commandPulseAt, setCommandPulseAt] = useState(0);
  const [step, setStep] = useState<MenuStep>('mode');
  const [matchType, setMatchType] = useState<'ai' | 'pvp'>(
    selectedMode === 'pvp' ? 'pvp' : 'ai'
  );
  const [lastAiDifficulty, setLastAiDifficulty] = useState<AIDifficulty>(
    selectedMode === 'pvp' ? 'tactical' : selectedMode
  );

  const pulseGeneral = () => setCommandPulseAt(Date.now());

  const handleChooseAI = () => {
    pulseGeneral();
    setMatchType('ai');
    if (selectedMode === 'pvp') {
      onSelectMode(lastAiDifficulty);
    }
    setStep('difficulty');
  };

  const handleChoosePvP = () => {
    pulseGeneral();
    setMatchType('pvp');
    onSelectMode('pvp');
    setStep('setup');
  };

  const handleChooseDifficulty = (diff: AIDifficulty) => {
    pulseGeneral();
    setMatchType('ai');
    setLastAiDifficulty(diff);
    onSelectMode(diff);
    setStep('setup');
  };

  const handleStepBack = () => {
    if (step === 'setup') {
      setStep(matchType === 'ai' ? 'difficulty' : 'mode');
    } else if (step === 'difficulty') {
      setStep('mode');
    }
  };

  const activeDiffMeta = AI_DIFFICULTY_OPTIONS.find((d) => d.mode === selectedMode);

  const stepIndex =
    step === 'mode' ? 1 : step === 'difficulty' ? 2 : matchType === 'ai' ? 3 : 2;
  const totalSteps = matchType === 'pvp' && step === 'setup' ? 2 : 3;

  return (
    <div className="relative flex min-h-[100dvh] w-full flex-col items-center justify-between overflow-y-auto bg-[#03060c] px-3 py-3 text-slate-100 select-none sm:justify-center sm:px-4 sm:py-6">
      {/* Live Animated Battlefield Diorama & Flanking Generals */}
      <MenuStageBackdrop
        variant="menu"
        era={selectedEra}
        view={selectedView}
        commandPulseAt={commandPulseAt}
      />
      <div className="game-sunburst pointer-events-none fixed inset-0 z-0 opacity-60" />
      <div className="tactical-scanlines pointer-events-none fixed inset-0 z-0 opacity-40" />

      {/* Tactile Glossy Utility Tiles */}
      <div className="relative z-20 mb-1 flex w-full max-w-md items-center justify-end gap-1.5 sm:fixed sm:top-4 sm:right-4 sm:mb-0 sm:w-auto">
        <button
          type="button"
          onClick={onCopyShareLink}
          className="arcade-btn arcade-slate hidden items-center gap-1 rounded-xl px-2.5 py-1.5 font-mono text-[11px] font-bold text-slate-100 sm:flex"
          title="Copy match link"
        >
          {linkCopied ? (
            <>
              <Check className="h-3.5 w-3.5 text-lime-300" />
              <span className="text-lime-200">COPIED</span>
            </>
          ) : (
            <>
              <Link2 className="h-3.5 w-3.5 text-sky-300" />
              <span>SHARE</span>
            </>
          )}
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleMusic}
            className={`arcade-btn flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 font-mono text-[11px] font-bold ${
              musicEnabled ? 'arcade-blue text-white' : 'arcade-slate text-slate-400'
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
            className="arcade-btn arcade-slate rounded-xl p-1.5 text-slate-100"
            aria-label="Next 8-bit track"
            title="Skip to next 8-bit track"
          >
            <SkipForward className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleSound}
          className={`arcade-btn rounded-xl p-1.5 ${
            soundEnabled ? 'arcade-amber text-slate-950' : 'arcade-slate text-slate-400'
          }`}
          aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
          title={soundEnabled ? 'SFX On' : 'SFX Muted'}
        >
          {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
        </button>
      </div>

      {/* Centered Game Hub Stack */}
      <div className="relative z-10 mb-auto flex w-full max-w-md flex-col items-center pt-1 sm:mb-0 sm:pt-0">
        {/* Bold Chiseled Game Logo + Ribbon Crest */}
        <div className="mb-3 flex flex-col items-center text-center">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-slate-950 bg-gradient-to-b from-amber-300 to-orange-500 shadow-[inset_0_2px_0_rgba(255,255,255,0.6),0_3px_0_#78350f]">
              <Crosshair className="h-5 w-5 stroke-[2.5] text-slate-950" />
            </div>
            <h1 className="game-logo-text text-3xl font-black tracking-[0.06em] text-white uppercase sm:text-4xl">
              Dot <span className="text-sky-400">Soldiers</span>
            </h1>
          </div>

          <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-full border-2 border-slate-950 bg-gradient-to-b from-rose-500 to-red-700 px-3 py-0.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_2px_0_#4c0519]">
            <Star className="h-2.5 w-2.5 fill-amber-300 text-amber-300" />
            <span className="font-mono text-[9.5px] font-black tracking-[0.2em] text-amber-100 uppercase">
              Soviet Nostalgia
            </span>
            <Star className="h-2.5 w-2.5 fill-amber-300 text-amber-300" />
          </div>
        </div>

        {/* Semi-Transparent Frosted Step-by-Step Game Wizard Card */}
        <div className="w-full rounded-3xl border-2 border-cyan-300/35 bg-[#061226]/42 p-3.5 shadow-[0_14px_45px_rgba(2,6,23,0.55)] backdrop-blur-[5px] sm:p-4">
          {/* Card Step Header + Back Navigation */}
          <div className="mb-3 flex items-center justify-between border-b border-cyan-300/20 pb-2.5">
            <div className="flex items-center gap-2">
              {step !== 'mode' && (
                <button
                  type="button"
                  onClick={handleStepBack}
                  className="arcade-btn arcade-slate flex items-center gap-1 rounded-xl px-2.5 py-1 font-mono text-[10px] font-black text-white uppercase"
                >
                  <ArrowLeft className="h-3 w-3 text-sky-300" />
                  <span>Back</span>
                </button>
              )}
              <span className="font-mono text-xs font-black tracking-wider text-amber-300 uppercase">
                {step === 'mode'
                  ? '1 · Select Game Mode'
                  : step === 'difficulty'
                    ? '2 · AI Difficulty'
                    : `${stepIndex} · Battlefield Setup`}
              </span>
            </div>

            <div className="flex items-center gap-1">
              {Array.from({ length: totalSteps }, (_, idx) => {
                const n = idx + 1;
                const active = n === stepIndex;
                const done = n < stepIndex;
                return (
                  <span
                    key={n}
                    className={`h-2 rounded-full transition-all ${
                      active
                        ? 'w-5 bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.7)]'
                        : done
                          ? 'w-2 bg-sky-400'
                          : 'w-2 bg-slate-600/80'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* STEP 1: SELECT GAME MODE (VS AI or 2P PASS & PLAY) */}
          {step === 'mode' && (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleChooseAI}
                className={`arcade-btn ${
                  selectedMode !== 'pvp'
                    ? 'arcade-blue ring-2 ring-amber-300/90'
                    : 'arcade-glass hover:brightness-115'
                } group flex w-full items-center justify-between rounded-full px-3 py-2 text-left`}
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-950/50 bg-white text-sky-700 shadow-[inset_0_-2px_0_rgba(148,163,184,0.45)]">
                    <Bot className="h-5 w-5 stroke-[2.4]" />
                  </div>
                  <div className="leading-tight">
                    <span className="block text-sm font-black tracking-wide text-white uppercase drop-shadow-[0_1px_1px_rgba(0,0,0,0.65)] sm:text-base">
                      Single Player · vs AI
                    </span>
                    <span className="block text-[11px] font-semibold text-white/85">
                      Choose AI commander difficulty
                    </span>
                  </div>
                </div>
                <ChevronRight className="mr-1 h-5 w-5 shrink-0 stroke-[3] text-white/90 transition group-hover:translate-x-0.5" />
              </button>

              <button
                type="button"
                onClick={handleChoosePvP}
                className={`arcade-btn ${
                  selectedMode === 'pvp'
                    ? 'arcade-green ring-2 ring-amber-300/90'
                    : 'arcade-glass hover:brightness-115'
                } group flex w-full items-center justify-between rounded-full px-3 py-2 text-left`}
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-950/50 bg-white text-emerald-700 shadow-[inset_0_-2px_0_rgba(148,163,184,0.45)]">
                    <Users className="h-5 w-5 stroke-[2.4]" />
                  </div>
                  <div className="leading-tight">
                    <span className="block text-sm font-black tracking-wide text-white uppercase drop-shadow-[0_1px_1px_rgba(0,0,0,0.65)] sm:text-base">
                      Pass &amp; Play · 2P
                    </span>
                    <span className="block text-[11px] font-semibold text-white/85">
                      2 commanders on one screen
                    </span>
                  </div>
                </div>
                <ChevronRight className="mr-1 h-5 w-5 shrink-0 stroke-[3] text-white/90 transition group-hover:translate-x-0.5" />
              </button>

              <div className="flex items-center justify-between gap-2 pt-1.5">
                <button
                  type="button"
                  onClick={onOpenRules}
                  className="arcade-btn arcade-slate flex w-full items-center justify-center gap-1.5 rounded-2xl px-4 py-2 font-mono text-xs font-black tracking-wider text-amber-200 uppercase"
                  title="Rules & Field Manual"
                >
                  <BookOpen className="h-4 w-4 text-amber-300" />
                  <span>Field Manual &amp; Rules</span>
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: AI DIFFICULTY */}
          {step === 'difficulty' && (
            <div className="space-y-2">
              {AI_DIFFICULTY_OPTIONS.map((opt) => {
                const active = selectedMode === opt.mode;
                const colorClass = active
                  ? opt.tone === 'amber'
                    ? 'arcade-amber ring-2 ring-amber-200/90'
                    : opt.tone === 'red'
                      ? 'arcade-red ring-2 ring-amber-300/90'
                      : 'arcade-blue ring-2 ring-amber-300/90'
                  : 'arcade-glass hover:brightness-115';

                const medallionRing =
                  opt.tone === 'amber'
                    ? 'text-amber-700'
                    : opt.tone === 'red'
                      ? 'text-rose-700'
                      : 'text-sky-700';

                const isLightText = !(active && opt.tone === 'amber');

                return (
                  <button
                    key={opt.mode}
                    type="button"
                    onClick={() => handleChooseDifficulty(opt.mode)}
                    className={`arcade-btn ${colorClass} group flex w-full items-center justify-between rounded-full px-2.5 py-1.5 text-left`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-950/50 bg-white shadow-[inset_0_-2px_0_rgba(148,163,184,0.45)] ${medallionRing}`}
                      >
                        {opt.mode === 'insane' ? (
                          <Flame className="h-4 w-4 stroke-[2.4]" />
                        ) : opt.mode === 'advanced' ? (
                          <Swords className="h-4 w-4 stroke-[2.4]" />
                        ) : (
                          <Bot className="h-4 w-4 stroke-[2.4]" />
                        )}
                      </div>
                      <div className="leading-tight">
                        <span
                          className={`block text-xs font-black tracking-wide uppercase sm:text-sm ${
                            isLightText
                              ? 'text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.65)]'
                              : 'text-slate-950'
                          }`}
                        >
                          {opt.title}
                        </span>
                        <span
                          className={`block text-[10.5px] font-semibold ${
                            isLightText ? 'text-white/80' : 'text-slate-900/80'
                          }`}
                        >
                          {opt.desc}
                        </span>
                      </div>
                    </div>
                    <ChevronRight
                      className={`mr-1 h-4 w-4 shrink-0 stroke-[3] transition group-hover:translate-x-0.5 ${
                        isLightText ? 'text-white/90' : 'text-slate-950'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          )}

          {/* STEP 3: SIZE, VIEW, ERA & START BATTLE */}
          {step === 'setup' && (
            <div className="space-y-3">
              {/* Chosen Matchup Pill Summary */}
              <div className="flex items-center justify-between rounded-2xl border border-cyan-300/25 bg-slate-950/55 px-3 py-1.5 font-mono text-[10.5px]">
                <span className="font-bold text-slate-300 uppercase">Commander</span>
                <span className="font-black text-sky-300 uppercase">
                  {selectedMode === 'pvp'
                    ? 'Pass & Play (2P)'
                    : `vs AI · ${activeDiffMeta?.title ?? selectedMode}`}
                </span>
              </div>

              {/* Grid Size */}
              <div>
                <div className="mb-1 flex items-center justify-between px-1 font-mono text-[10px] font-bold tracking-wider uppercase">
                  <span className="text-slate-200">Grid Size</span>
                  <span className="rounded-full bg-slate-950/60 px-2 py-0.5 text-amber-300">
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
                        className={`arcade-btn rounded-xl py-1.5 font-mono text-[11px] font-black ${
                          active
                            ? 'arcade-amber text-slate-950'
                            : 'arcade-glass text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Perspective & Troop Era Toggle Pills */}
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <span className="block px-1 font-mono text-[9.5px] font-bold tracking-wider text-slate-300 uppercase">
                    View
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => onSelectView('2d')}
                      className={`arcade-btn flex items-center justify-center gap-1 rounded-xl py-1.5 font-mono text-[10px] font-black uppercase ${
                        selectedView === '2d'
                          ? 'arcade-blue text-white'
                          : 'arcade-glass text-slate-300'
                      }`}
                    >
                      <Layers className="h-3 w-3" />
                      <span>2D</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectView('3d')}
                      className={`arcade-btn flex items-center justify-center gap-1 rounded-xl py-1.5 font-mono text-[10px] font-black uppercase ${
                        selectedView === '3d'
                          ? 'arcade-amber text-slate-950'
                          : 'arcade-glass text-slate-300'
                      }`}
                    >
                      <Box className="h-3 w-3" />
                      <span>3D</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="block px-1 font-mono text-[9.5px] font-bold tracking-wider text-slate-300 uppercase">
                    Troop Era
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        pulseGeneral();
                        onSelectEra('modern');
                      }}
                      className={`arcade-btn flex items-center justify-center gap-1 rounded-xl py-1.5 font-mono text-[10px] font-black uppercase ${
                        selectedEra === 'modern'
                          ? 'arcade-blue text-white'
                          : 'arcade-glass text-slate-300'
                      }`}
                    >
                      <Crosshair className="h-3 w-3" />
                      <span>Modern</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        pulseGeneral();
                        onSelectEra('classic');
                      }}
                      className={`arcade-btn flex items-center justify-center gap-1 rounded-xl py-1.5 font-mono text-[10px] font-black uppercase ${
                        selectedEra === 'classic'
                          ? 'arcade-amber text-slate-950'
                          : 'arcade-glass text-slate-300'
                      }`}
                    >
                      <Shield className="h-3 w-3" />
                      <span>17–18c</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Primary Play Action + Field Manual */}
              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onStartMatch}
                  className="arcade-btn arcade-gold flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 py-3 text-sm font-black tracking-[0.1em] text-slate-950 uppercase sm:px-6 sm:text-base sm:tracking-[0.14em]"
                >
                  <Play className="h-4 w-4 shrink-0 fill-slate-950 sm:h-5 sm:w-5" />
                  <span>Start Battle!</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenRules}
                  className="arcade-btn arcade-slate flex items-center justify-center gap-1.5 rounded-2xl px-4 py-3 font-mono text-xs font-black tracking-wider text-amber-200 uppercase"
                  title="Rules & Field Manual"
                >
                  <BookOpen className="h-4 w-4 text-amber-300" />
                  <span>Rules</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
