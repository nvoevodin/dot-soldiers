import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Box,
  Check,
  Crosshair,
  Layers,
  Link2,
  Music,
  Radio,
  RotateCcw,
  Settings,
  Shield,
  SkipForward,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { music, type TrackInfo } from './audio/music';
import { sfx } from './audio/sfx';
import { DEFAULT_TILT, type TiltConfig } from './canvas/drawBoard';
import { LaunchScreen } from './components/LaunchScreen';
import { MainMenu } from './components/MainMenu';
import { RulesModal } from './components/RulesModal';
import { CAMERA_PRESETS, TacticalBoardCanvas } from './components/TacticalBoardCanvas';
import { computeAIMove } from './engine/ai';
import {
  applyMove,
  createInitialGameState,
  formatCoordLabel,
  passTurn,
  undoLastMove,
} from './engine/rules';
import type {
  BoardEra,
  BoardSize,
  BoardView,
  Coord,
  DeploymentEffect,
  GameMode,
  GameState,
  Player,
} from './types/game';
import { parseUrlConfig, syncUrlConfig } from './utils/urlConfig';

interface TacticalEvent {
  id: string;
  text: string;
  tone: 'blue' | 'red' | 'neutral' | 'capture';
}

type AppScreen = 'launch' | 'menu' | 'game';

const BOARD_LABELS: Record<BoardSize, string> = {
  9: '9×9 Blitz',
  13: '13×13 Classic',
  19: '19×19 Tourney',
  25: '25×25 Brigade',
  31: '31×31 Theater',
  39: '39×39 Conquest',
};

const MODE_LABELS: Record<GameMode, string> = {
  easy: 'AI Easy',
  tactical: 'AI Tactical',
  advanced: 'AI Advanced',
  insane: 'AI Insane',
  pvp: 'Pass & Play',
};

const RED_TEAM_LABELS: Record<GameMode, string> = {
  easy: 'Red AI · Easy',
  tactical: 'Red AI · Tactical',
  advanced: 'Red AI · Advanced',
  insane: 'Red AI · Insane',
  pvp: 'Red Syndicate',
};

function formatCoord(coord: Coord): string {
  return formatCoordLabel(coord);
}

