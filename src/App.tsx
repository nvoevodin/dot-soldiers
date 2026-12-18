import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Box,
  Check,
  Clock,
  Crosshair,
  Eye,
  Flame,
  Gauge,
  Languages,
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
  Zap,
} from 'lucide-react';
import { music, type TrackInfo } from './audio/music';
import { sfx } from './audio/sfx';
import { DEFAULT_TILT, TEAM_COLORS, type TiltConfig } from './canvas/drawBoard';
import { LaunchScreen } from './components/LaunchScreen';
import { MainMenu } from './components/MainMenu';
import { RulesModal } from './components/RulesModal';
import { CAMERA_PRESETS, TacticalBoardCanvas } from './components/TacticalBoardCanvas';
import { computeAIMove } from './engine/ai';
import {
  advanceRealtimeEnergies,
  createRealtimeEnergyMap,
  REALTIME_MATCH_SECONDS,
  REALTIME_MAX_CHARGES,
  resolveDueRealtimeDrops,
  scheduleRealtimeDrop,
  type RealtimeEnergyMap,
} from './engine/realtime';
import {
  applyMove,
  createInitialGameState,
  determineWinner,
  formatCoordLabel,
  getRoyaleStormStatus,
  passTurn,
  undoLastMove,
} from './engine/rules';
import { getTranslations } from './i18n/translations';
import type {
  AIDifficulty,
  BoardEra,
  BoardSize,
  BoardView,
  Coord,
  DeploymentEffect,
  GameMode,
  GameState,
  Language,
  PendingDrop,
  Player,
} from './types/game';
import { parseUrlConfig, syncUrlConfig } from './utils/urlConfig';

interface TacticalEvent {
  id: string;
  text: string;
  tone: 'blue' | 'red' | 'neutral' | 'capture';
}

type AppScreen = 'launch' | 'menu' | 'game';

