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
  SkipForward,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { music, type TrackInfo } from './audio/music';
import { sfx } from './audio/sfx';
import { LaunchScreen } from './components/LaunchScreen';
import { MainMenu } from './components/MainMenu';
import { RulesModal } from './components/RulesModal';
import { TacticalBoardCanvas } from './components/TacticalBoardCanvas';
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
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [musicEnabled, setMusicEnabled] = useState(true);
  const [trackInfo, setTrackInfo] = useState<TrackInfo>(() => music.getCurrentTrackInfo());
  const [rulesOpen, setRulesOpen] = useState(false);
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
    const unlockMusic = () => {
      music.unlockAndStart();
    };
    const onVisibility = () => {
      music.handleVisibilityChange(document.hidden);
    };
    const unsubscribeTrack = music.onTrackChange(setTrackInfo);

    window.addEventListener('pointerdown', unlockMusic, { once: true });
    window.addEventListener('keydown', unlockMusic, { once: true });
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pointerdown', unlockMusic);
      window.removeEventListener('keydown', unlockMusic);
      document.removeEventListener('visibilitychange', onVisibility);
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
    <div className="relative flex min-h-screen flex-col bg-[#040812] text-slate-100 lg:h-screen lg:overflow-hidden">
      <div className="tactical-scanlines pointer-events-none fixed inset-0 z-0 opacity-60" />

      {/* Top Game Versus Scoreboard HUD */}
      <header className="relative z-10 px-2.5 pt-2.5 pb-1.5 sm:px-5">
        <div className="mx-auto grid max-w-[1480px] grid-cols-2 items-stretch gap-2 lg:grid-cols-[1fr_auto_1fr]">
          {/* Blue Vanguard Score Plate */}
          <div
            className={`game-cut-sm flex items-center justify-between border px-3.5 py-2 transition ${
              !gameState.gameOver && gameState.activePlayer === 'blue'
                ? 'border-cyan-400/80 bg-gradient-to-r from-cyan-950/70 via-slate-900/90 to-slate-900/80 shadow-[0_0_24px_rgba(56,189,248,0.18)]'
                : 'border-slate-800/90 bg-slate-900/70'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <span
                className={`h-3 w-3 rounded-full bg-cyan-400 ${
                  !gameState.gameOver && gameState.activePlayer === 'blue'
                    ? 'animate-pulse shadow-[0_0_12px_#38bdf8]'
                    : 'opacity-50'
                }`}
              />
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-extrabold tracking-wider text-cyan-300 uppercase">
                    Blue Vanguard
                  </span>
                  {!gameState.gameOver && gameState.activePlayer === 'blue' && (
                    <span className="hidden rounded bg-cyan-400/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-cyan-200 sm:inline">
                      YOUR MOVE
                    </span>
                  )}
                </div>
                <p className="font-mono text-[10px] text-slate-400">
                  {gameState.activeCounts.blue} active units
                </p>
              </div>
            </div>
            <div className="text-right">
              <span className="font-mono text-2xl font-black text-white">
                {String(gameState.scores.blue).padStart(2, '0')}
              </span>
              <span className="block font-mono text-[9px] tracking-widest text-cyan-400/80 uppercase">
                PTS
              </span>
            </div>
          </div>

          {/* Center Match Plaque & Quick Game Utility Bar */}
          <div className="game-cut-sm col-span-2 order-first flex flex-wrap items-center justify-between gap-2 border border-slate-700/80 bg-slate-900/90 px-3 py-1.5 backdrop-blur-md lg:col-span-1 lg:order-none lg:justify-center">
            <div className="flex items-center gap-2 pr-1">
              <Crosshair className="h-4 w-4 text-cyan-400" />
              <div className="leading-tight">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-xs font-black tracking-wider text-white uppercase">
                    Dot Soldiers
                  </span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                    T{gameState.moveCount + 1}
                  </span>
                </div>
                <p className="font-mono text-[9px] tracking-wider text-slate-400 uppercase">
                  {BOARD_LABELS[gameState.size]} · {MODE_LABELS[gameState.mode]}
                </p>
              </div>
            </div>

            <span className="hidden h-6 w-px bg-slate-800 sm:block" />

            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={handleReturnToMenu}
                className="flex items-center gap-1 rounded-md border border-slate-700/80 bg-slate-950/80 px-2 py-1 font-mono text-[11px] font-semibold text-slate-200 transition hover:border-cyan-400/60 hover:text-white"
                title="Return to Main Menu"
              >
                <ArrowLeft className="h-3 w-3 text-cyan-400" />
                <span>Menu</span>
              </button>

              <div
                className="flex items-center rounded-md border border-slate-800 bg-slate-950/90 p-0.5"
                role="group"
                aria-label="Board View Version"
              >
                <button
                  type="button"
                  onClick={() => setBoardView('2d')}
                  className={`flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold transition ${
                    boardView === '2d'
                      ? 'bg-cyan-500/20 text-cyan-300'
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
                  className={`flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold transition ${
                    boardView === '3d'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title="3D Command Table"
                >
                  <Box className="h-3 w-3" />
                  <span>3D Tilt</span>
                </button>
              </div>

              <div
                className="flex items-center rounded-md border border-slate-800 bg-slate-950/90 p-0.5"
                role="group"
                aria-label="Army Era"
              >
                <button
                  type="button"
                  onClick={() => setBoardEra('modern')}
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold transition ${
                    boardEra === 'modern'
                      ? 'bg-sky-500/20 text-sky-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title="Modern Tactical Troops"
                >
                  Modern
                </button>
                <button
                  type="button"
                  onClick={() => setBoardEra('classic')}
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold transition ${
                    boardEra === 'classic'
                      ? 'bg-amber-500/20 text-amber-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title="Classic 17–18th Century Generals & Musketeers"
                >
                  Classic
                </button>
              </div>

              <button
                type="button"
                onClick={handleCopyShareLink}
                className="rounded-md border border-slate-800 bg-slate-950/80 p-1.5 text-slate-300 transition hover:border-slate-700 hover:text-white"
                title={linkCopied ? 'Copied match link!' : 'Copy shareable match URL'}
                aria-label="Share match link"
              >
                {linkCopied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Link2 className="h-3.5 w-3.5" />
                )}
              </button>

              <div className="flex items-center">
                <button
                  type="button"
                  onClick={() => setMusicEnabled((m) => !m)}
                  className={`flex items-center gap-1 rounded-md border px-1.5 py-1 font-mono text-[10px] font-bold transition ${
                    musicEnabled
                      ? 'border-slate-800 bg-slate-950/80 text-cyan-300 hover:border-slate-700'
                      : 'border-slate-800 bg-slate-950/40 text-slate-500'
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
                  className="ml-0.5 rounded-md border border-slate-800 bg-slate-950/80 p-1 text-slate-400 transition hover:border-slate-700 hover:text-white"
                  aria-label="Next 8-bit track"
                  title={`Next track (now: ${trackInfo.title})`}
                >
                  <SkipForward className="h-3 w-3" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setSoundEnabled((s) => !s)}
                className={`rounded-md border p-1.5 transition ${
                  soundEnabled
                    ? 'border-slate-800 bg-slate-950/80 text-cyan-300 hover:border-slate-700'
                    : 'border-slate-800 bg-slate-950/40 text-slate-500'
                }`}
                aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
                title={soundEnabled ? 'SFX On' : 'SFX Muted'}
              >
                {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              </button>

              <button
                type="button"
                onClick={() => setRulesOpen(true)}
                className="flex items-center gap-1 rounded-md border border-slate-800 bg-slate-950/80 px-2 py-1 font-mono text-[10px] font-bold text-slate-200 transition hover:border-cyan-500/50 hover:text-white"
              >
                <BookOpen className="h-3 w-3 text-cyan-400" />
                <span className="hidden sm:inline">Rules</span>
              </button>
            </div>
          </div>

          {/* Red Syndicate / AI Score Plate */}
          <div
            className={`game-cut-sm flex items-center justify-between border px-3.5 py-2 transition ${
              !gameState.gameOver && gameState.activePlayer === 'red'
                ? 'border-rose-400/80 bg-gradient-to-l from-rose-950/70 via-slate-900/90 to-slate-900/80 shadow-[0_0_24px_rgba(244,63,94,0.18)]'
                : 'border-slate-800/90 bg-slate-900/70'
            }`}
          >
            <div>
              <span className="font-mono text-2xl font-black text-white">
                {String(gameState.scores.red).padStart(2, '0')}
              </span>
              <span className="block font-mono text-[9px] tracking-widest text-rose-400/80 uppercase">
                PTS
              </span>
            </div>

            <div className="flex items-center gap-2.5 text-right">
              <div>
                <div className="flex items-center justify-end gap-2">
                  {!gameState.gameOver && gameState.activePlayer === 'red' && (
                    <span className="hidden rounded bg-rose-400/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-rose-200 sm:inline">
                      {isAITurn ? 'THINKING' : 'YOUR MOVE'}
                    </span>
                  )}
                  <span className="font-mono text-xs font-extrabold tracking-wider text-rose-300 uppercase">
                    {RED_TEAM_LABELS[gameState.mode]}
                  </span>
                </div>
                <p className="font-mono text-[10px] text-slate-400">
                  {gameState.activeCounts.red} active units
                </p>
              </div>
              <span
                className={`h-3 w-3 rounded-full bg-rose-400 ${
                  !gameState.gameOver && gameState.activePlayer === 'red'
                    ? 'animate-pulse shadow-[0_0_12px_#fb7185]'
                    : 'opacity-50'
                }`}
              />
            </div>
          </div>
        </div>
      </header>

      {/* Full-Width Battlefield Arena */}
      <main className="relative z-10 mx-auto flex w-full max-w-[1480px] flex-1 flex-col px-2.5 pb-2.5 sm:px-5 lg:min-h-0">
        <section className="relative flex min-h-[360px] flex-1 items-center justify-center sm:min-h-[480px] lg:min-h-0">
          <TacticalBoardCanvas
            size={gameState.size}
            view={boardView}
            era={boardEra}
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
              <div className="game-cut w-full max-w-sm border border-slate-600/80 bg-slate-900/95 p-6 text-center shadow-2xl backdrop-blur-md">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-400/10 text-amber-300">
                  <Trophy className="h-6 w-6" />
                </div>
                <p className="font-mono text-[11px] tracking-widest text-slate-400 uppercase">
                  Operation Complete
                </p>
                <h2 className="mt-1 text-2xl font-black tracking-wide text-white uppercase">
                  {gameState.winner === 'draw'
                    ? 'Tactical Stalemate'
                    : gameState.winner === 'blue'
                      ? 'Blue Vanguard Wins!'
                      : gameState.mode === 'pvp'
                        ? 'Red Syndicate Wins!'
                        : 'Red AI Wins!'}
                </h2>
                <p className="mt-2 font-mono text-sm text-slate-300">
                  Blue <span className="font-bold text-cyan-300">{gameState.scores.blue}</span>
                  {' — '}
                  <span className="font-bold text-rose-300">{gameState.scores.red}</span> Red
                </p>

                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleReturnToMenu}
                    className="game-cut-sm border border-slate-700 bg-slate-800 px-3 py-2 font-mono text-xs font-bold text-slate-200 uppercase transition hover:bg-slate-700"
                  >
                    Main Menu
                  </button>
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={gameState.history.length === 0}
                    className="game-cut-sm border border-slate-700 bg-slate-800 px-3 py-2 font-mono text-xs font-bold text-slate-200 uppercase transition hover:bg-slate-700"
                  >
                    Undo
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReset()}
                    className="game-cut-sm bg-cyan-400 px-4 py-2 font-mono text-xs font-black text-slate-950 uppercase transition hover:bg-cyan-300"
                  >
                    Play Again
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Bottom Floating Tactical Action Dock + Live Radio Ticker */}
        <footer className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
          {/* Live 1-line Radio Comms Ticker */}
          <div
            className={`game-cut-sm flex max-w-full items-center gap-2 border px-3 py-1.5 font-mono text-[11px] sm:max-w-md ${
              latestEvent?.tone === 'capture'
                ? 'border-amber-500/50 bg-amber-500/10 text-amber-200'
                : latestEvent?.tone === 'blue'
                  ? 'border-cyan-500/30 bg-slate-900/80 text-cyan-200'
                  : latestEvent?.tone === 'red'
                    ? 'border-rose-500/30 bg-slate-900/80 text-rose-200'
                    : 'border-slate-800 bg-slate-900/80 text-slate-400'
            }`}
          >
            <Radio className="h-3.5 w-3.5 shrink-0 opacity-80" />
            <span className="truncate">{latestEvent?.text}</span>
          </div>

          {/* Match Command Actions */}
          <div className="flex items-center gap-2">
            {gameState.territories.length > 0 && (
              <span className="hidden rounded-md border border-slate-800 bg-slate-900/70 px-2.5 py-1.5 font-mono text-[10px] text-slate-400 md:inline">
                {gameState.territories.length} SECTORS SEALED
              </span>
            )}
            <button
              type="button"
              onClick={handleUndo}
              disabled={gameState.history.length === 0 || isAITurn}
              className="game-cut-sm flex items-center gap-1.5 border border-slate-700/80 bg-slate-900/90 px-3.5 py-1.5 font-mono text-xs font-bold text-slate-200 uppercase transition hover:border-slate-600 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>Undo</span>
            </button>

            <button
              type="button"
              onClick={handlePass}
              disabled={gameState.gameOver || isAITurn}
              className={`game-cut-sm flex items-center gap-1.5 border px-3.5 py-1.5 font-mono text-xs font-bold uppercase transition disabled:cursor-not-allowed disabled:opacity-40 ${
                gameState.consecutivePasses === 1
                  ? 'border-amber-400/70 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                  : 'border-slate-700/80 bg-slate-900/90 text-slate-200 hover:border-slate-600 hover:bg-slate-800'
              }`}
              title="Pass turn (two consecutive passes end the match)"
            >
              <SkipForward className="h-3.5 w-3.5" />
              <span>{gameState.consecutivePasses === 1 ? 'Pass (End)' : 'Pass'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleReset()}
              className="game-cut-sm flex items-center gap-1.5 border border-slate-700/80 bg-slate-900/90 px-3.5 py-1.5 font-mono text-xs font-bold text-slate-200 uppercase transition hover:border-rose-500/60 hover:text-rose-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </footer>
      </main>

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </div>
  );
}
