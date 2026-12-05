import { applyMove, createInitialGameState, isActiveSoldier } from '../engine/rules';
import type {
  BoardEra,
  BoardView,
  Coord,
  DeploymentEffect,
  GameState,
  Language,
  Player,
} from '../types/game';
import {
  computeBoardLayout,
  DEFAULT_TILT,
  draw3DCommandTableSlab,
  drawBattlefieldGroundTerrain,
  drawEmergingSoldierUnit,
  drawRealisticSoldierUnit,
  gridToPixel,
  projectPoint,
  TEAM_COLORS,
} from './drawBoard';
import { DISPATCH_FLIGHT_MS, drawSingleGeneral } from './drawGenerals';

const SCRIPT_MOVES: Coord[] = [
  { r: 3, c: 4 }, // Blue
  { r: 4, c: 4 }, // Red (target)
  { r: 3, c: 5 }, // Blue
  { r: 4, c: 5 }, // Red (target)
  { r: 4, c: 6 }, // Blue
  { r: 2, c: 2 }, // Red flank
  { r: 4, c: 3 }, // Blue
  { r: 6, c: 6 }, // Red flank
  { r: 5, c: 4 }, // Blue
  { r: 2, c: 6 }, // Red flank
  { r: 5, c: 5 }, // Blue -> seals perimeter & captures (4,4) + (4,5)
  { r: 6, c: 2 }, // Red flank
  { r: 2, c: 4 }, // Blue
  { r: 5, c: 2 }, // Red
];

interface ScriptKeyframe {
  state: GameState;
  moveCoord: Coord;
  mover: Player;
  isCapture: boolean;
  territoryTimestamps: number[];
}

// Precompute once at module load so menu/launch 60fps animation runs zero flood-fills per frame
const PRECOMPUTED_FRAMES: ScriptKeyframe[] = (() => {
  const frames: ScriptKeyframe[] = [];
  let cur = createInitialGameState(9, 'pvp');
  for (let i = 0; i < SCRIPT_MOVES.length; i++) {
    const coord = SCRIPT_MOVES[i];
    const mover = cur.activePlayer;
    const res = applyMove(cur, coord, i * 1000);
    if (res.valid) {
      cur = res.nextState;
      frames.push({
        state: cur,
        moveCoord: coord,
        mover,
        isCapture: res.capture.capturedCount > 0 || res.capture.liberatedCount > 0,
        territoryTimestamps: cur.territories.map((t) => t.createdAtTime),
      });
    }
  }
  return frames;
})();

const MOVE_INTERVAL_MS = 820;
const HOLD_TAIL_MS = 3000;
const FADE_TAIL_MS = 650;
const CYCLE_DURATION_MS = SCRIPT_MOVES.length * MOVE_INTERVAL_MS + HOLD_TAIL_MS;

export interface MenuStageRenderOptions {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  variant: 'launch' | 'menu';
  era: BoardEra;
  view: BoardView;
  lang?: Language;
  now: number;
  elapsedSinceMount: number;
  commandPulseAt?: number;
}

/**
 * Renders the smooth animated game backdrop shared by LaunchScreen and MainMenu:
 * - Atmospheric ambient battle embers
 * - Pre-choreographed 9x9 tactical Low-3D command table with realistic ground terrain & emerging soldiers
 * - Smoothly breathing flanking Generals (Blue on left, Red on right)
 */
