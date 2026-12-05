import { applyMove, createInitialGameState, isActiveSoldier } from '../engine/rules';
import type { BoardEra, BoardView, Coord, DeploymentEffect, Player } from '../types/game';
import {
  computeBoardLayout,
  DEFAULT_TILT,
  draw3DCommandTableSlab,
  drawBattlefieldGroundTerrain,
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
  { r: 5, c: 5 }, // Blue -> seals perimeter & captures (4,4) + (4,5)!
  { r: 6, c: 2 }, // Red flank
  { r: 2, c: 4 }, // Blue
  { r: 5, c: 2 }, // Red
];

const MOVE_INTERVAL_MS = 780;
const HOLD_TAIL_MS = 3200;
const CYCLE_DURATION_MS = SCRIPT_MOVES.length * MOVE_INTERVAL_MS + HOLD_TAIL_MS;

export interface MenuStageRenderOptions {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  variant: 'launch' | 'menu';
  era: BoardEra;
  view: BoardView;
  now: number;
  elapsedSinceMount: number;
  commandPulseAt?: number;
}

/**
 * Renders the animated game backdrop shared by LaunchScreen and MainMenu:
 * - Atmospheric ambient battle embers & subtle horizon grid
 * - Live choreographed 9x9 tactical command table with realistic ground terrain & spin-up soldier flights
 * - Full-body realistic flanking Generals (Blue on left, Red on right) standing watch & dispatching units
 */