function formatCoord(coord: Coord): string {
  return formatCoordLabel(coord);
}

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export default function App() {
  const initialConfig = useRef(parseUrlConfig());
  const [screen, setScreen] = useState<AppScreen>('launch');
  const [menuSize, setMenuSize] = useState<BoardSize>(initialConfig.current.board);
  const [menuMode, setMenuMode] = useState<GameMode>(initialConfig.current.mode);
  const [menuPlayerCount, setMenuPlayerCount] = useState<number>(4);
  const [menuDemoMode, setMenuDemoMode] = useState<boolean>(false);
  const [menuAiDifficulty, setMenuAiDifficulty] = useState<AIDifficulty>('insane');
  const [demoSpeed, setDemoSpeed] = useState<1 | 2>(1);
  const demoSpeedRef = useRef<1 | 2>(1);
  demoSpeedRef.current = demoSpeed;

  const [gameState, setGameState] = useState<GameState>(() =>
    createInitialGameState(initialConfig.current.board, initialConfig.current.mode)
  );
  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;

  const [boardView, setBoardView] = useState<BoardView>(initialConfig.current.view);
  const [boardEra, setBoardEra] = useState<BoardEra>(initialConfig.current.era);
  const [lang, setLang] = useState<Language>(initialConfig.current.lang);
  const langRef = useRef(lang);
  langRef.current = lang;
  const [boardTilt, setBoardTilt] = useState<TiltConfig>(DEFAULT_TILT);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [musicEnabled, setMusicEnabled] = useState(true);
  const [trackInfo, setTrackInfo] = useState<TrackInfo>(() => music.getCurrentTrackInfo());
  const [rulesOpen, setRulesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [effects, setEffects] = useState<DeploymentEffect[]>([]);
  const [events, setEvents] = useState<TacticalEvent[]>(() => [
    {
      id: 'init',
      text: getTranslations(initialConfig.current.lang).events.init,
      tone: 'neutral',
    },
  ]);

  // Real-Time Free-For-All state refs & HUD mirrors
  const [rtEnergies, setRtEnergies] = useState<RealtimeEnergyMap>(() => createRealtimeEnergyMap());
  const rtEnergiesRef = useRef<RealtimeEnergyMap>(rtEnergies);
  const [pendingDrops, setPendingDrops] = useState<PendingDrop[]>([]);
  const pendingDropsRef = useRef<PendingDrop[]>(pendingDrops);
  const [rtRemainingSec, setRtRemainingSec] = useState<number>(REALTIME_MATCH_SECONDS);
  const rtRemainingSecRef = useRef<number>(REALTIME_MATCH_SECONDS);
  const rtNextAiTickRef = useRef<Record<Player, number>>({
    blue: 0,
    red: 0,
    green: 0,
    amber: 0,
    violet: 0,
    cyan: 0,
  });

  const t = getTranslations(lang);

  const pushEvent = useCallback((text: string, tone: TacticalEvent['tone']) => {
    setEvents((prev) => [{ id: `${Date.now()}-${Math.random()}`, text, tone }, ...prev].slice(0, 6));
  }, []);

  // Sync URL query params and document language whenever configuration changes
  useEffect(() => {
    const activeSize = screen === 'game' ? gameState.size : menuSize;
    const activeMode = screen === 'game' ? gameState.mode : menuMode;
    syncUrlConfig(activeSize, activeMode, boardView, boardEra, lang);
    document.documentElement.lang = lang;
  }, [screen, gameState.size, gameState.mode, menuSize, menuMode, boardView, boardEra, lang]);

  // Keep audio engines synced with toggles (default ON for both SFX & Music)
  useEffect(() => {
    sfx.setEnabled(soundEnabled);
  }, [soundEnabled]);

  useEffect(() => {
    music.setEnabled(musicEnabled);
  }, [musicEnabled]);

  useEffect(() => {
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
      'pointerdown',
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

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      sfx.setEnabled(next);
      if (next) {
        sfx.unlock();
        sfx.playUiTap();
      }
      return next;
    });
  }, []);

  const toggleMusic = useCallback(() => {
    setMusicEnabled((prev) => {
      const next = !prev;
      sfx.playUiTap();
      if (next) music.unlockAndStart();
      return next;
    });
  }, []);

  const formatTeamName = useCallback(
    (player: Player, mode: GameMode): string => {
      const tr = getTranslations(langRef.current);
      if (mode === 'royale' || mode === 'realtime') {
        return tr.playerNames[player].toUpperCase();
      }
      if (player === 'blue') return tr.events.teamBlue;
      return mode === 'pvp' ? tr.events.teamRedHuman : tr.events.teamRedAi;
    },
    []
  );

  const emitMoveEffects = useCallback(
    (
      coord: Coord,
      mover: Player,
      prevState: GameState,
      nextState: GameState,
      capturedCount: number,
      liberatedCount: number,
      now: number
    ) => {
      const tr = getTranslations(langRef.current).events;
      const teamLabel = formatTeamName(mover, prevState.mode);
      const isCapture = capturedCount > 0 || liberatedCount > 0;
      const eventTone: TacticalEvent['tone'] = isCapture
        ? 'capture'
        : mover === 'blue'
          ? 'blue'
          : 'red';

      setEffects((effs) => [
        ...effs.filter((e) => now - e.startedAt < 1800),
        { coord, player: mover, startedAt: now, isCapture },
      ]);

      sfx.playDeploy(mover);
      if (isCapture) {
        const totalCap = capturedCount + liberatedCount;
        window.setTimeout(() => {
          sfx.playCapture(totalCap);
        }, 560);
        const parts: string[] = [];
        if (capturedCount > 0) parts.push(tr.capCount(capturedCount));
        if (liberatedCount > 0) parts.push(tr.libCount(liberatedCount));
        pushEvent(tr.captured(teamLabel, formatCoord(coord), parts.join(', ')), 'capture');
      } else {
        pushEvent(tr.deployed(teamLabel, formatCoord(coord)), eventTone);
      }

      if (nextState.stormRing > prevState.stormRing) {
        pushEvent(tr.stormShrink(nextState.stormRing), 'capture');
      }

      if (nextState.gameOver) {
        window.setTimeout(() => {
          sfx.playGameOver();
        }, 680);
      }
    },
    [formatTeamName, pushEvent]
  );

  const commitMove = useCallback(
    (coord: Coord) => {
      const prev = gameStateRef.current;
      const now = Date.now();

      // Real-Time Free-For-All routes clicks into energy-gated pending drops
      if (prev.mode === 'realtime') {
        if (prev.demoMode || prev.gameOver) return;
        const attempt = scheduleRealtimeDrop({
          state: prev,
          energies: rtEnergiesRef.current,
          pendingDrops: pendingDropsRef.current,
          player: 'blue',
          coord,
          nowMs: now,
          speedMult: 1,
        });
        if (!attempt.accepted) {
          sfx.playPass();
          return;
        }
        rtEnergiesRef.current = attempt.energies;
        setRtEnergies(attempt.energies);
        pendingDropsRef.current = attempt.pendingDrops;
        setPendingDrops(attempt.pendingDrops);
        sfx.playUiTap();
        return;
      }

      const result = applyMove(prev, coord, now);
      if (!result.valid) return;

      gameStateRef.current = result.nextState;
      setGameState(result.nextState);
      emitMoveEffects(
        coord,
        prev.activePlayer,
        prev,
        result.nextState,
        result.capture.capturedCount,
        result.capture.liberatedCount,
        now
      );
    },
    [emitMoveEffects]
  );

  const handlePass = useCallback(() => {
    const prev = gameStateRef.current;
    if (prev.gameOver || prev.mode === 'realtime') return;
    const tr = getTranslations(langRef.current).events;
    const mover = prev.activePlayer;
    const teamLabel = formatTeamName(mover, prev.mode);
    const next = passTurn(prev);

    gameStateRef.current = next;
    setGameState(next);

    sfx.playPass();
    if (next.gameOver) {
      sfx.playGameOver();
      pushEvent(tr.consecutivePass(teamLabel), 'neutral');
    } else {
      pushEvent(tr.passed(teamLabel), mover === 'blue' ? 'blue' : 'red');
    }
  }, [formatTeamName, pushEvent]);

  const handleUndo = useCallback(() => {
    const prev = gameStateRef.current;
    if (prev.history.length === 0 || prev.mode === 'realtime') return;
    const next = undoLastMove(prev);
    gameStateRef.current = next;
    setGameState(next);
    setEffects((effs) => effs.filter((e) => next.grid[e.coord.r]?.[e.coord.c]?.soldier !== null));
    sfx.playPass();
    pushEvent(getTranslations(langRef.current).events.reverted, 'neutral');
  }, [pushEvent]);

  const handleReset = useCallback(
    (
      nextSize: BoardSize = gameStateRef.current.size,
      nextMode: GameMode = gameStateRef.current.mode,
      opts?: { playerCount?: number; demoMode?: boolean; aiDifficulty?: AIDifficulty }
    ) => {
      const tr = getTranslations(langRef.current);
      const nextState = createInitialGameState(nextSize, nextMode, {
        playerCount: opts?.playerCount ?? gameStateRef.current.factions.length,
        demoMode: opts?.demoMode ?? gameStateRef.current.demoMode,
        aiDifficulty: opts?.aiDifficulty ?? gameStateRef.current.aiDifficulty,
      });

      gameStateRef.current = nextState;
      setEffects([]);
      setGameState(nextState);

      const freshEnergy = createRealtimeEnergyMap();
      rtEnergiesRef.current = freshEnergy;
      setRtEnergies(freshEnergy);
      pendingDropsRef.current = [];
      setPendingDrops([]);
      rtRemainingSecRef.current = REALTIME_MATCH_SECONDS;
      setRtRemainingSec(REALTIME_MATCH_SECONDS);

      const now = Date.now();
      nextState.factions.forEach((p, idx) => {
        rtNextAiTickRef.current[p] = now + 700 + idx * 320;
      });

      setEvents([
        {
          id: `reset-${Date.now()}`,
          text: tr.events.newMatch(nextSize, tr.modeLabels[nextMode]),
          tone: 'neutral',
        },
      ]);
    },
    []
  );

  const handleCopyShareLink = useCallback(async () => {
    const activeSize = screen === 'game' ? gameState.size : menuSize;
    const activeMode = screen === 'game' ? gameState.mode : menuMode;
    const shareUrl = syncUrlConfig(activeSize, activeMode, boardView, boardEra, lang);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 1800);
    } catch {
      // Clipboard API fallback ignored if unavailable
    }
  }, [boardEra, boardView, gameState.mode, gameState.size, lang, menuMode, menuSize, screen]);

  const handleEnterMenu = useCallback((fromUserGesture = false) => {
    if (fromUserGesture) {
      sfx.unlock();
      music.unlockAndStart();
    }
    setScreen('menu');
  }, []);

  const handleStartMatch = useCallback(() => {
    music.unlockAndStart();
    sfx.playDeploy('blue');
    handleReset(menuSize, menuMode, {
      playerCount: menuPlayerCount,
      demoMode: menuDemoMode,
      aiDifficulty: menuAiDifficulty,
    });
    setScreen('game');
  }, [handleReset, menuAiDifficulty, menuDemoMode, menuMode, menuPlayerCount, menuSize]);

  const handleReturnToMenu = useCallback(() => {
    sfx.playUiTap();
    setMenuSize(gameStateRef.current.size);
    setMenuMode(gameStateRef.current.mode);
    setScreen('menu');
  }, []);

  // Turn-based AI decision loop (1v1 AI & Battle Royale AI factions + Demo spectatorship)
  const isAITurn =
    screen === 'game' &&
    !gameState.gameOver &&
    gameState.mode !== 'realtime' &&
    gameState.mode !== 'pvp' &&
    (gameState.demoMode ||
      (gameState.mode === 'royale'
        ? gameState.activePlayer !== 'blue'
        : gameState.activePlayer === 'red'));

  useEffect(() => {
    if (!isAITurn) return;

    const delayMs = gameState.demoMode
      ? demoSpeed === 2
        ? 220
        : 420
      : gameState.mode === 'royale'
        ? 380
        : 540;

    const timer = window.setTimeout(() => {
      const aiMove = computeAIMove(gameState);
      if (aiMove) {
        commitMove(aiMove);
      } else {
        handlePass();
      }
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [isAITurn, gameState, commitMove, handlePass, demoSpeed]);

  // Real-Time Free-For-All loop: energy regen, drop landing resolution, clock & AI bots
  useEffect(() => {
    if (screen !== 'game' || gameState.mode !== 'realtime' || gameState.gameOver) return;

    let lastTickMs = Date.now();
    const interval = window.setInterval(() => {
      const curState = gameStateRef.current;
      if (curState.gameOver || curState.mode !== 'realtime') return;

      const now = Date.now();
      const dtMs = Math.min(250, Math.max(16, now - lastTickMs));
      lastTickMs = now;
      const speedMult = curState.demoMode ? demoSpeedRef.current : 1;

      // 1. Regenerate Energy Charges
      let nextEnergies = advanceRealtimeEnergies(
        rtEnergiesRef.current,
        curState.factions,
        dtMs,
        speedMult
      );

      // 2. Resolve any landed pending drops
      let nextDrops = pendingDropsRef.current;
      const resolved = resolveDueRealtimeDrops({
        state: curState,
        energies: nextEnergies,
        pendingDrops: nextDrops,
        nowMs: now,
      });

      let workingState = resolved.nextState;
      nextEnergies = resolved.nextEnergies;
      nextDrops = resolved.remainingDrops;

      for (const item of resolved.landed) {
        emitMoveEffects(
          item.coord,
          item.player,
          curState,
          workingState,
          item.result.capture.capturedCount,
          item.result.capture.liberatedCount,
          now
        );
      }

      // 3. Decrement Skirmish Clock
      const nextRemaining = Math.max(0, rtRemainingSecRef.current - (dtMs * speedMult) / 1000);
      rtRemainingSecRef.current = nextRemaining;
      setRtRemainingSec(nextRemaining);

      if (nextRemaining <= 0 && !workingState.gameOver) {
        workingState = {
          ...workingState,
          gameOver: true,
          winner: determineWinner(
            workingState.scores,
            workingState.factions,
            workingState.eliminatedPlayers
          ),
        };
        sfx.playGameOver();
      }

      // 4. Tick AI Factions in Real-Time
      if (!workingState.gameOver) {
        for (const faction of workingState.factions) {
          if (faction === 'blue' && !workingState.demoMode) continue;
          if (now < rtNextAiTickRef.current[faction]) continue;
          if (nextEnergies[faction].charges < 1) continue;

          // Reaction cadence: faster when energy high, jittered for natural multi-front rhythm
          const jitterMs = 880 + Math.random() * 620;
          rtNextAiTickRef.current[faction] = now + jitterMs / speedMult;

          const aiMove = computeAIMove(workingState, {
            playerOverride: faction,
            pendingDrops: nextDrops,
            availableCharges: nextEnergies[faction].charges,
          });
          if (aiMove) {
            const sched = scheduleRealtimeDrop({
              state: workingState,
              energies: nextEnergies,
              pendingDrops: nextDrops,
              player: faction,
              coord: aiMove,
              nowMs: now,
              speedMult,
            });
            if (sched.accepted) {
              nextEnergies = sched.energies;
              nextDrops = sched.pendingDrops;
            }
          }
        }
      }

      if (workingState !== curState) {
        gameStateRef.current = workingState;
        setGameState(workingState);
      }
      if (nextEnergies !== rtEnergiesRef.current) {
        rtEnergiesRef.current = nextEnergies;
        setRtEnergies(nextEnergies);
      }
      if (nextDrops !== pendingDropsRef.current) {
        pendingDropsRef.current = nextDrops;
        setPendingDrops(nextDrops);
      }
    }, 80);

    return () => window.clearInterval(interval);
  }, [screen, gameState.mode, gameState.gameOver, emitMoveEffects]);

  const canHumanInteract =
    !gameState.gameOver &&
    !gameState.demoMode &&
    (gameState.mode === 'realtime' ? rtEnergies.blue.charges >= 1 : !isAITurn);

  if (screen === 'launch') {
    return <LaunchScreen era={boardEra} lang={lang} onComplete={handleEnterMenu} />;
  }

  if (screen === 'menu') {
    return (
      <>
        <MainMenu
          selectedSize={menuSize}
          selectedMode={menuMode}
          selectedView={boardView}
          selectedEra={boardEra}
          selectedLang={lang}
          selectedPlayerCount={menuPlayerCount}
          selectedDemoMode={menuDemoMode}
          selectedAiDifficulty={menuAiDifficulty}
          soundEnabled={soundEnabled}
          musicEnabled={musicEnabled}
          trackInfo={trackInfo}
          linkCopied={linkCopied}
          onSelectSize={setMenuSize}
          onSelectMode={setMenuMode}
          onSelectView={setBoardView}
          onSelectEra={setBoardEra}
          onSelectLang={setLang}
          onSelectPlayerCount={setMenuPlayerCount}
          onSelectDemoMode={setMenuDemoMode}
          onSelectAiDifficulty={setMenuAiDifficulty}
          onToggleSound={toggleSound}
          onToggleMusic={toggleMusic}
          onNextTrack={() => music.nextTrack()}
          onOpenRules={() => setRulesOpen(true)}
          onCopyShareLink={handleCopyShareLink}
          onStartMatch={handleStartMatch}
        />
        <RulesModal open={rulesOpen} lang={lang} onClose={() => setRulesOpen(false)} />
      </>
    );
  }

  const latestEvent = events[0];
  const boardTitle = `${gameState.size}×${gameState.size} ${t.sizeTitles[gameState.size]}`;
  const isMultiFaction = gameState.factions.length > 2;
  const stormStatus =
    gameState.mode === 'royale'
      ? getRoyaleStormStatus(
          gameState.size,
          gameState.factions.length,
          gameState.moveCount,
          gameState.stormRing
        )
      : null;

  const sortedLeaderboard = [...gameState.factions].sort((a, b) => {
    const scoreDiff = (gameState.scores[b] ?? 0) - (gameState.scores[a] ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    return (gameState.activeCounts[b] ?? 0) - (gameState.activeCounts[a] ?? 0);
  });

  const winnerHeading =
    gameState.winner === 'draw' || gameState.winner === null
      ? t.stalemate
      : gameState.factions.length > 2
        ? t.factionWins(t.playerNames[gameState.winner])
        : gameState.winner === 'blue'
          ? t.blueWins
          : gameState.mode === 'pvp'
            ? t.redPvpWins
            : t.redAiWins;

  return (
    <div className="relative flex h-[100dvh] flex-col overflow-hidden bg-[#040812] text-slate-100">
      <div className="tactical-scanlines pointer-events-none fixed inset-0 z-0 opacity-60" />

      {/* Top Game HUD */}
      <header className="relative z-10 px-2 pt-1.5 pb-1 sm:px-5 sm:pt-2.5 sm:pb-1.5">
        <div
          className={`mx-auto grid max-w-[1480px] items-stretch gap-1.5 sm:gap-2 ${
            isMultiFaction ? 'grid-cols-1' : 'grid-cols-2 lg:grid-cols-[1fr_auto_1fr]'
          }`}
        >
          {/* Classic 2-Faction Blue Scoreboard Plate */}
          {!isMultiFaction && (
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
                    !gameState.gameOver && gameState.activePlayer === 'blue'
                      ? 'animate-pulse'
                      : 'opacity-75'
                  }`}
                >
                  <span className="h-3 w-3 rounded-full bg-sky-500" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[11px] font-black tracking-wider text-white uppercase drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)] sm:text-xs">
                      <span className="sm:hidden">{t.blueMobile}</span>
                      <span className="hidden sm:inline">{t.blueFull}</span>
                    </span>
                    {!gameState.gameOver &&
                      gameState.mode !== 'realtime' &&
                      gameState.activePlayer === 'blue' && (
                        <span className="hidden rounded-full border border-slate-950 bg-amber-300 px-2 py-0.5 font-mono text-[9px] font-black text-slate-950 sm:inline">
                          {t.yourTurn}
                        </span>
                      )}
                  </div>
                  <p className="font-mono text-[9px] font-semibold text-sky-100/80 sm:text-[10px]">
                    {gameState.activeCounts.blue}{' '}
                    <span className="sm:hidden">{t.unitsWord}</span>
                    <span className="hidden sm:inline">{t.activeUnitsWord}</span>
                  </p>
                </div>
              </div>
              <div className="text-right">
                <span className="game-logo-text font-mono text-xl font-black text-white sm:text-2xl">
                  {String(gameState.scores.blue).padStart(2, '0')}
                </span>
                <span className="hidden font-mono text-[9px] font-bold tracking-widest text-sky-100/90 uppercase sm:block">
                  {t.pts}
                </span>
              </div>
            </div>
          )}

          {/* Center Game Utility Ribbon */}
          <div
            className={`flex flex-wrap items-center justify-between gap-1.5 rounded-2xl border-2 border-slate-950/90 bg-slate-900/90 px-2.5 py-1 shadow-[inset_0_1px_0_rgba(148,163,184,0.2),0_3px_0_#020617] backdrop-blur-md sm:gap-2 sm:px-3 sm:py-1.5 ${
              isMultiFaction ? '' : 'col-span-2 order-first lg:col-span-1 lg:order-none lg:justify-center'
            }`}
          >
            <div className="flex items-center gap-1.5 pr-1 sm:gap-2">
              <div className="flex h-6 w-6 items-center justify-center rounded-full border border-slate-950 bg-gradient-to-b from-amber-300 to-orange-500 sm:h-7 sm:w-7">
                <Crosshair className="h-3.5 w-3.5 stroke-[2.5] text-slate-950" />
              </div>
              <div className="leading-tight">
                <div className="flex flex-wrap items-center gap-1">
                  <span className="hidden font-mono text-xs font-black tracking-wider text-white uppercase sm:inline">
                    {t.brandTop} {t.brandBottom}
                  </span>

                  {gameState.mode === 'realtime' ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-slate-950 bg-rose-500 px-2 py-0.5 font-mono text-[10px] font-black text-white">
                      <Clock className="h-2.5 w-2.5" />
                      {formatClock(rtRemainingSec)}
                    </span>
                  ) : (
                    <span className="rounded-full border border-slate-950 bg-amber-300 px-2 py-0.5 font-mono text-[10px] font-black text-slate-950">
                      T{gameState.moveCount + 1}
                    </span>
                  )}

                  {gameState.mode === 'royale' && stormStatus && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border border-slate-950 px-2 py-0.5 font-mono text-[9.5px] font-black uppercase ${
                        stormStatus.warningActive
                          ? 'animate-pulse bg-orange-500 text-slate-950'
                          : 'bg-slate-800 text-amber-300'
                      }`}
                    >
                      <Flame className="h-2.5 w-2.5" />
                      {t.stormRingBadge(
                        gameState.stormRing,
                        stormStatus.warningActive,
                        stormStatus.movesUntilShrink
                      )}
                    </span>
                  )}

                  {gameState.demoMode && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-500/20 px-2 py-0.5 font-mono text-[9.5px] font-black text-emerald-300">
                      <Eye className="h-2.5 w-2.5" />
                      <span className="hidden sm:inline">{t.demoSpectateBadge}</span>
                      <span className="sm:hidden">{t.demoShortBadge}</span>
                    </span>
                  )}

                  <span className="font-mono text-[10px] font-bold text-slate-300 sm:hidden">
                    {gameState.size}×{gameState.size}
                  </span>
                </div>
                <p className="hidden font-mono text-[9px] tracking-wider text-slate-400 uppercase sm:block">
                  {boardTitle} · {t.modeLabels[gameState.mode]}
                </p>
              </div>
            </div>

            <span className="hidden h-6 w-px bg-slate-800 sm:block" />

            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={handleReturnToMenu}
                className="arcade-btn arcade-slate flex items-center gap-1 rounded-xl px-2.5 py-1 font-mono text-[10px] font-black text-white sm:text-[11px]"
                title={t.exitMatch}
              >
                <ArrowLeft className="h-3 w-3 text-sky-300" />
                <span>{t.exit}</span>
              </button>

              {gameState.demoMode && (
                <button
                  type="button"
                  onClick={() => {
                    sfx.playUiTap();
                    setDemoSpeed((s) => (s === 1 ? 2 : 1));
                  }}
                  className="arcade-btn arcade-amber flex items-center gap-1 rounded-xl px-2 py-1 font-mono text-[10px] font-black text-slate-950"
                  title="Toggle Demo Speed (1x / 2x)"
                >
                  <Gauge className="h-3 w-3" />
                  <span>{demoSpeed}×</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  sfx.playUiTap();
                  setSettingsOpen(true);
                }}
                className="arcade-btn arcade-blue flex items-center gap-1 rounded-xl px-2.5 py-1 font-mono text-[10px] font-black text-white sm:hidden"
                title={t.battlefieldSettings}
                aria-label={t.battlefieldSettings}
              >
                <Settings className="h-3 w-3" />
                <span>{t.settings}</span>
              </button>

              <div
                className="hidden items-center rounded-xl border border-slate-950 bg-slate-950/90 p-0.5 sm:flex"
                role="group"
                aria-label={t.mapViewLabel}
              >
                <button
                  type="button"
                  onClick={() => {
                    sfx.playUiTap();
                    setBoardView('2d');
                  }}
                  className={`flex items-center gap-1 rounded-lg px-2 py-0.5 font-mono text-[10px] font-black transition ${
                    boardView === '2d'
                      ? 'bg-gradient-to-b from-sky-400 to-blue-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title={t.view2dFlat}
                >
                  <Layers className="h-3 w-3" />
                  <span>2D</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sfx.playUiTap();
                    setBoardView('3d');
                  }}
                  className={`flex items-center gap-1 rounded-lg px-2 py-0.5 font-mono text-[10px] font-black transition ${
                    boardView === '3d'
                      ? 'bg-gradient-to-b from-amber-300 to-orange-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title={t.view3dTable}
                >
                  <Box className="h-3 w-3" />
                  <span>3D</span>
                </button>
              </div>

              <div
                className="hidden items-center rounded-xl border border-slate-950 bg-slate-950/90 p-0.5 sm:flex"
                role="group"
                aria-label={t.troopEraLabel}
              >
                <button
                  type="button"
                  onClick={() => {
                    sfx.playUiTap();
                    setBoardEra('modern');
                  }}
                  className={`rounded-lg px-1.5 py-0.5 font-mono text-[10px] font-black transition ${
                    boardEra === 'modern'
                      ? 'bg-gradient-to-b from-sky-400 to-blue-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title={t.eraModernLong}
                >
                  <span className="sm:hidden">{t.eraModernClsMobile}</span>
                  <span className="hidden sm:inline">{t.eraModernBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sfx.playUiTap();
                    setBoardEra('classic');
                  }}
                  className={`rounded-lg px-1.5 py-0.5 font-mono text-[10px] font-black transition ${
                    boardEra === 'classic'
                      ? 'bg-gradient-to-b from-amber-300 to-orange-500 text-slate-950'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title={t.eraClassicLong}
                >
                  <span className="sm:hidden">{t.eraClassicClsMobile}</span>
                  <span className="hidden sm:inline">{t.eraClassicBtn}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  sfx.playUiTap();
                  setLang((l) => (l === 'en' ? 'ru' : 'en'));
                }}
                className="arcade-btn arcade-slate hidden items-center gap-1 rounded-xl px-2 py-1 font-mono text-[10px] font-black text-amber-200 sm:inline-flex"
                title={t.languageLabel}
                aria-label={t.languageLabel}
              >
                <Languages className="h-3 w-3 text-sky-300" />
                <span>{lang === 'ru' ? 'RU' : 'EN'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  sfx.playUiTap();
                  handleCopyShareLink();
                }}
                className="arcade-btn arcade-slate hidden rounded-xl p-1.5 text-slate-100 sm:inline-flex"
                title={linkCopied ? t.copiedBtn : t.shareBtn}
                aria-label={t.shareBtn}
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
                  onClick={toggleMusic}
                  className={`arcade-btn flex items-center gap-1 rounded-xl px-1.5 py-1 font-mono text-[10px] font-black ${
                    musicEnabled ? 'arcade-blue text-white' : 'arcade-slate text-slate-400'
                  }`}
                  aria-label={t.bgmState(musicEnabled)}
                  title={t.trackLabel(trackInfo.index, trackInfo.total, trackInfo.title)}
                >
                  <Music className="h-3 w-3" />
                  <span className="hidden sm:inline">
                    {trackInfo.index + 1}/{trackInfo.total}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sfx.playUiTap();
                    music.nextTrack();
                  }}
                  className="arcade-btn arcade-slate hidden rounded-xl p-1 text-slate-200 sm:inline-flex"
                  aria-label={t.nextTrackTitle}
                  title={t.nextTrackTitle}
                >
                  <SkipForward className="h-3 w-3" />
                </button>
              </div>

              <button
                type="button"
                onClick={toggleSound}
                className={`arcade-btn hidden rounded-xl p-1 sm:inline-flex sm:p-1.5 ${
                  soundEnabled ? 'arcade-amber text-slate-950' : 'arcade-slate text-slate-400'
                }`}
                aria-label={t.sfxState(soundEnabled)}
                title={t.sfxState(soundEnabled)}
              >
                {soundEnabled ? (
                  <Volume2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                ) : (
                  <VolumeX className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  sfx.playUiTap();
                  setRulesOpen(true);
                }}
                className="arcade-btn arcade-slate flex items-center gap-1 rounded-xl p-1 font-mono text-[10px] font-black text-amber-200 sm:px-2 sm:py-1"
                title={t.fieldManualAndRules}
                aria-label={t.rules}
              >
                <BookOpen className="h-3 w-3 text-amber-300" />
                <span className="hidden sm:inline">{t.rules}</span>
              </button>
            </div>
          </div>

          {/* Classic 2-Faction Red Scoreboard Plate */}
          {!isMultiFaction && (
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
                  {t.pts}
                </span>
              </div>

              <div className="flex items-center gap-2 text-right">
                <div>
                  <div className="flex items-center justify-end gap-1.5">
                    {!gameState.gameOver &&
                      gameState.mode !== 'realtime' &&
                      gameState.activePlayer === 'red' && (
                        <span className="hidden rounded-full border border-slate-950 bg-amber-300 px-2 py-0.5 font-mono text-[9px] font-black text-slate-950 sm:inline">
                          {isAITurn ? t.thinking : t.yourTurn}
                        </span>
                      )}
                    <span className="font-mono text-[11px] font-black tracking-wider text-white uppercase drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)] sm:text-xs">
                      <span className="sm:hidden">
                        {gameState.mode === 'pvp' ? t.redMobilePvp : t.redMobileAi}
                      </span>
                      <span className="hidden sm:inline">{t.redTeamLabels[gameState.mode]}</span>
                    </span>
                  </div>
                  <p className="font-mono text-[9px] font-semibold text-rose-100/80 sm:text-[10px]">
                    {gameState.activeCounts.red}{' '}
                    <span className="sm:hidden">{t.unitsWord}</span>
                    <span className="hidden sm:inline">{t.activeUnitsWord}</span>
                  </p>
                </div>
                <div
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-slate-950 bg-white shadow-sm sm:h-7 sm:w-7 ${
                    !gameState.gameOver && gameState.activePlayer === 'red'
                      ? 'animate-pulse'
                      : 'opacity-75'
                  }`}
                >
                  <span className="h-3 w-3 rounded-full bg-rose-600" />
                </div>
              </div>
            </div>
          )}

          {/* Multi-Faction Score Strip (3–6P Battle Royale & Real-Time Blitz) */}
          {isMultiFaction && (
            <div className="grid grid-cols-3 gap-1 sm:flex sm:flex-wrap sm:items-center sm:justify-center sm:gap-1.5">
              {gameState.factions.map((p) => {
                const pal = TEAM_COLORS[p];
                const isElim = gameState.eliminatedPlayers.includes(p);
                const isTurn =
                  !gameState.gameOver &&
                  gameState.mode !== 'realtime' &&
                  gameState.activePlayer === p;
                const rtE = gameState.mode === 'realtime' ? rtEnergies[p] : null;
                return (
                  <div
                    key={p}
                    className={`flex items-center justify-between gap-1.5 rounded-xl border-2 px-2 py-1 font-mono text-[10px] transition sm:px-3 ${
                      isElim
                        ? 'border-slate-900 bg-slate-950/60 opacity-45'
                        : isTurn
                          ? 'border-amber-300 bg-slate-900/95 shadow-[0_0_16px_rgba(251,191,36,0.28)]'
                          : 'border-slate-950 bg-slate-900/80'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full border border-slate-950"
                        style={{ backgroundColor: pal.mid }}
                      />
                      <span className="truncate font-black text-white uppercase">
                        {t.playerNames[p]}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {isElim ? (
                        <span className="rounded bg-rose-950 px-1 text-[8.5px] font-bold text-rose-300">
                          {t.eliminatedTag}
                        </span>
                      ) : rtE ? (
                        <span className="text-[9px] font-bold text-amber-300">
                          ⚡{rtE.charges}
                        </span>
                      ) : (
                        <span className="text-[9px] font-bold text-slate-400">
                          {gameState.activeCounts[p]}
                        </span>
                      )}
                      <span className="font-black text-white">
                        {String(gameState.scores[p]).padStart(2, '0')}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </header>

      {/* Full-Width Battlefield Arena */}
      <main className="relative z-10 mx-auto flex min-h-0 w-full max-w-[1480px] flex-1 flex-col px-1.5 pb-1.5 sm:px-5 sm:pb-2.5">
        <section className="relative flex min-h-0 flex-1 items-center justify-center">
          <TacticalBoardCanvas
            size={gameState.size}
            view={boardView}
            era={boardEra}
            lang={lang}
            tilt={boardTilt}
            onChangeTilt={setBoardTilt}
            grid={gameState.grid}
            territories={gameState.territories}
            activePlayer={gameState.activePlayer}
            lastMove={gameState.lastMove}
            effects={effects}
            pendingDrops={pendingDrops}
            stormRing={gameState.stormRing}
            stormWarning={Boolean(stormStatus?.warningActive)}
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
                  {t.opComplete}
                </p>
                <h2 className="game-logo-text mt-1 text-2xl font-black tracking-wide text-white uppercase">
                  {winnerHeading}
                </h2>

                {isMultiFaction ? (
                  <div className="mt-3 space-y-1 rounded-2xl border border-white/10 bg-slate-950/60 p-2.5 font-mono text-xs">
                    {sortedLeaderboard.map((p, idx) => (
                      <div key={p} className="flex items-center justify-between px-1">
                        <span className="flex items-center gap-2 font-bold text-slate-200">
                          <span className="text-slate-400">#{idx + 1}</span>
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: TEAM_COLORS[p].mid }}
                          />
                          {t.playerNames[p]}
                        </span>
                        <span className="font-black text-white">
                          {gameState.scores[p]} {t.pts}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 font-mono text-sm font-bold text-slate-200">
                    {t.blueScoreWord} <span className="text-sky-300">{gameState.scores.blue}</span>
                    {' — '}
                    <span className="text-rose-400">{gameState.scores.red}</span> {t.redScoreWord}
                  </p>
                )}

                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleReturnToMenu}
                    className="arcade-btn arcade-slate rounded-full px-4 py-2 font-mono text-xs font-black text-white uppercase"
                  >
                    {t.exit}
                  </button>
                  {gameState.mode !== 'realtime' && (
                    <button
                      type="button"
                      onClick={handleUndo}
                      disabled={gameState.history.length === 0}
                      className="arcade-btn arcade-amber rounded-full px-4 py-2 font-mono text-xs font-black text-slate-950 uppercase disabled:opacity-40"
                    >
                      {t.undo}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      sfx.playUiTap();
                      handleReset();
                    }}
                    className="arcade-btn arcade-gold rounded-full px-5 py-2 font-mono text-xs font-black text-slate-950 uppercase"
                  >
                    {t.playAgain}
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Bottom Floating Tactical Action Dock + Live Radio Ticker / Real-Time Energy Bar */}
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

          {/* Bottom Controls: Real-Time Energy Bar OR Turn-Based Undo/Pass/Reset */}
          {gameState.mode === 'realtime' ? (
            <div className="flex w-full items-center justify-between gap-2 sm:w-auto">
              {!gameState.demoMode && (
                <div className="flex flex-1 items-center gap-2 rounded-full border-2 border-slate-950 bg-slate-900/90 px-3 py-1.5 shadow-[0_2px_0_#020617] sm:flex-none">
                  <Zap className="h-3.5 w-3.5 shrink-0 fill-amber-300 text-amber-300" />
                  <span className="font-mono text-[10px] font-black text-amber-200">
                    {t.rtEnergyLabel(rtEnergies.blue.charges, REALTIME_MAX_CHARGES)}
                  </span>
                  <div className="flex items-center gap-1">
                    {Array.from({ length: REALTIME_MAX_CHARGES }, (_, i) => (
                      <span
                        key={i}
                        className={`h-2.5 w-3 rounded-sm border border-slate-950 transition ${
                          i < rtEnergies.blue.charges
                            ? 'bg-gradient-to-b from-amber-300 to-orange-500 shadow-[0_0_6px_rgba(251,191,36,0.7)]'
                            : 'bg-slate-800'
                        }`}
                      />
                    ))}
                  </div>
                  <span className="hidden font-mono text-[9.5px] text-slate-400 md:inline">
                    {t.rtHint}
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  sfx.playUiTap();
                  handleReset();
                }}
                className="arcade-btn arcade-red flex min-h-[36px] items-center justify-center gap-1.5 rounded-full px-4 py-1.5 font-mono text-xs font-black text-white uppercase sm:min-h-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t.reset}</span>
              </button>
            </div>
          ) : (
            <div className="grid w-full grid-cols-3 items-center gap-1.5 sm:flex sm:w-auto sm:gap-2">
              {gameState.territories.length > 0 && (
                <span className="hidden rounded-full border border-cyan-400/30 bg-slate-900/80 px-3 py-1.5 font-mono text-[10px] font-bold text-cyan-200 md:inline">
                  {t.sectorsSealed(gameState.territories.length)}
                </span>
              )}
              <button
                type="button"
                onClick={handleUndo}
                disabled={gameState.history.length === 0 || isAITurn || gameState.demoMode}
                className="arcade-btn arcade-slate flex min-h-[36px] items-center justify-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-xs font-black text-amber-200 uppercase disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-0 sm:px-4"
              >
                <Undo2 className="h-3.5 w-3.5 text-amber-300" />
                <span>{t.undo}</span>
              </button>

              <button
                type="button"
                onClick={handlePass}
                disabled={gameState.gameOver || isAITurn || gameState.demoMode}
                className={`arcade-btn flex min-h-[36px] items-center justify-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-xs font-black uppercase disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-0 sm:px-4 ${
                  gameState.consecutivePasses === 1
                    ? 'arcade-amber text-slate-950'
                    : 'arcade-green text-white'
                }`}
              >
                <SkipForward className="h-3.5 w-3.5" />
                <span>{gameState.consecutivePasses === 1 ? t.endTurn : t.pass}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  sfx.playUiTap();
                  handleReset();
                }}
                className="arcade-btn arcade-red flex min-h-[36px] items-center justify-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-xs font-black text-white uppercase sm:min-h-0 sm:px-4"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t.reset}</span>
              </button>
            </div>
          )}
        </footer>
      </main>

      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={t.battlefieldSettings}
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-3xl border-2 border-sky-400/50 bg-[#081933]/95 p-5 shadow-[0_24px_60px_rgba(2,6,23,0.92)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl border-2 border-slate-950 bg-gradient-to-b from-sky-400 to-blue-600 text-white shadow-sm">
                  <Settings className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="game-logo-text font-mono text-base font-black tracking-wide text-white uppercase">
                    {t.battlefieldSettings}
                  </h2>
                  <p className="font-mono text-[10px] font-bold text-slate-300">
                    {boardTitle} · {t.modeLabels[gameState.mode]}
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
              {/* Language Switcher */}
              <div>
                <p className="mb-1.5 font-mono text-[10px] font-bold tracking-widest text-slate-300 uppercase">
                  {t.languageLabel}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      sfx.playUiTap();
                      setLang('en');
                    }}
                    className={`arcade-btn flex items-center justify-center gap-1.5 rounded-2xl py-2 font-mono text-xs font-black ${
                      lang === 'en'
                        ? 'arcade-blue text-white'
                        : 'arcade-slate text-slate-300'
                    }`}
                  >
                    <Languages className="h-3.5 w-3.5" />
                    <span>English</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      sfx.playUiTap();
                      setLang('ru');
                    }}
                    className={`arcade-btn flex items-center justify-center gap-1.5 rounded-2xl py-2 font-mono text-xs font-black ${
                      lang === 'ru'
                        ? 'arcade-amber text-slate-950'
                        : 'arcade-slate text-slate-300'
                    }`}
                  >
                    <Languages className="h-3.5 w-3.5" />
                    <span>Русский</span>
                  </button>
                </div>
              </div>

              {/* Board View */}
              <div>
                <p className="mb-1.5 font-mono text-[10px] font-bold tracking-widest text-slate-300 uppercase">
                  {t.mapViewLabel}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      sfx.playUiTap();
                      setBoardView('2d');
                    }}
                    className={`arcade-btn flex items-center justify-center gap-1.5 rounded-2xl py-2 font-mono text-xs font-black ${
                      boardView === '2d'
                        ? 'arcade-blue text-white'
                        : 'arcade-slate text-slate-300'
                    }`}
                  >
                    <Layers className="h-3.5 w-3.5" />
                    <span>{t.view2dFlat}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      sfx.playUiTap();
                      setBoardView('3d');
                    }}
                    className={`arcade-btn flex items-center justify-center gap-1.5 rounded-2xl py-2 font-mono text-xs font-black ${
                      boardView === '3d'
                        ? 'arcade-amber text-slate-950'
                        : 'arcade-slate text-slate-300'
                    }`}
                  >
                    <Box className="h-3.5 w-3.5" />
                    <span>{t.view3dTable}</span>
                  </button>
                </div>
              </div>

              {/* Camera Angle (shown when 3D) */}
              {boardView === '3d' && (
                <div>
                  <p className="mb-1.5 font-mono text-[10px] font-bold tracking-widest text-slate-300 uppercase">
                    {t.cameraAngleLabel}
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
                          onClick={() => {
                            sfx.playUiTap();
                            setBoardTilt({ ...preset.tilt });
                          }}
                          className={`arcade-btn rounded-2xl py-2 font-mono text-xs font-black ${
                            active
                              ? 'arcade-amber text-slate-950'
                              : 'arcade-slate text-slate-200'
                          }`}
                        >
                          {t.camPresets[preset.id]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Army Era */}
              <div>
                <p className="mb-1.5 font-mono text-[10px] font-bold tracking-widest text-slate-300 uppercase">
                  {t.troopEraLabel}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      sfx.playUiTap();
                      setBoardEra('modern');
                    }}
                    className={`arcade-btn flex items-center justify-center gap-1.5 rounded-2xl py-2 font-mono text-xs font-black ${
                      boardEra === 'modern'
                        ? 'arcade-blue text-white'
                        : 'arcade-slate text-slate-300'
                    }`}
                  >
                    <Shield className="h-3.5 w-3.5" />
                    <span>{t.eraModernLong}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      sfx.playUiTap();
                      setBoardEra('classic');
                    }}
                    className={`arcade-btn flex items-center justify-center gap-1.5 rounded-2xl py-2 font-mono text-xs font-black ${
                      boardEra === 'classic'
                        ? 'arcade-amber text-slate-950'
                        : 'arcade-slate text-slate-300'
                    }`}
                  >
                    <Shield className="h-3.5 w-3.5" />
                    <span>{t.eraClassicLong}</span>
                  </button>
                </div>
              </div>

              {/* Audio Controls */}
              <div>
                <p className="mb-1.5 font-mono text-[10px] font-bold tracking-widest text-slate-300 uppercase">
                  {t.audioCommsLabel}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={toggleMusic}
                    className={`arcade-btn flex items-center justify-center gap-1.5 rounded-2xl py-2 font-mono text-xs font-black ${
                      musicEnabled
                        ? 'arcade-blue text-white'
                        : 'arcade-slate text-slate-300'
                    }`}
                  >
                    <Music className="h-3.5 w-3.5" />
                    <span>{t.bgmState(musicEnabled)}</span>
                  </button>
                  <button
                    type="button"
                    onClick={toggleSound}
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
                    <span>{t.sfxState(soundEnabled)}</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    sfx.playUiTap();
                    music.nextTrack();
                  }}
                  className="arcade-btn arcade-slate mt-2 flex w-full items-center justify-between rounded-2xl px-3.5 py-2 font-mono text-[11px] font-bold text-slate-200"
                >
                  <span className="truncate">
                    {t.trackLabel(trackInfo.index, trackInfo.total, trackInfo.title)}
                  </span>
                  <span className="ml-2 flex shrink-0 items-center gap-1 text-sky-300">
                    {t.nextShort} <SkipForward className="h-3.5 w-3.5" />
                  </span>
                </button>
              </div>

              {/* Match Utility Links */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    sfx.playUiTap();
                    handleCopyShareLink();
                  }}
                  className="arcade-btn arcade-slate flex items-center justify-center gap-1.5 rounded-2xl py-2 font-mono text-xs font-black text-slate-100"
                >
                  {linkCopied ? (
                    <Check className="h-3.5 w-3.5 text-lime-300" />
                  ) : (
                    <Link2 className="h-3.5 w-3.5 text-sky-300" />
                  )}
                  <span>{linkCopied ? t.copiedBtn : t.shareBtn}</span>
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
                  <span>{t.exitMatch}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <RulesModal open={rulesOpen} lang={lang} onClose={() => setRulesOpen(false)} />
    </div>
  );
}