export default function App() {
  const initialConfig = useRef(parseUrlConfig());
  const [screen, setScreen] = useState<AppScreen>('launch');
  const [menuSize, setMenuSize] = useState<BoardSize>(initialConfig.current.board);
  const [menuMode, setMenuMode] = useState<GameMode>(initialConfig.current.mode);
  const [gameState, setGameState] = useState<GameState>(() =>
    createInitialGameState(initialConfig.current.board, initialConfig.current.mode)
  );
  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;
  const [boardView, setBoardView] = useState<BoardView>(initialConfig.current.view);
  const [boardEra, setBoardEra] = useState<BoardEra>(initialConfig.current.era);
  const [boardTilt, setBoardTilt] = useState<TiltConfig>(DEFAULT_TILT);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [musicEnabled, setMusicEnabled] = useState(true);
  const [trackInfo, setTrackInfo] = useState<TrackInfo>(() => music.getCurrentTrackInfo());
  const [rulesOpen, setRulesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [effects, setEffects] = useState<DeploymentEffect[]>([]);
  const [events, setEvents] = useState<TacticalEvent[]>([
    {
      id: 'init',
      text: 'Grid online. Blue Vanguard deploys first.',
      tone: 'neutral',
    },
  ]);

  const pushEvent = useCallback((text: string, tone: TacticalEvent['tone']) => {
    setEvents((prev) => [{ id: `${Date.now()}-${Math.random()}`, text, tone }, ...prev].slice(0, 6));
  }, []);

  // Sync URL query params whenever configuration changes
  useEffect(() => {
    const activeSize = screen === 'game' ? gameState.size : menuSize;
    const activeMode = screen === 'game' ? gameState.mode : menuMode;
    syncUrlConfig(activeSize, activeMode, boardView, boardEra);
  }, [screen, gameState.size, gameState.mode, menuSize, menuMode, boardView, boardEra]);

  // Keep audio engines synced with toggles & start background music on first user gesture
  useEffect(() => {
    sfx.setEnabled(soundEnabled);
  }, [soundEnabled]);

  useEffect(() => {
    music.setEnabled(musicEnabled);
  }, [musicEnabled]);

  useEffect(() => {
    // Persistent multi-event audio unlock for iPhone / iOS Safari (pointerdown alone fails on iOS)
    const unlockOnGesture = () => {
      if (sfx.isRunning() && (!music.isEnabled() || music.isActive())) return;
      sfx.unlock();
      music.unlockAndStart();
    };
    const onVisibility = () => {
      music.handleVisibilityChange(document.hidden);
    };
    const onPageShow = () => {
      music.handleVisibilityChange(false);
    };
    const unsubscribeTrack = music.onTrackChange(setTrackInfo);

    const gestureEvents: (keyof WindowEventMap)[] = [
      'touchstart',
      'touchend',
      'pointerup',
      'click',
      'keydown',
    ];
    for (const evt of gestureEvents) {
      window.addEventListener(evt, unlockOnGesture, { capture: true, passive: true });
    }
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', onPageShow);

    return () => {
      for (const evt of gestureEvents) {
        window.removeEventListener(evt, unlockOnGesture, { capture: true });
      }
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', onPageShow);
      unsubscribeTrack();
      music.stop();
    };
  }, []);

  // Prune expired canvas dispatch/pulse effects periodically
  useEffect(() => {
    if (effects.length === 0) return;
    const timer = window.setTimeout(() => {
      const now = Date.now();
      setEffects((prev) => prev.filter((e) => now - e.startedAt < 1800));
    }, 1850);
    return () => window.clearTimeout(timer);
  }, [effects]);

  const commitMove = useCallback(
    (coord: Coord) => {
      const prev = gameStateRef.current;
      const now = Date.now();
      const result = applyMove(prev, coord, now);
      if (!result.valid) return;

      gameStateRef.current = result.nextState;
      setGameState(result.nextState);

      const mover: Player = prev.activePlayer;
      const teamLabel = mover === 'blue' ? 'BLUE' : prev.mode === 'pvp' ? 'RED' : 'AI RED';
      const isCapture =
        result.capture.capturedCount > 0 || result.capture.liberatedCount > 0;

      setEffects((effs) => [
        ...effs.filter((e) => now - e.startedAt < 1800),
        { coord, player: mover, startedAt: now, isCapture },
      ]);

      sfx.playDeploy(mover);
      if (isCapture) {
        const totalCap = result.capture.capturedCount + result.capture.liberatedCount;
        window.setTimeout(() => {
          sfx.playCapture(totalCap);
        }, 560);
        const parts: string[] = [];
        if (result.capture.capturedCount > 0) {
          parts.push(`+${result.capture.capturedCount} captured`);
        }
        if (result.capture.liberatedCount > 0) {
          parts.push(`${result.capture.liberatedCount} liberated`);
        }
        pushEvent(
          `${teamLabel} sealed perimeter at ${formatCoord(coord)} (${parts.join(', ')})`,
          'capture'
        );
      } else {
        pushEvent(`${teamLabel} deployed at ${formatCoord(coord)}`, mover);
      }

      if (result.nextState.gameOver) {
        window.setTimeout(() => {
          sfx.playGameOver();
        }, 680);
      }
    },
    [pushEvent]
  );

  const handlePass = useCallback(() => {
    const prev = gameStateRef.current;
    if (prev.gameOver) return;
    const mover = prev.activePlayer;
    const teamLabel = mover === 'blue' ? 'BLUE' : prev.mode === 'pvp' ? 'RED' : 'AI RED';
    const next = passTurn(prev);

    gameStateRef.current = next;
    setGameState(next);

    sfx.playPass();
    if (next.gameOver) {
      sfx.playGameOver();
      pushEvent(`${teamLabel} passed — consecutive pass ends match.`, 'neutral');
    } else {
      pushEvent(`${teamLabel} passed turn.`, mover);
    }
  }, [pushEvent]);

  const handleUndo = useCallback(() => {
    const prev = gameStateRef.current;
    if (prev.history.length === 0) return;
    const next = undoLastMove(prev);
    gameStateRef.current = next;
    setGameState(next);
    setEffects((effs) => effs.filter((e) => next.grid[e.coord.r]?.[e.coord.c]?.soldier !== null));
    sfx.playPass();
    pushEvent('Turn reverted via tactical undo.', 'neutral');
  }, [pushEvent]);

  const handleReset = useCallback(
    (nextSize: BoardSize = gameState.size, nextMode: GameMode = gameState.mode) => {
      setEffects([]);
      setGameState(createInitialGameState(nextSize, nextMode));
      setEvents([
        {
          id: `reset-${Date.now()}`,
          text: `New ${nextSize}×${nextSize} match (${MODE_LABELS[nextMode]}). Blue deploys first.`,
          tone: 'neutral',
        },
      ]);
    },
    [gameState.mode, gameState.size]
  );

  const handleCopyShareLink = useCallback(async () => {
    const activeSize = screen === 'game' ? gameState.size : menuSize;
    const activeMode = screen === 'game' ? gameState.mode : menuMode;
    const shareUrl = syncUrlConfig(activeSize, activeMode, boardView, boardEra);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 1800);
    } catch {
      // Clipboard API fallback ignored if unavailable
    }
  }, [boardEra, boardView, gameState.mode, gameState.size, menuMode, menuSize, screen]);

  const handleEnterMenu = useCallback(() => {
    music.unlockAndStart();
    setScreen('menu');
  }, []);

  const handleStartMatch = useCallback(() => {
    music.unlockAndStart();
    sfx.playDeploy('blue');
    handleReset(menuSize, menuMode);
    setScreen('game');
  }, [handleReset, menuMode, menuSize]);

  const handleReturnToMenu = useCallback(() => {
    setMenuSize(gameStateRef.current.size);
    setMenuMode(gameStateRef.current.mode);
    setScreen('menu');
  }, []);

  const isAITurn =
    screen === 'game' &&
    gameState.mode !== 'pvp' &&
    gameState.activePlayer === 'red' &&
    !gameState.gameOver;

  // Trigger AI move after the human's dispatched soldier completes its flight & landing
  useEffect(() => {
    if (!isAITurn) return;

    const delayMs = 580;
    const timer = window.setTimeout(() => {
      const aiMove = computeAIMove(gameState);
      if (aiMove) {
        commitMove(aiMove);
      } else {
        handlePass();
      }
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [isAITurn, gameState, commitMove, handlePass]);

  const canHumanInteract = !gameState.gameOver && !isAITurn;

  if (screen === 'launch') {
    return <LaunchScreen era={boardEra} onComplete={handleEnterMenu} />;
  }

  if (screen === 'menu') {
    return (
      <>
        <MainMenu
          selectedSize={menuSize}
          selectedMode={menuMode}
          selectedView={boardView}
          selectedEra={boardEra}
          soundEnabled={soundEnabled}
          musicEnabled={musicEnabled}
          trackInfo={trackInfo}
          linkCopied={linkCopied}
          onSelectSize={setMenuSize}
          onSelectMode={setMenuMode}
          onSelectView={setBoardView}
          onSelectEra={setBoardEra}
          onToggleSound={() => setSoundEnabled((s) => !s)}
          onToggleMusic={() => setMusicEnabled((m) => !m)}
          onNextTrack={() => music.nextTrack()}
          onOpenRules={() => setRulesOpen(true)}
          onCopyShareLink={handleCopyShareLink}
          onStartMatch={handleStartMatch}
        />
        <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
      </>
    );
  }

  const latestEvent = events[0];

  return (
    <div className="relative flex h-[100dvh] flex-col overflow-hidden bg-[#040812] text-slate-100">
      <div className="tactical-scanlines pointer-events-none fixed inset-0 z-0 opacity-60" />

      {/* Top Game Versus Scoreboard HUD */}
      <header className="relative z-10 px-2 pt-1.5 pb-1 sm:px-5 sm:pt-2.5 sm:pb-1.5">
        <div className="mx-auto grid max-w-[1480px] grid-cols-2 items-stretch gap-1.5 sm:gap-2 lg:grid-cols-[1fr_auto_1fr]">
          {/* Blue Vanguard Banner Plate */}
          <div
            className={`flex items-center justify-between rounded-2xl border-2 px-2.5 py-1.5 transition sm:px-3.5 sm:py-2 ${
              !gameState.gameOver && gameState.activePlayer === 'blue'
                ? 'border-amber-300/90 bg-gradient-to-b from-sky-500/85 via-blue-700/85 to-blue-900/90 shadow-[inset_0_1.5px_0_rgba(255,255,255,0.45),0_3px_0_#082f49,0_0_24px_rgba(56,189,248,0.28)]'
                : 'border-slate-950/90 bg-gradient-to-b from-sky-900/55 to-slate-900/80 shadow-[0_3px_0_#020617]'
            }`}
          >
            <div className="flex items-center gap-2">
              <div
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-slate-950 bg-white shadow-sm sm:h-7 sm:w-7 ${
                  !gameState.gameOver && gameState.activePlayer === 'blue' ? 'animate-pulse' : 'opacity-75'
                }`}
              >
                <span className="h-3 w-3 rounded-full bg-sky-500" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[11px] font-black tracking-wider text-white uppercase drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)] sm:text-xs">
                    <span className="sm:hidden">Blue</span>
                    <span className="hidden sm:inline">Blue Vanguard</span>
                  </span>
                  {!gameState.gameOver && gameState.activePlayer === 'blue' && (
                    <span className="hidden rounded-full border border-slate-950 bg-amber-300 px-2 py-0.5 font-mono text-[9px] font-black text-slate-950 sm:inline">
                      YOUR TURN
                    </span>
                  )}
                </div>
                <p className="font-mono text-[9px] font-semibold text-sky-100/80 sm:text-[10px]">
                  {gameState.activeCounts.blue} <span className="hidden sm:inline">active </span>units
                </p>
              </div>
            </div>
            <div className="text-right">
              <span className="game-logo-text font-mono text-xl font-black text-white sm:text-2xl">
                {String(gameState.scores.blue).padStart(2, '0')}
              </span>
              <span className="hidden font-mono text-[9px] font-bold tracking-widest text-sky-100/90 uppercase sm:block">
                PTS
              </span>
            </div>
          </div>

          {/* Center Game Utility Ribbon */}
          <div className="col-span-2 order-first flex flex-wrap items-center justify-between gap-1.5 rounded-2xl border-2 border-slate-950/90 bg-slate-900/90 px-2.5 py-1 shadow-[inset_0_1px_0_rgba(148,163,184,0.2),0_3px_0_#020617] backdrop-blur-md sm:gap-2 sm:px-3 sm:py-1.5 lg:col-span-1 lg:order-none lg:justify-center">
            <div className="flex items-center gap-1.5 pr-1 sm:gap-2">
              <div className="flex h-6 w-6 items-center justify-center rounded-full border border-slate-950 bg-gradient-to-b from-amber-300 to-orange-500 sm:h-7 sm:w-7">
                <Crosshair className="h-3.5 w-3.5 stroke-[2.5] text-slate-950" />
              </div>
              <div className="leading-tight">
                <div className="flex items-center gap-1.5">
                  <span className="hidden font-mono text-xs font-black tracking-wider text-white uppercase sm:inline">
                    Dot Soldiers
                  </span>
                  <span className="rounded-full border border-slate-950 bg-amber-300 px-2 py-0.5 font-mono text-[10px] font-black text-slate-950">
                    T{gameState.moveCount + 1}
                  </span>
                  <span className="font-mono text-[10px] font-bold text-slate-300 sm:hidden">
                    {gameState.size}×{gameState.size}
                  </span>
                </div>
                <p className="hidden font-mono text-[9px] tracking-wider text-slate-400 uppercase sm:block">
                  {BOARD_LABELS[gameState.size]} · {MODE_LABELS[gameState.mode]}
                </p>
              </div>
            </div>

            <span className="hidden h-6 w-px bg-slate-800 sm:block" />

            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={handleReturnToMenu}
                className="arcade-btn arcade-slate flex items-center gap-1 rounded-xl px-2.5 py-1 font-mono text-[10px] font-black text-white sm:text-[11px]"
                title="Exit to Main Menu"
              >
                <ArrowLeft className="h-3 w-3 text-sky-300" />
                <span>Exit</span>
              </button>

              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="arcade-btn arcade-blue flex items-center gap-1 rounded-xl px-2.5 py-1 font-mono text-[10px] font-black text-white sm:hidden"
                title="Battlefield Settings"
                aria-label="Open Battlefield Settings"
              >
                <Settings className="h-3 w-3" />
                <span>Settings</span>
              </button>

              <div
                className="hidden items-center rounded-xl border border-slate-950 bg-slate-950/90 p-0.5 sm:flex"
                role="group"
                aria-label="Board View Version"
              >
                <button
                  type="button"
                  onClick={() => setBoardView('2d')}
                  className={`flex items-center gap-1 rounded-lg px-2 py-0.5 font-mono text-[10px] font-black transition ${
                    boardView === '2d'
                      ? 'bg-gradient-to-b from-sky-400 to-blue-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title="Main 2D View"
                >
                  <Layers className="h-3 w-3" />
                  <span>2D</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBoardView('3d')}
                  className={`flex items-center gap-1 rounded-lg px-2 py-0.5 font-mono text-[10px] font-black transition ${
                    boardView === '3d'
                      ? 'bg-gradient-to-b from-amber-300 to-orange-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title="3D Command Table"
                >
                  <Box className="h-3 w-3" />
                  <span>3D</span>
                </button>
              </div>

              <div
                className="hidden items-center rounded-xl border border-slate-950 bg-slate-950/90 p-0.5 sm:flex"
                role="group"
                aria-label="Army Era"
              >
                <button
                  type="button"
                  onClick={() => setBoardEra('modern')}
                  className={`rounded-lg px-1.5 py-0.5 font-mono text-[10px] font-black transition ${
                    boardEra === 'modern'
                      ? 'bg-gradient-to-b from-sky-400 to-blue-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title="Modern Tactical Troops"
                >
                  <span className="sm:hidden">Mod</span>
                  <span className="hidden sm:inline">Modern</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBoardEra('classic')}
                  className={`rounded-lg px-1.5 py-0.5 font-mono text-[10px] font-black transition ${
                    boardEra === 'classic'
                      ? 'bg-gradient-to-b from-amber-300 to-orange-500 text-slate-950'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title="Classic 17–18th Century Generals & Musketeers"
                >
                  <span className="sm:hidden">Cls</span>
                  <span className="hidden sm:inline">Classic</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleCopyShareLink}
                className="arcade-btn arcade-slate hidden rounded-xl p-1.5 text-slate-100 sm:inline-flex"
                title={linkCopied ? 'Copied match link!' : 'Copy shareable match URL'}
                aria-label="Share match link"
              >
                {linkCopied ? (
                  <Check className="h-3.5 w-3.5 text-lime-300" />
                ) : (
                  <Link2 className="h-3.5 w-3.5" />
                )}
              </button>

              <div className="hidden items-center gap-0.5 sm:flex">
                <button
                  type="button"
                  onClick={() => setMusicEnabled((m) => !m)}
                  className={`arcade-btn flex items-center gap-1 rounded-xl px-1.5 py-1 font-mono text-[10px] font-black ${
                    musicEnabled ? 'arcade-blue text-white' : 'arcade-slate text-slate-400'
                  }`}
                  aria-label={musicEnabled ? 'Mute background music' : 'Enable background music'}
                  title={`Track ${trackInfo.index + 1}/${trackInfo.total}: ${trackInfo.title}`}
                >
                  <Music className="h-3 w-3" />
                  <span className="hidden sm:inline">
                    {trackInfo.index + 1}/{trackInfo.total}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => music.nextTrack()}
                  className="arcade-btn arcade-slate hidden rounded-xl p-1 text-slate-200 sm:inline-flex"
                  aria-label="Next 8-bit track"
                  title={`Next track (now: ${trackInfo.title})`}
                >
                  <SkipForward className="h-3 w-3" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setSoundEnabled((s) => !s)}
                className={`arcade-btn hidden rounded-xl p-1 sm:inline-flex sm:p-1.5 ${
                  soundEnabled ? 'arcade-amber text-slate-950' : 'arcade-slate text-slate-400'
                }`}
                aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
                title={soundEnabled ? 'SFX On' : 'SFX Muted'}
              >
                {soundEnabled ? <Volume2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" /> : <VolumeX className="h-3 w-3 sm:h-3.5 sm:w-3.5" />}
              </button>

              <button
                type="button"
                onClick={() => setRulesOpen(true)}
                className="arcade-btn arcade-slate flex items-center gap-1 rounded-xl p-1 font-mono text-[10px] font-black text-amber-200 sm:px-2 sm:py-1"
                title="Field Manual & Rules"
                aria-label="Rules"
              >
                <BookOpen className="h-3 w-3 text-amber-300" />
                <span className="hidden sm:inline">Rules</span>
              </button>
            </div>
          </div>

          {/* Red Syndicate / AI Banner Plate */}
          <div
            className={`flex items-center justify-between rounded-2xl border-2 px-2.5 py-1.5 transition sm:px-3.5 sm:py-2 ${
              !gameState.gameOver && gameState.activePlayer === 'red'
                ? 'border-amber-300/90 bg-gradient-to-b from-rose-500/85 via-red-700/85 to-red-950/90 shadow-[inset_0_1.5px_0_rgba(255,255,255,0.4),0_3px_0_#4c0519,0_0_24px_rgba(244,63,94,0.28)]'
                : 'border-slate-950/90 bg-gradient-to-b from-rose-950/55 to-slate-900/80 shadow-[0_3px_0_#020617]'
            }`}
          >
            <div>
              <span className="game-logo-text font-mono text-xl font-black text-white sm:text-2xl">
                {String(gameState.scores.red).padStart(2, '0')}
              </span>
              <span className="hidden font-mono text-[9px] font-bold tracking-widest text-rose-100/90 uppercase sm:block">
                PTS
              </span>
            </div>

            <div className="flex items-center gap-2 text-right">
              <div>
                <div className="flex items-center justify-end gap-1.5">
                  {!gameState.gameOver && gameState.activePlayer === 'red' && (
                    <span className="hidden rounded-full border border-slate-950 bg-amber-300 px-2 py-0.5 font-mono text-[9px] font-black text-slate-950 sm:inline">
                      {isAITurn ? 'THINKING' : 'YOUR TURN'}
                    </span>
                  )}
                  <span className="font-mono text-[11px] font-black tracking-wider text-white uppercase drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)] sm:text-xs">
                    <span className="sm:hidden">{gameState.mode === 'pvp' ? 'Red' : 'Red AI'}</span>
                    <span className="hidden sm:inline">{RED_TEAM_LABELS[gameState.mode]}</span>
                  </span>
                </div>
                <p className="font-mono text-[9px] font-semibold text-rose-100/80 sm:text-[10px]">
                  {gameState.activeCounts.red} <span className="hidden sm:inline">active </span>units
                </p>
              </div>
              <div
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-slate-950 bg-white shadow-sm sm:h-7 sm:w-7 ${
                  !gameState.gameOver && gameState.activePlayer === 'red' ? 'animate-pulse' : 'opacity-75'
                }`}
              >
                <span className="h-3 w-3 rounded-full bg-rose-600" />
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Full-Width Battlefield Arena */}
      <main className="relative z-10 mx-auto flex min-h-0 w-full max-w-[1480px] flex-1 flex-col px-1.5 pb-1.5 sm:px-5 sm:pb-2.5">
        <section className="relative flex min-h-0 flex-1 items-center justify-center">
          <TacticalBoardCanvas
            size={gameState.size}
            view={boardView}
            era={boardEra}
            tilt={boardTilt}
            onChangeTilt={setBoardTilt}
            grid={gameState.grid}
            territories={gameState.territories}
            activePlayer={gameState.activePlayer}
            lastMove={gameState.lastMove}
            effects={effects}
            canInteract={canHumanInteract}
            onDeploy={commitMove}
          />

          {/* Match Over Overlay */}
          {gameState.gameOver && (
            <div className="pointer-events-auto absolute inset-0 z-20 flex items-center justify-center p-4">
              <div className="w-full max-w-sm rounded-3xl border-2 border-amber-300/60 bg-[#07152c]/95 p-6 text-center shadow-[0_20px_60px_rgba(2,6,23,0.9)] backdrop-blur-md">
                <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full border-2 border-slate-950 bg-gradient-to-b from-amber-300 to-orange-500 text-slate-950 shadow-[inset_0_2px_0_rgba(255,255,255,0.6),0_4px_0_#78350f]">
                  <Trophy className="h-7 w-7 stroke-[2.4]" />
                </div>
                <p className="font-mono text-[11px] font-bold tracking-widest text-amber-300 uppercase">
                  Operation Complete
                </p>
                <h2 className="game-logo-text mt-1 text-2xl font-black tracking-wide text-white uppercase">
                  {gameState.winner === 'draw'
                    ? 'Tactical Stalemate'
                    : gameState.winner === 'blue'
                      ? 'Blue Vanguard Wins!'
                      : gameState.mode === 'pvp'
                        ? 'Red Syndicate Wins!'
                        : 'Red AI Wins!'}
                </h2>
                <p className="mt-2 font-mono text-sm font-bold text-slate-200">
                  Blue <span className="text-sky-300">{gameState.scores.blue}</span>
                  {' — '}
                  <span className="text-rose-400">{gameState.scores.red}</span> Red
                </p>

                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleReturnToMenu}
                    className="arcade-btn arcade-slate rounded-full px-4 py-2 font-mono text-xs font-black text-white uppercase"
                  >
                    Exit
                  </button>
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={gameState.history.length === 0}
                    className="arcade-btn arcade-amber rounded-full px-4 py-2 font-mono text-xs font-black text-slate-950 uppercase disabled:opacity-40"
                  >
                    Undo
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReset()}
                    className="arcade-btn arcade-gold rounded-full px-5 py-2 font-mono text-xs font-black text-slate-950 uppercase"
                  >
                    Play Again
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Bottom Floating Tactical Action Dock + Live Radio Ticker */}
        <footer className="mt-1 flex flex-col gap-1.5 sm:mt-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2">
          {/* Live 1-line Radio Comms Ticker */}
          <div
            className={`flex w-full items-center gap-2 rounded-2xl border-2 border-slate-950/80 px-3 py-1.5 font-mono text-[10px] font-bold shadow-[0_2px_0_#020617] sm:max-w-md sm:text-[11px] ${
              latestEvent?.tone === 'capture'
                ? 'bg-amber-500/20 text-amber-200'
                : latestEvent?.tone === 'blue'
                  ? 'bg-sky-900/45 text-sky-200'
                  : latestEvent?.tone === 'red'
                    ? 'bg-rose-900/45 text-rose-200'
                    : 'bg-slate-900/85 text-slate-300'
            }`}
          >
            <Radio className="h-3 w-3 shrink-0 opacity-85 sm:h-3.5 sm:w-3.5" />
            <span className="truncate">{latestEvent?.text}</span>
          </div>

          {/* Match Command Actions */}
          <div className="grid w-full grid-cols-3 items-center gap-1.5 sm:flex sm:w-auto sm:gap-2">
            {gameState.territories.length > 0 && (
              <span className="hidden rounded-full border border-cyan-400/30 bg-slate-900/80 px-3 py-1.5 font-mono text-[10px] font-bold text-cyan-200 md:inline">
                {gameState.territories.length} SECTORS SEALED
              </span>
            )}
            <button
              type="button"
              onClick={handleUndo}
              disabled={gameState.history.length === 0 || isAITurn}
              className="arcade-btn arcade-slate flex min-h-[36px] items-center justify-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-xs font-black text-amber-200 uppercase disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-0 sm:px-4"
            >
              <Undo2 className="h-3.5 w-3.5 text-amber-300" />
              <span>Undo</span>
            </button>

            <button
              type="button"
              onClick={handlePass}
              disabled={gameState.gameOver || isAITurn}
              className={`arcade-btn flex min-h-[36px] items-center justify-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-xs font-black uppercase disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-0 sm:px-4 ${
                gameState.consecutivePasses === 1
                  ? 'arcade-amber text-slate-950'
                  : 'arcade-green text-white'
              }`}
              title="Pass turn (two consecutive passes end the match)"
            >
              <SkipForward className="h-3.5 w-3.5" />
              <span>{gameState.consecutivePasses === 1 ? 'End Turn' : 'Pass'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleReset()}
              className="arcade-btn arcade-red flex min-h-[36px] items-center justify-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-xs font-black text-white uppercase sm:min-h-0 sm:px-4"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </footer>
      </main>

      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Battlefield Settings"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl border-2 border-sky-400/50 bg-[#081933]/95 p-5 shadow-[0_24px_60px_rgba(2,6,23,0.92)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl border-2 border-slate-950 bg-gradient-to-b from-sky-400 to-blue-600 text-white shadow-sm">
                  <Settings className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="game-logo-text font-mono text-base font-black tracking-wide text-white uppercase">
                    Battlefield Settings
                  </h2>
                  <p className="font-mono text-[10px] font-bold text-slate-300">
                    {BOARD_LABELS[gameState.size]} · {MODE_LABELS[gameState.mode]}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="arcade-btn arcade-slate rounded-full p-1.5 text-slate-200"
                aria-label="Close Settings"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3.5">
              {/* Board View */}
              <div>
                <p className="mb-1.5 font-mono text-[10px] font-bold tracking-widest text-slate-300 uppercase">
                  Map View
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setBoardView('2d')}
                    className={`arcade-btn flex items-center justify-center gap-1.5 rounded-2xl py-2 font-mono text-xs font-black ${
                      boardView === '2d'
                        ? 'arcade-blue text-white'
                        : 'arcade-slate text-slate-300'
                    }`}
                  >
                    <Layers className="h-3.5 w-3.5" />
                    <span>2D Flat</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBoardView('3d')}
                    className={`arcade-btn flex items-center justify-center gap-1.5 rounded-2xl py-2 font-mono text-xs font-black ${
                      boardView === '3d'
                        ? 'arcade-amber text-slate-950'
                        : 'arcade-slate text-slate-300'
                    }`}
                  >
                    <Box className="h-3.5 w-3.5" />
                    <span>3D Table</span>
                  </button>
                </div>
              </div>

              {/* Camera Angle (shown when 3D) */}
              {boardView === '3d' && (
                <div>
                  <p className="mb-1.5 font-mono text-[10px] font-bold tracking-widest text-slate-300 uppercase">
                    3D Camera Angle
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {CAMERA_PRESETS.map((preset) => {
                      const active =
                        Math.abs(boardTilt.pitchDeg - preset.tilt.pitchDeg) < 2 &&
                        Math.abs(boardTilt.yawDeg - preset.tilt.yawDeg) < 2;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setBoardTilt({ ...preset.tilt })}
                          className={`arcade-btn rounded-2xl py-2 font-mono text-xs font-black ${
                            active
                              ? 'arcade-amber text-slate-950'
                              : 'arcade-slate text-slate-200'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Army Era */}
              <div>
                <p className="mb-1.5 font-mono text-[10px] font-bold tracking-widest text-slate-300 uppercase">
                  Troop Era
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setBoardEra('modern')}
                    className={`arcade-btn flex items-center justify-center gap-1.5 rounded-2xl py-2 font-mono text-xs font-black ${
                      boardEra === 'modern'
                        ? 'arcade-blue text-white'
                        : 'arcade-slate text-slate-300'
                    }`}
                  >
                    <Shield className="h-3.5 w-3.5" />
                    <span>Modern</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBoardEra('classic')}
                    className={`arcade-btn flex items-center justify-center gap-1.5 rounded-2xl py-2 font-mono text-xs font-black ${
                      boardEra === 'classic'
                        ? 'arcade-amber text-slate-950'
                        : 'arcade-slate text-slate-300'
                    }`}
                  >
                    <Shield className="h-3.5 w-3.5" />
                    <span>17–18c Classic</span>
                  </button>
                </div>
              </div>

              {/* Audio Controls */}
              <div>
                <p className="mb-1.5 font-mono text-[10px] font-bold tracking-widest text-slate-300 uppercase">
                  Audio & Comms
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setMusicEnabled((m) => !m)}
                    className={`arcade-btn flex items-center justify-center gap-1.5 rounded-2xl py-2 font-mono text-xs font-black ${
                      musicEnabled
                        ? 'arcade-blue text-white'
                        : 'arcade-slate text-slate-300'
                    }`}
                  >
                    <Music className="h-3.5 w-3.5" />
                    <span>BGM {musicEnabled ? 'ON' : 'OFF'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSoundEnabled((s) => !s)}
                    className={`arcade-btn flex items-center justify-center gap-1.5 rounded-2xl py-2 font-mono text-xs font-black ${
                      soundEnabled
                        ? 'arcade-amber text-slate-950'
                        : 'arcade-slate text-slate-300'
                    }`}
                  >
                    {soundEnabled ? (
                      <Volume2 className="h-3.5 w-3.5" />
                    ) : (
                      <VolumeX className="h-3.5 w-3.5" />
                    )}
                    <span>SFX {soundEnabled ? 'ON' : 'OFF'}</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => music.nextTrack()}
                  className="arcade-btn arcade-slate mt-2 flex w-full items-center justify-between rounded-2xl px-3.5 py-2 font-mono text-[11px] font-bold text-slate-200"
                >
                  <span className="truncate">
                    Track {trackInfo.index + 1}/{trackInfo.total}: {trackInfo.title}
                  </span>
                  <span className="ml-2 flex shrink-0 items-center gap-1 text-sky-300">
                    Next <SkipForward className="h-3.5 w-3.5" />
                  </span>
                </button>
              </div>

              {/* Match Utility Links */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="arcade-btn arcade-slate flex items-center justify-center gap-1.5 rounded-2xl py-2 font-mono text-xs font-black text-slate-100"
                >
                  {linkCopied ? (
                    <Check className="h-3.5 w-3.5 text-lime-300" />
                  ) : (
                    <Link2 className="h-3.5 w-3.5 text-sky-300" />
                  )}
                  <span>{linkCopied ? 'Copied!' : 'Share'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSettingsOpen(false);
                    handleReturnToMenu();
                  }}
                  className="arcade-btn arcade-red flex items-center justify-center gap-1.5 rounded-2xl py-2 font-mono text-xs font-black text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Exit Match</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </div>
  );
}