export function renderMenuGameStage(opts: MenuStageRenderOptions): void {
  const {
    ctx,
    width,
    height,
    variant,
    era,
    view,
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

  // Soft dual-team flanking ambient glows behind each General
  const blueGlow = ctx.createRadialGradient(width * 0.16, height * 0.54, 10, width * 0.16, height * 0.54, width * 0.28);
  blueGlow.addColorStop(0, 'rgba(56, 189, 248, 0.16)');
  blueGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = blueGlow;
  ctx.fillRect(0, 0, width, height);

  const redGlow = ctx.createRadialGradient(width * 0.84, height * 0.54, 10, width * 0.84, height * 0.54, width * 0.28);
  redGlow.addColorStop(0, 'rgba(244, 63, 94, 0.16)');
  redGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = redGlow;
  ctx.fillRect(0, 0, width, height);

  // 2. Choreographed Live Skirmish State on a 9x9 Command Table
  const cycleMs = elapsedSinceMount % CYCLE_DURATION_MS;
  const moveStepCount = Math.min(
    SCRIPT_MOVES.length,
    Math.floor(cycleMs / MOVE_INTERVAL_MS) + 1
  );

  let state = createInitialGameState(9, 'pvp');
  const effects: DeploymentEffect[] = [];
  const cycleOriginNow = now - cycleMs;

  for (let i = 0; i < moveStepCount; i++) {
    const moveStartedAt = cycleOriginNow + i * MOVE_INTERVAL_MS;
    const coord = SCRIPT_MOVES[i];
    const mover = state.activePlayer;
    const res = applyMove(state, coord, moveStartedAt);
    if (res.valid) {
      state = res.nextState;
      const isCapture = res.capture.capturedCount > 0 || res.capture.liberatedCount > 0;
      if (now - moveStartedAt < 2200) {
        effects.push({ coord, player: mover, startedAt: moveStartedAt, isCapture });
      }
    }
  }

  // Slowly breathe the camera yaw subtly so the tilted battlefield table feels alive
  const yawDrift = Math.sin(now * 0.00042) * 5.5;
  const stageTilt = {
    pitchDeg: variant === 'launch' ? 42 : 40,
    yawDeg: (view === '3d' ? DEFAULT_TILT.yawDeg : 10) + yawDrift,
  };
  const stageView: BoardView = variant === 'launch' ? '3d' : view;

  // Position mini command table cleanly in viewport
  const boardDim =
    variant === 'launch'
      ? Math.min(width * 0.72, height * 0.76)
      : Math.min(width * 0.84, height * 0.86);
  const layout = computeBoardLayout(width, height, 9, {
    zoom: boardDim / Math.max(200, Math.min(width, height) * 0.884),
    panX: 0,
    panY: variant === 'launch' ? height * 0.1 : 0,
  });

  const proj = (fx: number, fy: number) =>
    projectPoint(fx, fy, width, height, stageView, stageTilt);
  const projCoord = (c: Coord) => {
    const flat = gridToPixel(c, layout);
    return proj(flat.x, flat.y);
  };

  // Compute flanking General positions (always visible on wide, tucked gracefully on mobile)
  const isCompact = width < 760;
  const leftGenX = isCompact ? width * 0.14 : Math.max(105, Math.min(width * 0.16, 230));
  const rightGenX = isCompact ? width * 0.86 : width - Math.max(105, Math.min(width * 0.16, 230));
  const genStandY =
    variant === 'launch'
      ? isCompact
        ? height * 0.76
        : height * 0.56
      : height * 0.55;
  const genScale = isCompact
    ? Math.max(0.55, Math.min(0.85, width / 560))
    : Math.max(0.92, Math.min(1.52, width / 880));

  const getLaunchAnchor = (player: Player) => ({
    x: (player === 'blue' ? leftGenX : rightGenX) + (player === 'blue' ? 30 : -30) * genScale,
    y: genStandY - (player === 'blue' ? 34 : 18) * genScale,
  });

  // 3. Draw Miniature Battlefield Board Under UI
  ctx.save();
  ctx.globalAlpha = variant === 'launch' ? 0.86 : 0.44;

  if (stageView === '3d') {
    draw3DCommandTableSlab(ctx, width, height, layout, stageTilt);
  }
  drawBattlefieldGroundTerrain(ctx, layout, stageView, era, proj);

  // Territories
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

  // Grid lines
  ctx.save();
  ctx.strokeStyle = 'rgba(186, 204, 224, 0.24)';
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
  ctx.restore();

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

  // Settled & Captured Diorama Soldiers
  const effectByKey = new Map<string, DeploymentEffect>();
  for (const eff of effects) effectByKey.set(`${eff.coord.r},${eff.coord.c}`, eff);
  const captureTimeByKey = new Map<string, number>();
  for (const t of state.territories) {
    for (const c of t.cells) captureTimeByKey.set(`${c.r},${c.c}`, t.createdAtTime);
  }

  const inFlight: DeploymentEffect[] = [];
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
    const eff = effectByKey.get(`${r},${c}`);
    if (eff && now - eff.startedAt >= 0 && now - eff.startedAt < DISPATCH_FLIGHT_MS) {
      inFlight.push(eff);
      continue;
    }
    const pt = projCoord({ r, c });
    const surrendered = cell.capturedBy !== null;
    const capT = captureTimeByKey.get(`${r},${c}`);
    const surrenderProgress =
      surrendered && capT !== undefined
        ? Math.max(0, Math.min(1, (now - capT - 420) / 600))
        : surrendered
          ? 1
          : 0;
    const bob = surrendered ? 0 : Math.sin(now * 0.0036 + r + c * 1.4) * 1.2;

    drawRealisticSoldierUnit(ctx, pt.x, pt.y, Math.max(8, layout.unitRadius * pt.scale), cell.soldier, stageView, {
      era,
      surrendered,
      surrenderProgress,
      bobOffset: bob,
    });
  }

  // Parabolic Spin-Up Flights from Generals onto the Diorama Board
  for (const eff of inFlight) {
    const flightT = Math.max(0, Math.min(1, (now - eff.startedAt) / DISPATCH_FLIGHT_MS));
    const ease = flightT < 0.5 ? 4 * flightT ** 3 : 1 - Math.pow(-2 * flightT + 2, 3) / 2;
    const startPt = getLaunchAnchor(eff.player);
    const endPt = projCoord(eff.coord);
    const arcPeak = Math.min(100, Math.max(40, Math.hypot(endPt.x - startPt.x, endPt.y - startPt.y) * 0.22));
    const curX = startPt.x + (endPt.x - startPt.x) * ease;
    const curY = startPt.y + (endPt.y - startPt.y) * ease - Math.sin(flightT * Math.PI) * arcPeak;
    const pal = TEAM_COLORS[eff.player];

    ctx.save();
    ctx.strokeStyle = pal.primary;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.65 * (1 - flightT * 0.4);
    ctx.beginPath();
    ctx.moveTo(startPt.x, startPt.y);
    ctx.quadraticCurveTo(
      (startPt.x + endPt.x) * 0.5,
      Math.min(startPt.y, endPt.y) - arcPeak * 1.15,
      curX,
      curY
    );
    ctx.stroke();
    ctx.restore();

    drawRealisticSoldierUnit(
      ctx,
      curX,
      curY,
      Math.max(8, layout.unitRadius * endPt.scale),
      eff.player,
      stageView,
      {
        era,
        scale: 0.52 + 0.56 * flightT,
        spinFactor: Math.cos(flightT * Math.PI * 4),
        dropHeight: 8,
      }
    );
  }
  ctx.restore();

  // 4. Center Readability Scrim (keeps UI / Title crisp without hiding Generals)
  const scrimW = variant === 'launch' ? width * 0.55 : Math.min(540, width * 0.72);
  const scrimGrad = ctx.createRadialGradient(
    width * 0.5,
    variant === 'launch' ? height * 0.42 : height * 0.5,
    20,
    width * 0.5,
    variant === 'launch' ? height * 0.42 : height * 0.5,
    scrimW * 0.78
  );
  scrimGrad.addColorStop(0, variant === 'launch' ? 'rgba(4, 8, 18, 0.72)' : 'rgba(4, 8, 18, 0.55)');
  scrimGrad.addColorStop(1, 'rgba(4, 8, 18, 0)');
  ctx.fillStyle = scrimGrad;
  ctx.fillRect(0, 0, width, height);

  // 5. Realistic Animated Flanking Generals (Left Blue, Right Red)
  const latestTerritory = state.territories[state.territories.length - 1];
  const recentCap =
    latestTerritory && now - latestTerritory.createdAtTime < 1400 ? latestTerritory.owner : null;

  const uiDispatchAge = commandPulseAt > 0 ? now - commandPulseAt : 9999;
  const uiPulse = uiDispatchAge >= 0 && uiDispatchAge < 520 ? uiDispatchAge / 520 : null;

  const getDispatch = (p: Player): number | null => {
    for (let i = effects.length - 1; i >= 0; i--) {
      if (effects[i].player !== p) continue;
      const dt = now - effects[i].startedAt;
      if (dt >= 0 && dt < DISPATCH_FLIGHT_MS) return dt / DISPATCH_FLIGHT_MS;
    }
    return p === 'blue' ? uiPulse : null;
  };

  const genAlpha = variant === 'menu' && isCompact ? 0.42 : 0.98;

  drawSingleGeneral(ctx, leftGenX, genStandY, genScale, 'blue', era, {
    isActiveTurn: state.activePlayer === 'blue',
    justCaptured: recentCap === 'blue',
    dispatchProgress: getDispatch('blue'),
    alpha: genAlpha,
    now,
  });

  drawSingleGeneral(ctx, rightGenX, genStandY, genScale, 'red', era, {
    isActiveTurn: state.activePlayer === 'red',
    justCaptured: recentCap === 'red',
    dispatchProgress: getDispatch('red'),
    alpha: genAlpha,
    now,
  });

  // 6. Floating Atmospheric Battlefield Embers
  ctx.save();
  for (let i = 0; i < 18; i++) {
    const isBlue = i % 2 === 0;
    const t = ((now * 0.00018 + i * 0.13) % 1);
    const xBase = isBlue ? leftGenX + ((i * 59) % 140) - 50 : rightGenX - ((i * 59) % 140) + 50;
    const px = xBase + Math.sin(t * 7 + i) * 14;
    const py = genStandY + 90 - t * 240;
    ctx.beginPath();
    ctx.arc(px, py, 1.3 + (i % 3) * 0.4, 0, Math.PI * 2);
    ctx.fillStyle = isBlue ? '#7dd3fc' : '#fb7185';
    ctx.globalAlpha = Math.sin(t * Math.PI) * 0.45;
    ctx.fill();
  }
  ctx.restore();
}
