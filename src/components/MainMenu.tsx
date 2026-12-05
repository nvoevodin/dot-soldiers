import React, { useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Box,
  Check,
  ChevronRight,
  Crosshair,
  Crown,
  Eye,
  Flame,
  Languages,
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
  Zap,
} from 'lucide-react';
import type { TrackInfo } from '../audio/music';
import { sfx } from '../audio/sfx';
import { getTranslations } from '../i18n/translations';
import type {
  AIDifficulty,
  BoardEra,
  BoardSize,
  BoardView,
  GameMode,
  Language,
} from '../types/game';
import { MenuStageBackdrop } from './MenuStageBackdrop';

interface MainMenuProps {
  selectedSize: BoardSize;
  selectedMode: GameMode;
  selectedView: BoardView;
  selectedEra: BoardEra;
  selectedLang: Language;
  selectedPlayerCount: number;
  selectedDemoMode: boolean;
  selectedAiDifficulty: AIDifficulty;
  soundEnabled: boolean;
  musicEnabled: boolean;
  trackInfo: TrackInfo;
  linkCopied: boolean;
  onSelectSize: (size: BoardSize) => void;
  onSelectMode: (mode: GameMode) => void;
  onSelectView: (view: BoardView) => void;
  onSelectEra: (era: BoardEra) => void;
  onSelectLang: (lang: Language) => void;
  onSelectPlayerCount: (count: number) => void;
  onSelectDemoMode: (demo: boolean) => void;
  onSelectAiDifficulty: (diff: AIDifficulty) => void;
  onToggleSound: () => void;
  onToggleMusic: () => void;
  onNextTrack: () => void;
  onOpenRules: () => void;
  onCopyShareLink: () => void;
  onStartMatch: () => void;
}

type MenuStep = 'mode' | 'difficulty' | 'specialConfig' | 'setup';
type MatchFamily = 'ai' | 'pvp' | 'royale' | 'realtime';

const AI_DIFFICULTY_META: {
  mode: AIDifficulty;
  tone: 'blue' | 'amber' | 'red';
}[] = [
  { mode: 'easy', tone: 'blue' },
  { mode: 'tactical', tone: 'blue' },
  { mode: 'advanced', tone: 'amber' },
  { mode: 'insane', tone: 'red' },
];

const SIZE_OPTIONS: {
  size: BoardSize;
  label: string;
}[] = [
  { size: 9, label: '9×9' },
  { size: 13, label: '13×13' },
  { size: 19, label: '19×19' },
  { size: 25, label: '25×25' },
  { size: 31, label: '31×31' },
  { size: 39, label: '39×39' },
];