export function renderMenuGameStage(opts: MenuStageRenderOptions): void {
  const {
    ctx,
    width,
    height,
    variant,
    era,
    view,
    lang = 'en',
    now,
    elapsedSinceMount,
    commandPulseAt = 0,
  } = opts;

  ctx.clearRect(0, 0, width, height);

  // 1. Deep Atmospheric War Room Backdrop
  const bg = ctx.createRadialGradient(
    width * 0.5,
    height * 0.45,
    Math.min(width, height) * 0.08,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.85
  );
  bg.addColorStop(0, era === 'classic' ? '#14171f' : '#0b1829');
  bg.addColorStop(0.55, '#070e1c');
  bg.addColorStop(1, '#03060c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle flanking halos
  const blueGlow = ctx.createRadialGradient(
    width * 0.14,
    height * 0.54,
    10,
    width * 0.14,
    height * 0.54,
    width * 0.26
  );
  blueGlow.addColorStop(0, 'rgba(56, 189, 248, 0.16)');
  blueGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = blueGlow;
  ctx.fillRect(0, 0, width, height);

  const redGlow = ctx.createRadialGradient(
    width * 0.86,
    height * 0.54,
    10,
    width * 0.86,
    height * 0.54,
    width * 0.26
  );
  redGlow.addColorStop(0, 'rgba(244, 63, 94, 0.16)');
  redGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = redGlow;
  ctx.fillRect(0, 0, width, height);

  // 2. Look Up Precomputed Skirmish Frame
  const cycleMs = elapsedSinceMount % CYCLE_DURATION_MS;
  const cycleOriginNow = now - cycleMs;
  const activeStepIdx = Math.min(
    PRECOMPUTED_FRAMES.length - 1,
    Math.floor(cycleMs / MOVE_INTERVAL_MS)
  );
  const frame = PRECOMPUTED_FRAMES[activeStepIdx];
  const state = frame.state;

  const fadeOutStart = CYCLE_DURATION_MS - FADE_TAIL_MS;
  const loopUnitAlpha =
    cycleMs > fadeOutStart ? Math.max(0, 1 - (cycleMs - fadeOutStart) / FADE_TAIL_MS) : 1;

  const effects: DeploymentEffect[] = [];
  for (let i = Math.max(0, activeStepIdx - 3); i <= activeStepIdx; i++) {
    const moveStartedAt = cycleOriginNow + i * MOVE_INTERVAL_MS;
    if (now - moveStartedAt < 2200) {
      const f = PRECOMPUTED_FRAMES[i];
      effects.push({
        coord: f.moveCoord,
        player: f.mover,
        startedAt: moveStartedAt,
        isCapture: f.isCapture,
      });
    }
  }

  // Smooth Low-3D camera framing
  const yawDrift = Math.sin(now * 0.00024) * 4.2;
  const stageView: BoardView = variant === 'launch' ? '3d' : view;
  const stageTilt = {
    pitchDeg: DEFAULT_TILT.pitchDeg,
    yawDeg: DEFAULT_TILT.yawDeg + yawDrift,
  };

  // Size board generously so it spreads visibly around & behind the translucent menu
  const boardDim =
    variant === 'launch'
      ? Math.min(width * 0.78, height * 0.82)
      : Math.min(width * 0.88, height * 0.94);
  const layout = computeBoardLayout(width, height, 9, {
    zoom: boardDim / Math.max(200, Math.min(width, height) * 0.884),
    panX: 0,
    panY: variant === 'launch' ? height * 0.08 : 0,
  });

  const proj = (fx: number, fy: number) =>
    projectPoint(fx, fy, width, height, stageView, stageTilt);
  const projCoord = (c: Coord) => {
    const flat = gridToPixel(c, layout);
    return proj(flat.x, flat.y);
  };
  const pitchCos = Math.cos(stageTilt.pitchDeg * (Math.PI / 180));

  // Flanking General geometry
  const isPhone = width < 560;
  const isCompact = width < 760;
  const leftGenX = isPhone ? width * 0.15 : isCompact ? width * 0.14 : Math.max(96, Math.min(width * 0.14, 210));
  const rightGenX = isPhone ? width * 0.85 : isCompact ? width * 0.86 : width - Math.max(96, Math.min(width * 0.14, 210));
  const genStandY =
    variant === 'launch'
      ? isPhone
        ? height * 0.81
        : isCompact
          ? height * 0.76
          : height * 0.56
      : isPhone
        ? height * 0.84
        : height * 0.54;
  const genScale = isPhone
    ? Math.max(0.46, Math.min(0.62, width / 650))
    : isCompact
      ? Math.max(0.55, Math.min(0.82, width / 560))
      : Math.max(0.92, Math.min(1.48, width / 880));

  // 3. Render Live Battlefield Surface & Skirmish
  ctx.save();
  ctx.globalAlpha = variant === 'launch' ? 0.94 : 0.86;

  if (stageView === '3d') {
    draw3DCommandTableSlab(ctx, width, height, layout, stageTilt);
  }
  drawBattlefieldGroundTerrain(ctx, layout, stageView, era, proj);

  // Grid lines
  ctx.save();
  ctx.strokeStyle = 'rgba(186, 204, 224, 0.25)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 9; i++) {
    const fy = layout.originY + i * layout.step;
    const l = proj(layout.originX, fy);
    const r = proj(layout.originX + layout.boardSpan, fy);
    ctx.beginPath();
    ctx.moveTo(l.x, l.y);
    ctx.lineTo(r.x, r.y);
    ctx.stroke();

    const fx = layout.originX + i * layout.step;
    const t = proj(fx, layout.originY);
    const b = proj(fx, layout.originY + layout.boardSpan);
    ctx.beginPath();
    ctx.moveTo(t.x, t.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  // Subtle grid-emanating edge glow around the outer border
  const fTL = proj(layout.originX, layout.originY);
  const fTR = proj(layout.originX + layout.boardSpan, layout.originY);
  const fBR = proj(layout.originX + layout.boardSpan, layout.originY + layout.boardSpan);
  const fBL = proj(layout.originX, layout.originY + layout.boardSpan);
  ctx.beginPath();
  ctx.moveTo(fTL.x, fTL.y);
  ctx.lineTo(fTR.x, fTR.y);
  ctx.lineTo(fBR.x, fBR.y);
  ctx.lineTo(fBL.x, fBL.y);
  ctx.closePath();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
  ctx.lineWidth = 4.5;
  ctx.stroke();
  ctx.shadowColor = 'rgba(125, 211, 252, 0.52)';
  ctx.shadowBlur = 10;
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.42)';
  ctx.lineWidth = 1.35;
  ctx.stroke();
  ctx.restore();

  // Fading territories & soldiers near end of loop so cycle restarts effortlessly
  ctx.save();
  ctx.globalAlpha *= loopUnitAlpha;

  for (const territory of state.territories) {
    if (territory.perimeter.length < 3) continue;
    const palette = TEAM_COLORS[territory.owner];
    ctx.save();
    ctx.beginPath();
    territory.perimeter.forEach((p, idx) => {
      const pt = projCoord(p);
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.closePath();
    ctx.fillStyle = palette.fillAlpha;
    ctx.fill();
    ctx.strokeStyle = palette.borderAlpha;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  // 8-Way Tactical Links
  const dirs = [
    { dr: 0, dc: 1 },
    { dr: 1, dc: -1 },
    { dr: 1, dc: 0 },
    { dr: 1, dc: 1 },
  ];
  ctx.save();
  ctx.lineCap = 'round';
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const cell = state.grid[r][c];
      if (!isActiveSoldier(cell) || !cell.soldier) continue;
      const p1 = projCoord({ r, c });
      const pal = TEAM_COLORS[cell.soldier];
      for (const { dr, dc } of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;
        if (!isActiveSoldier(state.grid[nr][nc], cell.soldier)) continue;
        const p2 = projCoord({ r: nr, c: nc });
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.strokeStyle = pal.link;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }
  }
  ctx.restore();

  // Soldiers (emerging from underground on deployment, or standing guard)
  const effectByKey = new Map<string, DeploymentEffect>();
  for (const eff of effects) effectByKey.set(`${eff.coord.r},${eff.coord.c}`, eff);
  const captureStepByKey = new Map<string, number>();
  for (const t of state.territories) {
    const capStepIdx = Math.round(t.createdAtTime / 1000);
    for (const c of t.cells) captureStepByKey.set(`${c.r},${c.c}`, capStepIdx);
  }

  const soldiersToDraw: { r: number; c: number; y: number }[] = [];
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (state.grid[r][c].soldier) {
        soldiersToDraw.push({ r, c, y: projCoord({ r, c }).y });
      }
    }
  }
  soldiersToDraw.sort((a, b) => a.y - b.y);

  for (const { r, c } of soldiersToDraw) {
    const cell = state.grid[r][c];
    if (!cell.soldier) continue;
    const key = `${r},${c}`;
    const eff = effectByKey.get(key);
    const pt = projCoord({ r, c });
    const radius = Math.max(8, layout.unitRadius * pt.scale);

    if (eff) {
      const dt = now - eff.startedAt;
      if (dt >= 0 && dt < DISPATCH_FLIGHT_MS) {
        drawEmergingSoldierUnit(
          ctx,
          pt.x,
          pt.y,
          radius,
          eff.player,
          stageView,
          era,
          dt / DISPATCH_FLIGHT_MS,
          pitchCos
        );
        continue;
      }
    }

    const surrendered = cell.capturedBy !== null;
    const capStep = captureStepByKey.get(key);
    const capStartedAt = capStep !== undefined ? cycleOriginNow + capStep * MOVE_INTERVAL_MS : undefined;
    const surrenderProgress =
      surrendered && capStartedAt !== undefined
        ? Math.max(0, Math.min(1, (now - capStartedAt - 360) / 580))
        : surrendered
          ? 1
          : 0;
    const bob = surrendered ? 0 : Math.sin(now * 0.003 + r + c * 1.4) * 0.9;

    drawRealisticSoldierUnit(ctx, pt.x, pt.y, radius, cell.soldier, stageView, {
      era,
      surrendered,
      surrenderProgress,
      bobOffset: bob,
    });
  }

  ctx.restore();
  ctx.restore();

  // 4. Flanking Generals Standing Smoothly on Command Plinths
  const latestTerritory = state.territories[state.territories.length - 1];
  const latestCapAt = latestTerritory
    ? cycleOriginNow + Math.round(latestTerritory.createdAtTime / 1000) * MOVE_INTERVAL_MS
    : -99999;
  const recentCap =
    latestTerritory && now - latestCapAt < 1400 ? latestTerritory.owner : null;

  const uiDispatchAge = commandPulseAt > 0 ? now - commandPulseAt : 9999;
  const uiPulse = uiDispatchAge >= 0 && uiDispatchAge < 480 ? uiDispatchAge / 480 : null;

  const getDispatch = (p: Player): number | null => {
    for (let i = effects.length - 1; i >= 0; i--) {
      if (effects[i].player !== p) continue;
      const dt = now - effects[i].startedAt;
      if (dt >= 0 && dt < DISPATCH_FLIGHT_MS) return dt / DISPATCH_FLIGHT_MS;
    }
    return p === 'blue' ? uiPulse : null;
  };

  // Show crisp smaller Generals cleanly in lower portrait corners on mobile Main Menu too
  const genAlpha = variant === 'menu' ? (isPhone ? 0.88 : isCompact ? 0.58 : 0.98) : 0.98;

  drawSingleGeneral(ctx, leftGenX, genStandY, genScale, 'blue', era, {
    isActiveTurn: state.activePlayer === 'blue',
    justCaptured: recentCap === 'blue',
    dispatchProgress: getDispatch('blue'),
    alpha: genAlpha,
    now,
    lang,
  });

  drawSingleGeneral(ctx, rightGenX, genStandY, genScale, 'red', era, {
    isActiveTurn: state.activePlayer === 'red',
    justCaptured: recentCap === 'red',
    dispatchProgress: getDispatch('red'),
    alpha: genAlpha,
    now,
    lang,
  });

  // 5. Soft Ambient Embers
  ctx.save();
  for (let i = 0; i < 16; i++) {
    const isBlue = i % 2 === 0;
    const t = (now * 0.00016 + i * 0.13) % 1;
    const xBase = isBlue ? leftGenX + ((i * 59) % 130) - 45 : rightGenX - ((i * 59) % 130) + 45;
    const px = xBase + Math.sin(t * 7 + i) * 12;
    const py = genStandY + 85 - t * 230;
    ctx.beginPath();
    ctx.arc(px, py, 1.3 + (i % 3) * 0.35, 0, Math.PI * 2);
    ctx.fillStyle = isBlue ? '#7dd3fc' : '#fb7185';
    ctx.globalAlpha = Math.sin(t * Math.PI) * 0.42;
    ctx.fill();
  }
  ctx.restore();
}