export const MainMenu: React.FC<MainMenuProps> = ({
  selectedSize,
  selectedMode,
  selectedView,
  selectedEra,
  selectedLang,
  selectedPlayerCount,
  selectedDemoMode,
  selectedAiDifficulty,
  soundEnabled,
  musicEnabled,
  trackInfo,
  linkCopied,
  onSelectSize,
  onSelectMode,
  onSelectView,
  onSelectEra,
  onSelectLang,
  onSelectPlayerCount,
  onSelectDemoMode,
  onSelectAiDifficulty,
  onToggleSound,
  onToggleMusic,
  onNextTrack,
  onOpenRules,
  onCopyShareLink,
  onStartMatch,
}) => {
  const t = getTranslations(selectedLang);
  const activeSizeMeta = SIZE_OPTIONS.find((s) => s.size === selectedSize);
  const [commandPulseAt, setCommandPulseAt] = useState(0);
  const [step, setStep] = useState<MenuStep>('mode');
  const [matchFamily, setMatchFamily] = useState<MatchFamily>(
    selectedMode === 'pvp'
      ? 'pvp'
      : selectedMode === 'royale'
        ? 'royale'
        : selectedMode === 'realtime'
          ? 'realtime'
          : 'ai'
  );
  const [lastAiDifficulty, setLastAiDifficulty] = useState<AIDifficulty>(
    selectedMode === 'easy' ||
      selectedMode === 'tactical' ||
      selectedMode === 'advanced' ||
      selectedMode === 'insane'
      ? selectedMode
      : 'insane'
  );

  const pulseGeneral = () => setCommandPulseAt(Date.now());

  const handleChooseAI = () => {
    sfx.playUiTap();
    pulseGeneral();
    setMatchFamily('ai');
    onSelectDemoMode(false);
    if (
      selectedMode === 'pvp' ||
      selectedMode === 'royale' ||
      selectedMode === 'realtime'
    ) {
      onSelectMode(lastAiDifficulty);
    }
    setStep('difficulty');
  };

  const handleChoosePvP = () => {
    sfx.playUiTap();
    pulseGeneral();
    setMatchFamily('pvp');
    onSelectDemoMode(false);
    onSelectMode('pvp');
    setStep('setup');
  };

  const handleChooseRoyale = () => {
    sfx.playUiTap();
    pulseGeneral();
    setMatchFamily('royale');
    onSelectMode('royale');
    if (selectedPlayerCount < 3 || selectedPlayerCount > 6) {
      onSelectPlayerCount(4);
    }
    setStep('specialConfig');
  };

  const handleChooseRealtime = () => {
    sfx.playUiTap();
    pulseGeneral();
    setMatchFamily('realtime');
    onSelectMode('realtime');
    if (![2, 4, 6].includes(selectedPlayerCount)) {
      onSelectPlayerCount(4);
    }
    setStep('specialConfig');
  };

  const handleChooseDifficulty = (diff: AIDifficulty) => {
    sfx.playUiTap();
    pulseGeneral();
    setMatchFamily('ai');
    setLastAiDifficulty(diff);
    onSelectAiDifficulty(diff);
    onSelectMode(diff);
    setStep('setup');
  };

  const handleStepBack = () => {
    sfx.playUiTap();
    if (step === 'setup') {
      if (matchFamily === 'ai') setStep('difficulty');
      else if (matchFamily === 'royale' || matchFamily === 'realtime') setStep('specialConfig');
      else setStep('mode');
    } else if (step === 'difficulty' || step === 'specialConfig') {
      setStep('mode');
    }
  };

  const stepIndex =
    step === 'mode'
      ? 1
      : step === 'difficulty' || step === 'specialConfig'
        ? 2
        : matchFamily === 'pvp'
          ? 2
          : 3;
  const totalSteps = matchFamily === 'pvp' && step === 'setup' ? 2 : 3;

  const commanderSummary =
    selectedMode === 'pvp'
      ? t.passAndPlayShort
      : selectedMode === 'royale'
        ? t.royaleBadge(selectedPlayerCount, selectedDemoMode)
        : selectedMode === 'realtime'
          ? t.realtimeBadge(selectedPlayerCount, selectedDemoMode)
          : `${t.vsAiPrefix} · ${t.difficulties[selectedMode].title}`;

  const playerCountOptions = matchFamily === 'royale' ? [3, 4, 5, 6] : [2, 4, 6];

  return (
    <div className="relative flex min-h-[100dvh] w-full flex-col items-center justify-between overflow-y-auto bg-[#03060c] px-3 py-3 text-slate-100 select-none sm:justify-center sm:px-4 sm:py-6">
      {/* Live Animated Battlefield Diorama & Flanking Generals */}
      <MenuStageBackdrop
        variant="menu"
        era={selectedEra}
        view={selectedView}
        lang={selectedLang}
        commandPulseAt={commandPulseAt}
      />
      <div className="game-sunburst pointer-events-none fixed inset-0 z-0 opacity-60" />
      <div className="tactical-scanlines pointer-events-none fixed inset-0 z-0 opacity-40" />

      {/* Tactile Glossy Utility Tiles */}
      <div className="relative z-20 mb-1 flex w-full max-w-md items-center justify-end gap-1.5 sm:fixed sm:top-4 sm:right-4 sm:mb-0 sm:w-auto">
        <button
          type="button"
          onClick={() => {
            sfx.playUiTap();
            onSelectLang(selectedLang === 'en' ? 'ru' : 'en');
          }}
          className="arcade-btn arcade-slate flex items-center gap-1 rounded-xl px-2.5 py-1.5 font-mono text-[11px] font-black text-amber-200"
          title="Switch Language (English / Русский)"
          aria-label="Toggle Language"
        >
          <Languages className="h-3.5 w-3.5 text-sky-300" />
          <span>{selectedLang === 'ru' ? 'RU' : 'EN'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            sfx.playUiTap();
            onCopyShareLink();
          }}
          className="arcade-btn arcade-slate hidden items-center gap-1 rounded-xl px-2.5 py-1.5 font-mono text-[11px] font-bold text-slate-100 sm:flex"
          title="Copy match link"
        >
          {linkCopied ? (
            <>
              <Check className="h-3.5 w-3.5 text-lime-300" />
              <span className="text-lime-200">{t.copied}</span>
            </>
          ) : (
            <>
              <Link2 className="h-3.5 w-3.5 text-sky-300" />
              <span>{t.share}</span>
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
            <span className="sm:hidden">{t.bgmShort}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              sfx.playUiTap();
              onNextTrack();
            }}
            className="arcade-btn arcade-slate rounded-xl p-1.5 text-slate-100"
            aria-label={t.nextTrackTitle}
            title={t.nextTrackTitle}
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
          aria-label={soundEnabled ? t.sfxOn : t.sfxMuted}
          title={soundEnabled ? t.sfxOn : t.sfxMuted}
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
              {t.brandTop} <span className="text-sky-400">{t.brandBottom}</span>
            </h1>
          </div>

          <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-full border-2 border-slate-950 bg-gradient-to-b from-rose-500 to-red-700 px-3 py-0.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_2px_0_#4c0519]">
            <Star className="h-2.5 w-2.5 fill-amber-300 text-amber-300" />
            <span className="font-mono text-[9.5px] font-black tracking-[0.2em] text-amber-100 uppercase">
              {t.studioShort}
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
                  <span>{t.back}</span>
                </button>
              )}
              <span className="font-mono text-xs font-black tracking-wider text-amber-300 uppercase">
                {step === 'mode'
                  ? t.step1Title
                  : step === 'difficulty'
                    ? t.step2Title
                    : step === 'specialConfig'
                      ? matchFamily === 'royale'
                        ? t.step2RoyaleTitle
                        : t.step2RealtimeTitle
                      : t.stepSetupTitle(stepIndex)}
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

          {/* STEP 1: SELECT GAME MODE (1v1 AI, 2P PASS & PLAY, BATTLE ROYALE, REAL-TIME) */}
          {step === 'mode' && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={handleChooseAI}
                className={`arcade-btn ${
                  selectedMode !== 'pvp' && selectedMode !== 'royale' && selectedMode !== 'realtime'
                    ? 'arcade-blue ring-2 ring-amber-300/90'
                    : 'arcade-glass hover:brightness-115'
                } group flex w-full items-center justify-between rounded-full px-3 py-1.5 text-left`}
              >
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-950/50 bg-white text-sky-700 shadow-[inset_0_-2px_0_rgba(148,163,184,0.45)]">
                    <Bot className="h-4 w-4 stroke-[2.4]" />
                  </div>
                  <div className="leading-tight">
                    <span className="block text-xs font-black tracking-wide text-white uppercase drop-shadow-[0_1px_1px_rgba(0,0,0,0.65)] sm:text-sm">
                      {t.singlePlayerTitle}
                    </span>
                    <span className="block text-[10.5px] font-semibold text-white/85">
                      {t.singlePlayerDesc}
                    </span>
                  </div>
                </div>
                <ChevronRight className="mr-1 h-4 w-4 shrink-0 stroke-[3] text-white/90 transition group-hover:translate-x-0.5" />
              </button>

              <button
                type="button"
                onClick={handleChoosePvP}
                className={`arcade-btn ${
                  selectedMode === 'pvp'
                    ? 'arcade-green ring-2 ring-amber-300/90'
                    : 'arcade-glass hover:brightness-115'
                } group flex w-full items-center justify-between rounded-full px-3 py-1.5 text-left`}
              >
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-950/50 bg-white text-emerald-700 shadow-[inset_0_-2px_0_rgba(148,163,184,0.45)]">
                    <Users className="h-4 w-4 stroke-[2.4]" />
                  </div>
                  <div className="leading-tight">
                    <span className="block text-xs font-black tracking-wide text-white uppercase drop-shadow-[0_1px_1px_rgba(0,0,0,0.65)] sm:text-sm">
                      {t.passAndPlayTitle}
                    </span>
                    <span className="block text-[10.5px] font-semibold text-white/85">
                      {t.passAndPlayDesc}
                    </span>
                  </div>
                </div>
                <ChevronRight className="mr-1 h-4 w-4 shrink-0 stroke-[3] text-white/90 transition group-hover:translate-x-0.5" />
              </button>

              <button
                type="button"
                onClick={handleChooseRoyale}
                className={`arcade-btn ${
                  selectedMode === 'royale'
                    ? 'arcade-amber ring-2 ring-amber-200/90'
                    : 'arcade-glass hover:brightness-115'
                } group flex w-full items-center justify-between rounded-full px-3 py-1.5 text-left`}
              >
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-950/50 bg-white text-amber-600 shadow-[inset_0_-2px_0_rgba(148,163,184,0.45)]">
                    <Crown className="h-4 w-4 stroke-[2.4]" />
                  </div>
                  <div className="leading-tight">
                    <span
                      className={`block text-xs font-black tracking-wide uppercase sm:text-sm ${
                        selectedMode === 'royale'
                          ? 'text-slate-950'
                          : 'text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.65)]'
                      }`}
                    >
                      {t.royaleTitle}
                    </span>
                    <span
                      className={`block text-[10.5px] font-semibold ${
                        selectedMode === 'royale' ? 'text-slate-900/80' : 'text-white/85'
                      }`}
                    >
                      {t.royaleDesc}
                    </span>
                  </div>
                </div>
                <ChevronRight
                  className={`mr-1 h-4 w-4 shrink-0 stroke-[3] transition group-hover:translate-x-0.5 ${
                    selectedMode === 'royale' ? 'text-slate-950' : 'text-white/90'
                  }`}
                />
              </button>

              <button
                type="button"
                onClick={handleChooseRealtime}
                className={`arcade-btn ${
                  selectedMode === 'realtime'
                    ? 'arcade-red ring-2 ring-amber-300/90'
                    : 'arcade-glass hover:brightness-115'
                } group flex w-full items-center justify-between rounded-full px-3 py-1.5 text-left`}
              >
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-950/50 bg-white text-rose-600 shadow-[inset_0_-2px_0_rgba(148,163,184,0.45)]">
                    <Zap className="h-4 w-4 stroke-[2.4]" />
                  </div>
                  <div className="leading-tight">
                    <span className="block text-xs font-black tracking-wide text-white uppercase drop-shadow-[0_1px_1px_rgba(0,0,0,0.65)] sm:text-sm">
                      {t.realtimeTitle}
                    </span>
                    <span className="block text-[10.5px] font-semibold text-white/85">
                      {t.realtimeDesc}
                    </span>
                  </div>
                </div>
                <ChevronRight className="mr-1 h-4 w-4 shrink-0 stroke-[3] text-white/90 transition group-hover:translate-x-0.5" />
              </button>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    sfx.playUiTap();
                    onOpenRules();
                  }}
                  className="arcade-btn arcade-slate flex w-full items-center justify-center gap-1.5 rounded-2xl px-4 py-2 font-mono text-xs font-black tracking-wider text-amber-200 uppercase"
                  title={t.fieldManualAndRules}
                >
                  <BookOpen className="h-4 w-4 text-amber-300" />
                  <span>{t.fieldManualAndRules}</span>
                </button>
              </div>
            </div>
          )}

          {/* STEP 2A: CLASSIC 1v1 AI DIFFICULTY */}
          {step === 'difficulty' && (
            <div className="space-y-2">
              {AI_DIFFICULTY_META.map((opt) => {
                const active = selectedMode === opt.mode;
                const meta = t.difficulties[opt.mode];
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
                          {meta.title}
                        </span>
                        <span
                          className={`block text-[10.5px] font-semibold ${
                            isLightText ? 'text-white/80' : 'text-slate-900/80'
                          }`}
                        >
                          {meta.desc}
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

          {/* STEP 2B: BATTLE ROYALE & REAL-TIME CONFIGURATION + AI DEMO MODE */}
          {step === 'specialConfig' && (
            <div className="space-y-3">
              {/* Faction Count */}
              <div>
                <p className="mb-1.5 px-1 font-mono text-[10px] font-bold tracking-wider text-slate-200 uppercase">
                  {t.factionsCountLabel}
                </p>
                <div className="grid grid-cols-4 gap-1.5">
                  {playerCountOptions.map((n) => {
                    const active = selectedPlayerCount === n;
                    return (
                      <button
                        key={n}
                        type="button"
                        onClick={() => {
                          sfx.playUiTap();
                          onSelectPlayerCount(n);
                        }}
                        className={`arcade-btn rounded-xl py-2 font-mono text-xs font-black ${
                          active
                            ? 'arcade-amber text-slate-950'
                            : 'arcade-glass text-slate-200'
                        }`}
                      >
                        {n}P
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Control Mode: Play vs AI vs Watch AI Demo */}
              <div>
                <p className="mb-1.5 px-1 font-mono text-[10px] font-bold tracking-wider text-slate-200 uppercase">
                  {t.participationLabel}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      sfx.playUiTap();
                      onSelectDemoMode(false);
                    }}
                    className={`arcade-btn flex items-center justify-center gap-1.5 rounded-2xl py-2 font-mono text-[11px] font-black uppercase ${
                      !selectedDemoMode
                        ? 'arcade-blue text-white'
                        : 'arcade-glass text-slate-300'
                    }`}
                  >
                    <Users className="h-3.5 w-3.5" />
                    <span>{t.playVsAiOpt}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      sfx.playUiTap();
                      onSelectDemoMode(true);
                    }}
                    className={`arcade-btn flex items-center justify-center gap-1.5 rounded-2xl py-2 font-mono text-[11px] font-black uppercase ${
                      selectedDemoMode
                        ? 'arcade-green text-white ring-2 ring-amber-300/80'
                        : 'arcade-glass text-slate-300'
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>{t.watchDemoOpt}</span>
                  </button>
                </div>
                {selectedDemoMode && (
                  <p className="mt-1.5 px-1 font-mono text-[10px] font-semibold text-emerald-300">
                    {t.demoModeHint}
                  </p>
                )}
              </div>

              {/* AI Skill Selector for Bots */}
              <div>
                <p className="mb-1.5 px-1 font-mono text-[10px] font-bold tracking-wider text-slate-200 uppercase">
                  {t.botSkillLabel}
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['tactical', 'advanced', 'insane'] as const).map((diff) => {
                    const active = selectedAiDifficulty === diff;
                    return (
                      <button
                        key={diff}
                        type="button"
                        onClick={() => {
                          sfx.playUiTap();
                          onSelectAiDifficulty(diff);
                        }}
                        className={`arcade-btn rounded-xl py-1.5 font-mono text-[10.5px] font-black uppercase ${
                          active
                            ? diff === 'insane'
                              ? 'arcade-red text-white'
                              : 'arcade-amber text-slate-950'
                            : 'arcade-glass text-slate-200'
                        }`}
                      >
                        {t.modeLabels[diff]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  sfx.playUiTap();
                  setStep('setup');
                }}
                className="arcade-btn arcade-gold flex w-full items-center justify-center gap-2 rounded-full py-2.5 text-sm font-black tracking-[0.12em] text-slate-950 uppercase"
              >
                <span>{t.continueBtn}</span>
                <ChevronRight className="h-4 w-4 stroke-[3]" />
              </button>
            </div>
          )}

          {/* STEP 3: SIZE, VIEW, ERA & START BATTLE */}
          {step === 'setup' && (
            <div className="space-y-3">
              {/* Chosen Matchup Pill Summary */}
              <div className="flex items-center justify-between rounded-2xl border border-cyan-300/25 bg-slate-950/55 px-3 py-1.5 font-mono text-[10.5px]">
                <span className="font-bold text-slate-300 uppercase">{t.commander}</span>
                <span className="font-black text-sky-300 uppercase">{commanderSummary}</span>
              </div>

              {/* Grid Size */}
              <div>
                <div className="mb-1 flex items-center justify-between px-1 font-mono text-[10px] font-bold tracking-wider uppercase">
                  <span className="text-slate-200">{t.gridSize}</span>
                  <span className="rounded-full bg-slate-950/60 px-2 py-0.5 text-amber-300">
                    {activeSizeMeta?.label} · {t.sizeTitles[selectedSize]}
                  </span>
                </div>
                <div className="grid grid-cols-6 gap-1.5" role="group" aria-label={t.gridSize}>
                  {SIZE_OPTIONS.map((opt) => {
                    const active = selectedSize === opt.size;
                    return (
                      <button
                        key={opt.size}
                        type="button"
                        onClick={() => {
                          sfx.playUiTap();
                          onSelectSize(opt.size);
                        }}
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
                    {t.view}
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        sfx.playUiTap();
                        onSelectView('2d');
                      }}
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
                      onClick={() => {
                        sfx.playUiTap();
                        onSelectView('3d');
                      }}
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
                    {t.troopEra}
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        sfx.playUiTap();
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
                      <span>{t.eraModernShort}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        sfx.playUiTap();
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
                      <span>{t.eraClassicShort}</span>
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
                  {selectedDemoMode ? (
                    <Eye className="h-4 w-4 shrink-0 sm:h-5 sm:w-5" />
                  ) : (
                    <Play className="h-4 w-4 shrink-0 fill-slate-950 sm:h-5 sm:w-5" />
                  )}
                  <span>{selectedDemoMode ? t.watchDemoBtn : t.startBattle}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    sfx.playUiTap();
                    onOpenRules();
                  }}
                  className="arcade-btn arcade-slate flex items-center justify-center gap-1.5 rounded-2xl px-4 py-3 font-mono text-xs font-black tracking-wider text-amber-200 uppercase"
                  title={t.fieldManualAndRules}
                >
                  <BookOpen className="h-4 w-4 text-amber-300" />
                  <span>{t.rules}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
