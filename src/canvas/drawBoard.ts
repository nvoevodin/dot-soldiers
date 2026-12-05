import type {
  BoardEra,
  BoardSize,
  BoardView,
  CellState,
  Coord,
  DeploymentEffect,
  Language,
  PendingDrop,
  Player,
  TerritoryPolygon,
} from '../types/game';
import { formatColumnLabel, isActiveSoldier, isValidPlacement } from '../engine/rules';
import { DISPATCH_FLIGHT_MS, drawBattlefieldGenerals } from './drawGenerals';
import { getBattlefieldGroundCanvas, getProcessedSprite, type SpriteTint } from './spriteLoader';

const SOLDIER_SPRITE_PATHS: Record<BoardEra, { blue: string; red: string }> = {
  modern: {
    blue: './soldiers/soldier-blue.png',
    red: './soldiers/soldier-red.png',
  },
  classic: {
    blue: './soldiers/classic-soldier-blue.png',
    red: './soldiers/classic-soldier-red.png',
  },
};

function getSoldierSprite(era: BoardEra, player: Player) {
  if (player === 'red') {
    return getProcessedSprite(SOLDIER_SPRITE_PATHS[era].red);
  }
  if (player === 'blue') {
    return getProcessedSprite(SOLDIER_SPRITE_PATHS[era].blue);
  }
  return getProcessedSprite(SOLDIER_SPRITE_PATHS[era].blue, player as SpriteTint);
}

export interface BoardCamera {
  zoom: number;
  panX: number;
  panY: number;
}

export interface TiltConfig {
  /** Forward/back tilt angle in degrees (10..58) */
  pitchDeg: number;
  /** Sideways rotation angle in degrees (-45..45) */
  yawDeg: number;
}

export const DEFAULT_TILT: TiltConfig = {
  pitchDeg: 50,
  yawDeg: 0,
};

export interface RenderBoardParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  size: BoardSize;
  grid: CellState[][];
  territories: TerritoryPolygon[];
  activePlayer: Player;
  hoverCoord: Coord | null;
  lastMove: Coord | null;
  effects: DeploymentEffect[];
  pendingDrops?: PendingDrop[];
  stormRing?: number;
  stormWarning?: boolean;
  canInteract: boolean;
  camera: BoardCamera;
  view: BoardView;
  era?: BoardEra;
  lang?: Language;
  tilt?: TiltConfig;
  now: number;
}

export const TEAM_COLORS = {
  blue: {
    primary: '#7dd3fc',
    bright: '#f0f9ff',
    mid: '#38bdf8',
    dark: '#0284c7',
    visor: '#ffffff',
    pedTop: '#e0f2fe',
    pedInner: '#38bdf8',
    pedOuter: '#0369a1',
    fillAlpha: 'rgba(125, 211, 252, 0.18)',
    hatch: 'rgba(56, 189, 248, 0.09)',
    borderAlpha: 'rgba(125, 211, 252, 0.72)',
    link: 'rgba(125, 211, 252, 0.72)',
    linkGlow: 'rgba(56, 189, 248, 0.28)',
    ring: 'rgba(125, 211, 252, 0.9)',
  },
  red: {
    primary: '#fb7185',
    bright: '#ffe4e6',
    mid: '#ef4444',
    dark: '#991b1b',
    visor: '#fecdd3',
    pedTop: '#9f1239',
    pedInner: '#be123c',
    pedOuter: '#4c0519',
    fillAlpha: 'rgba(244, 63, 94, 0.20)',
    hatch: 'rgba(251, 113, 133, 0.09)',
    borderAlpha: 'rgba(251, 113, 133, 0.72)',
    link: 'rgba(251, 113, 133, 0.72)',
    linkGlow: 'rgba(225, 29, 72, 0.30)',
    ring: 'rgba(251, 113, 133, 0.92)',
  },
  green: {
    primary: '#4ade80',
    bright: '#dcfce7',
    mid: '#22c55e',
    dark: '#15803d',
    visor: '#bbf7d0',
    pedTop: '#166534',
    pedInner: '#22c55e',
    pedOuter: '#052e16',
    fillAlpha: 'rgba(34, 197, 94, 0.19)',
    hatch: 'rgba(74, 222, 128, 0.09)',
    borderAlpha: 'rgba(74, 222, 128, 0.74)',
    link: 'rgba(74, 222, 128, 0.74)',
    linkGlow: 'rgba(34, 197, 94, 0.30)',
    ring: 'rgba(74, 222, 128, 0.92)',
  },
  amber: {
    primary: '#fbbf24',
    bright: '#fef3c7',
    mid: '#f59e0b',
    dark: '#b45309',
    visor: '#fde68a',
    pedTop: '#92400e',
    pedInner: '#f59e0b',
    pedOuter: '#451a03',
    fillAlpha: 'rgba(245, 158, 11, 0.20)',
    hatch: 'rgba(251, 191, 36, 0.09)',
    borderAlpha: 'rgba(251, 191, 36, 0.76)',
    link: 'rgba(251, 191, 36, 0.76)',
    linkGlow: 'rgba(245, 158, 11, 0.30)',
    ring: 'rgba(251, 191, 36, 0.92)',
  },
  violet: {
    primary: '#c084fc',
    bright: '#f3e8ff',
    mid: '#a855f7',
    dark: '#6b21a8',
    visor: '#e9d5ff',
    pedTop: '#6b21a8',
    pedInner: '#a855f7',
    pedOuter: '#2e1065',
    fillAlpha: 'rgba(168, 85, 247, 0.20)',
    hatch: 'rgba(192, 132, 252, 0.09)',
    borderAlpha: 'rgba(192, 132, 252, 0.76)',
    link: 'rgba(192, 132, 252, 0.76)',
    linkGlow: 'rgba(168, 85, 247, 0.30)',
    ring: 'rgba(192, 132, 252, 0.92)',
  },
  cyan: {
    primary: '#2dd4bf',
    bright: '#ccfbf1',
    mid: '#14b8a6',
    dark: '#0f766e',
    visor: '#99f6e4',
    pedTop: '#115e59',
    pedInner: '#14b8a6',
    pedOuter: '#042f2e',
    fillAlpha: 'rgba(20, 184, 166, 0.20)',
    hatch: 'rgba(45, 212, 191, 0.09)',
    borderAlpha: 'rgba(45, 212, 191, 0.74)',
    link: 'rgba(45, 212, 191, 0.74)',
    linkGlow: 'rgba(20, 184, 166, 0.30)',
    ring: 'rgba(45, 212, 191, 0.92)',
  },
} as const;

const TILT_FIT_SCALE = 0.82;
const DEG_TO_RAD = Math.PI / 180;

export interface ProjectedPoint {
  x: number;
  y: number;
  scale: number;
}

export function projectPoint(
  fx: number,
  fy: number,
  width: number,
  height: number,
  view: BoardView,
  tilt: TiltConfig = DEFAULT_TILT
): ProjectedPoint {
  if (view === '2d') {
    return { x: fx, y: fy, scale: 1 };
  }
  const pitchRad = tilt.pitchDeg * DEG_TO_RAD;
  const yawRad = tilt.yawDeg * DEG_TO_RAD;
  const pitchSin = Math.sin(pitchRad);
  const pitchCos = Math.cos(pitchRad);
  const yawSin = Math.sin(yawRad);
  const yawCos = Math.cos(yawRad);

  const cx = width / 2;
  const cy = height / 2;
  const dist = Math.min(width, height) * 1.95;
  const dx = (fx - cx) * TILT_FIT_SCALE;
  const dy = (fy - cy) * TILT_FIT_SCALE;

  const x1 = dx * yawCos - dy * yawSin;
  const y1 = dx * yawSin + dy * yawCos;

  const denom = Math.max(dist * 0.42, dist - y1 * pitchSin);
  const scale = dist / denom;

  return {
    x: cx + x1 * scale,
    y: cy + y1 * pitchCos * scale,
    scale,
  };
}

export function unprojectPoint(
  sx: number,
  sy: number,
  width: number,
  height: number,
  view: BoardView,
  tilt: TiltConfig = DEFAULT_TILT
): { x: number; y: number } {
  if (view === '2d') {
    return { x: sx, y: sy };
  }
  const pitchRad = tilt.pitchDeg * DEG_TO_RAD;
  const yawRad = tilt.yawDeg * DEG_TO_RAD;
  const pitchSin = Math.sin(pitchRad);
  const pitchCos = Math.cos(pitchRad);
  const yawSin = Math.sin(yawRad);
  const yawCos = Math.cos(yawRad);

  const cx = width / 2;
  const cy = height / 2;
  const dist = Math.min(width, height) * 1.95;
  const u = sx - cx;
  const v = sy - cy;

  const y1 = (v * dist) / Math.max(dist * 0.25, dist * pitchCos + v * pitchSin);
  const denom = Math.max(dist * 0.42, dist - y1 * pitchSin);
  const scale = dist / denom;
  const x1 = u / scale;

  const dx = x1 * yawCos + y1 * yawSin;
  const dy = -x1 * yawSin + y1 * yawCos;

  return {
    x: cx + dx / TILT_FIT_SCALE,
    y: cy + dy / TILT_FIT_SCALE,
  };
}

export interface BoardLayout {
  padBase: number;
  originX: number;
  originY: number;
  step: number;
  boardSpan: number;
  unitRadius: number;
  maxZoom: number;
  zoom: number;
  panX: number;
  panY: number;
}

export function getMaxZoom(size: BoardSize): number {
  return Math.max(1, (size - 1) / 8);
}

export function getDefaultZoom(size: BoardSize): number {
  if (size <= 25) return 1;
  return Math.min(getMaxZoom(size), (size - 1) / 16);
}

export function clampCamera(
  width: number,
  height: number,
  size: BoardSize,
  camera: BoardCamera
): BoardCamera {
  const minDim = Math.min(width, height);
  const padBase = Math.max(32, Math.round(minDim * 0.058));
  const fitBoardSpan = Math.max(10, minDim - padBase * 2);
  const maxZoom = getMaxZoom(size);
  const zoom = Math.max(1, Math.min(maxZoom, camera.zoom));
  const boardSpan = fitBoardSpan * zoom;

  const maxPanX = Math.max(0, (boardSpan - (width - padBase * 2)) / 2);
  const maxPanY = Math.max(0, (boardSpan - (height - padBase * 2)) / 2);

  return {
    zoom,
    panX: Math.max(-maxPanX, Math.min(maxPanX, camera.panX)) || 0,
    panY: Math.max(-maxPanY, Math.min(maxPanY, camera.panY)) || 0,
  };
}

export function computeBoardLayout(
  width: number,
  height: number,
  size: BoardSize,
  camera: BoardCamera = { zoom: 1, panX: 0, panY: 0 }
): BoardLayout {
  const minDim = Math.min(width, height);
  const padBase = Math.max(32, Math.round(minDim * 0.058));
  const fitBoardSpan = Math.max(10, minDim - padBase * 2);
  const clamped = clampCamera(width, height, size, camera);
  const boardSpan = fitBoardSpan * clamped.zoom;
  const step = boardSpan / Math.max(1, size - 1);
  const unitRadius = Math.max(3.8, Math.min(15.5, step * 0.275));
  const originX = width / 2 - boardSpan / 2 + clamped.panX;
  const originY = height / 2 - boardSpan / 2 + clamped.panY;

  return {
    padBase,
    originX,
    originY,
    step,
    boardSpan,
    unitRadius,
    maxZoom: getMaxZoom(size),
    zoom: clamped.zoom,
    panX: clamped.panX,
    panY: clamped.panY,
  };
}

export function gridToPixel(coord: Coord, layout: BoardLayout): { x: number; y: number } {
  return {
    x: layout.originX + coord.c * layout.step,
    y: layout.originY + coord.r * layout.step,
  };
}

export function pixelToGrid(
  px: number,
  py: number,
  size: BoardSize,
  layout: BoardLayout
): Coord | null {
  const c = Math.round((px - layout.originX) / layout.step);
  const r = Math.round((py - layout.originY) / layout.step);
  if (r < 0 || r >= size || c < 0 || c >= size) return null;

  const center = gridToPixel({ r, c }, layout);
  const dist = Math.hypot(px - center.x, py - center.y);
  if (dist > layout.step * 0.48) return null;
  return { r, c };
}

function getStarPoints(size: BoardSize): Coord[] {
  let indices: number[];
  if (size === 9) indices = [2, 4, 6];
  else if (size === 13) indices = [3, 6, 9];
  else if (size === 19) indices = [3, 9, 15];
  else if (size === 25) indices = [4, 12, 20];
  else if (size === 31) indices = [5, 15, 25];
  else indices = [6, 19, 32];

  const pts: Coord[] = [];
  for (const r of indices) {
    for (const c of indices) {
      pts.push({ r, c });
    }
  }
  return pts;
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function drawDisarmedRifleProp(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  tFall: number,
  facing: number,
  era: BoardEra = 'modern'
): void {
  if (tFall <= 0 || tFall >= 0.92) return;
  const arcX = x + facing * (8 + tFall * 18) * scale;
  const arcY = y - Math.sin((tFall / 0.92) * Math.PI) * 16 * scale + tFall * 8 * scale;
  const alpha = Math.max(0, 1 - Math.pow(tFall / 0.92, 1.8));
  const rot = tFall * facing * 2.5;

  ctx.save();
  ctx.translate(arcX, arcY);
  ctx.rotate(rot);
  ctx.globalAlpha = alpha * 0.92;
  ctx.lineWidth = Math.max(1, 1.3 * scale);
  if (era === 'classic') {
    // 18th-century wooden & brass flintlock musket with bayonet
    ctx.fillStyle = '#78350f';
    ctx.strokeStyle = '#d97706';
    ctx.beginPath();
    ctx.roundRect(-10 * scale, -1.5 * scale, 14 * scale, 2.8 * scale, 1);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(4 * scale, -0.4 * scale);
    ctx.lineTo(15 * scale, -0.4 * scale);
    ctx.stroke();
  } else {
    ctx.strokeStyle = '#94a3b8';
    ctx.fillStyle = '#1e293b';
    // Stylized compact rifle receiver + barrel
    ctx.beginPath();
    ctx.roundRect(-8 * scale, -1.8 * scale, 12 * scale, 3.2 * scale, 1);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(4 * scale, -0.5 * scale);
    ctx.lineTo(11 * scale, -0.5 * scale);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Renders a realistic digitally painted miniature tactical trooper standing on its base ring
 * (with fallback to crisp vector icon when zoomed out tiny).
 */
export function drawRealisticSoldierUnit(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  player: Player,
  view: BoardView,
  options: {
    era?: BoardEra;
    surrendered?: boolean;
    surrenderProgress?: number; // 0 = upright just captured, 1 = fallen & disarmed
    ghost?: boolean;
    scale?: number;
    spinFactor?: number; // cos(angle) in [-1, 1] for 3D-like spin-up
    bobOffset?: number;
    dropHeight?: number;
  } = {}
): boolean {
  if (radius < 5.0) return false;
  const era = options.era ?? 'modern';
  const sprite = getSoldierSprite(era, player);
  if (!sprite) return false;

  const {
    surrendered = false,
    surrenderProgress = surrendered ? 1 : 0,
    ghost = false,
    scale = 1,
    spinFactor = 1,
    bobOffset = 0,
    dropHeight = 0,
  } = options;

  const palette = TEAM_COLORS[player];
  const facing = player === 'blue' ? 1 : -1;
  const fallEase = surrendered ? 1 - Math.pow(1 - Math.min(1, Math.max(0, surrenderProgress)), 2.2) : 0;

  const rx = radius * 0.98 * scale;
  const ry = rx * (view === '3d' ? 0.58 : 0.72);
  const pedDepth = view === '3d' ? Math.max(2.2, radius * 0.24) : Math.max(1.5, radius * 0.16);

  ctx.save();
  if (ghost) ctx.globalAlpha = 0.45;
  else if (surrendered) ctx.globalAlpha = 1 - fallEase * 0.54;

  // 1. Ground Cast Shadow & Base Pedestal Ring (skip when airborne during flight)
  if (dropHeight <= 1) {
    if (!ghost) {
      ctx.beginPath();
      ctx.ellipse(x + rx * 0.18, y + pedDepth + ry * 0.25, rx * 1.05, ry * 0.9, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(2, 6, 23, 0.56)';
      ctx.fill();
    }

    if (surrendered) {
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
      ctx.fill();
      ctx.setLineDash([Math.max(2, radius * 0.24), Math.max(2, radius * 0.22)]);
      ctx.lineWidth = Math.max(1.1, radius * 0.12);
      ctx.strokeStyle = palette.primary;
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      const wallGrad = ctx.createLinearGradient(x - rx, y, x + rx, y);
      wallGrad.addColorStop(0, palette.mid);
      wallGrad.addColorStop(0.45, palette.dark);
      wallGrad.addColorStop(1, player === 'blue' ? '#075985' : '#050103');

      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI, false);
      ctx.lineTo(x - rx, y + pedDepth);
      ctx.ellipse(x, y + pedDepth, rx, ry, 0, Math.PI, 0, true);
      ctx.closePath();
      ctx.fillStyle = wallGrad;
      ctx.fill();

      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      const discGrad = ctx.createRadialGradient(x, y - ry * 0.15, rx * 0.12, x, y, rx);
      discGrad.addColorStop(0, palette.pedTop);
      discGrad.addColorStop(0.55, palette.pedInner);
      discGrad.addColorStop(1, palette.pedOuter);
      ctx.fillStyle = discGrad;
      ctx.fill();

      if (!ghost && radius >= 8) {
        ctx.shadowColor = palette.primary;
        ctx.shadowBlur = radius * (player === 'blue' ? 0.72 : 0.45);
      }
      ctx.lineWidth = Math.max(1.3, radius * 0.15);
      ctx.strokeStyle = player === 'blue' ? palette.bright : palette.primary;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }

  // 2. Realistic Miniature Trooper Sprite (with breathing, spin-up, or disarm fall)
  const heightMult = view === '3d' ? 2.8 : 2.15;
  const targetH = radius * heightMult * scale;
  const aspect = sprite.cropW / sprite.cropH;
  const targetW = targetH * aspect;

  // Spin width scaling (keeps thin minimum sliver + energy flash during 360 spin)
  const absSpin = Math.max(0.16, Math.abs(spinFactor));
  const spinSign = spinFactor < 0 ? -1 : 1;

  // Fall topple rotation when surrounded/surrendered
  const fallAngle = surrendered ? fallEase * (player === 'blue' ? -1.24 : 1.24) : 0;
  const fallDropY = surrendered ? fallEase * radius * 0.35 : 0;

  const anchorX = x;
  const anchorY = y - dropHeight + bobOffset + fallDropY + radius * 0.12;

  ctx.save();
  ctx.translate(anchorX, anchorY);
  ctx.rotate(fallAngle);
  ctx.scale(absSpin * spinSign, 1);

  const imgToUse = surrendered && fallEase > 0.45 ? sprite.dimCanvas : sprite.canvas;

  if (!ghost && !surrendered && absSpin < 0.7) {
    // Spin-up flare while spinning mid-air
    ctx.shadowColor = palette.bright;
    ctx.shadowBlur = radius * 0.9;
  }

  ctx.drawImage(
    imgToUse,
    sprite.cropX,
    sprite.cropY,
    sprite.cropW,
    sprite.cropH,
    -targetW / 2,
    -targetH,
    targetW,
    targetH
  );
  ctx.restore();

  // 3. Disarm Weapon Toss & Containment Flash on Surrender
  if (surrendered && surrenderProgress > 0 && surrenderProgress < 1) {
    drawDisarmedRifleProp(ctx, x, y - radius * 0.65, radius / 12, surrenderProgress, -facing, era);

    if (surrenderProgress < 0.45) {
      const flashT = surrenderProgress / 0.45;
      ctx.beginPath();
      ctx.ellipse(x, y, rx * (1 + flashT * 0.7), ry * (1 + flashT * 0.7), 0, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
      ctx.globalAlpha = (1 - flashT) * 0.85;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  ctx.restore();
  return true;
}

/**
 * Animates a newly deployed soldier springing cleanly up from an opening underground
 * tactical shaft beneath the intersection while spinning 360 degrees into guard stance.
 */
export function drawEmergingSoldierUnit(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  player: Player,
  view: BoardView,
  era: BoardEra,
  progress: number,
  pitchCos = 0.64
): void {
  const t = Math.max(0, Math.min(1, progress));
  const palette = TEAM_COLORS[player];
  const rx = radius * 1.12;
  const ry = rx * (view === '3d' ? Math.max(0.45, pitchCos) : 0.72);

  // Hatch aperture opens smoothly during 0..0.2 and closes smoothly around base during 0.78..1.0
  const openFactor = t < 0.2 ? t / 0.2 : t > 0.78 ? Math.max(0.15, (1 - t) / 0.22) : 1;
  const hatchRx = rx * (0.45 + 0.65 * openFactor);
  const hatchRy = ry * (0.45 + 0.65 * openFactor);

  // 1. Dark underground emergence pit & glowing rim
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x, y, hatchRx, hatchRy, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(2, 5, 12, 0.92)';
  ctx.fill();
  ctx.lineWidth = Math.max(1.2, radius * 0.14);
  ctx.strokeStyle = palette.primary;
  ctx.globalAlpha = 0.35 + 0.65 * openFactor;
  ctx.stroke();

  // Upward light shaft from underground
  const shaftH = radius * 2.8 * openFactor;
  const shaftGrad = ctx.createLinearGradient(x, y, x, y - shaftH);
  shaftGrad.addColorStop(0, palette.linkGlow);
  shaftGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = shaftGrad;
  ctx.beginPath();
  ctx.ellipse(x, y, hatchRx * 0.86, hatchRy * 0.86, 0, 0, Math.PI);
  ctx.lineTo(x - hatchRx * 0.95, y - shaftH);
  ctx.lineTo(x + hatchRx * 0.95, y - shaftH);
  ctx.closePath();
  ctx.globalAlpha = 0.65 * openFactor;
  ctx.fill();
  ctx.restore();

  // 2. Clipped soldier springing straight upward from underground with spin-up
  const riseEase = easeOutBack(Math.min(1, t / 0.85));
  const heightMult = view === '3d' ? 2.8 : 2.15;
  const targetH = radius * heightMult;
  const sinkOffset = (1 - riseEase) * (targetH * 1.05);
  const spinFactor = Math.cos(t * Math.PI * 4); // 2 full crisp spins while emerging

  ctx.save();
  ctx.beginPath();
  // Clip above the underground hatch floor so legs cleanly emerge out of the earth
  const clipW = Math.max(radius * 4.2, 48);
  const clipTop = y - targetH * 2.2 - 32;
  ctx.rect(x - clipW / 2, clipTop, clipW, y + hatchRy * 0.75 - clipTop);
  ctx.clip();

  const drewRealistic = drawRealisticSoldierUnit(ctx, x, y, radius, player, view, {
    era,
    scale: 0.9 + 0.1 * Math.min(1, t * 2),
    spinFactor,
    dropHeight: -sinkOffset,
  });

  if (!drewRealistic) {
    const rVis = Math.max(4, radius * (0.45 + 0.55 * Math.min(1, riseEase)));
    if (view === '3d') {
      draw3DSoldier(ctx, x, y, rVis, player, {
        dropHeight: -sinkOffset * 0.5,
      });
    } else {
      draw2DSoldier(ctx, x, y + sinkOffset * 0.45, rVis, player, {});
    }
  }
  ctx.restore();

  // 3. Soil & energy sparks popping upward around hatch rim
  if (t > 0.05 && t < 0.88) {
    ctx.save();
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + 0.4;
      const pT = (t - 0.05) / 0.83;
      const px = x + Math.cos(ang) * hatchRx * (0.75 + pT * 0.85);
      const py = y + Math.sin(ang) * hatchRy * 0.65 - Math.sin(pT * Math.PI) * radius * 1.4;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(1, radius * 0.14 * (1 - pT * 0.6)), 0, Math.PI * 2);
      ctx.fillStyle = i % 2 === 0 ? palette.bright : '#a8a29e';
      ctx.globalAlpha = (1 - pT) * 0.85;
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * Main 2D flat-top tactical soldier icon.
 */
function draw2DSoldier(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  player: Player,
  options: {
    surrendered?: boolean;
    ghost?: boolean;
    scale?: number;
    bobOffset?: number;
  } = {}
): void {
  const { surrendered = false, ghost = false, scale = 1, bobOffset = 0 } = options;
  const palette = TEAM_COLORS[player];

  ctx.save();
  ctx.translate(x, y + bobOffset);
  ctx.scale(scale, scale);

  if (ghost) ctx.globalAlpha = 0.45;
  else if (surrendered) ctx.globalAlpha = 0.42;

  // Base tactical ring
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  if (surrendered) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fill();
    ctx.setLineDash([Math.max(2, radius * 0.25), Math.max(2, radius * 0.22)]);
    ctx.lineWidth = Math.max(1.1, radius * 0.13);
    ctx.strokeStyle = palette.primary;
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    const grad = ctx.createRadialGradient(0, -radius * 0.2, radius * 0.1, 0, 0, radius);
    grad.addColorStop(0, palette.pedTop);
    grad.addColorStop(0.7, palette.pedInner);
    grad.addColorStop(1, palette.pedOuter);
    ctx.fillStyle = grad;
    ctx.fill();

    if (!ghost && radius >= 7) {
      ctx.shadowColor = palette.primary;
      ctx.shadowBlur = radius * 0.6;
    }
    ctx.lineWidth = Math.max(1.2, radius * 0.15);
    ctx.strokeStyle = player === 'blue' ? palette.bright : palette.primary;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // Stylized soldier torso / shoulder armor
  ctx.beginPath();
  const sw = radius * 0.58;
  const sh = radius * 0.48;
  ctx.moveTo(-sw, sh);
  ctx.quadraticCurveTo(-sw * 0.9, radius * 0.05, 0, radius * 0.02);
  ctx.quadraticCurveTo(sw * 0.9, radius * 0.05, sw, sh);
  ctx.closePath();
  ctx.fillStyle = surrendered ? '#334155' : palette.dark;
  ctx.fill();
  ctx.lineWidth = Math.max(0.8, radius * 0.09);
  ctx.strokeStyle = surrendered ? '#64748b' : palette.bright;
  ctx.stroke();

  // Stylized tactical helmet dome
  const headY = -radius * 0.18;
  const headR = radius * 0.36;
  ctx.beginPath();
  if (player === 'blue') {
    ctx.arc(0, headY, headR, Math.PI, 0, false);
    ctx.lineTo(headR * 1.05, headY + headR * 0.45);
    ctx.lineTo(-headR * 1.05, headY + headR * 0.45);
    ctx.closePath();
  } else {
    ctx.moveTo(-headR * 1.05, headY + headR * 0.45);
    ctx.lineTo(-headR * 0.85, headY - headR * 0.55);
    ctx.lineTo(0, headY - headR * 1.05);
    ctx.lineTo(headR * 0.85, headY - headR * 0.55);
    ctx.lineTo(headR * 1.05, headY + headR * 0.45);
    ctx.closePath();
  }
  ctx.fillStyle = surrendered ? '#475569' : palette.primary;
  ctx.fill();

  // Tactical visor slit
  ctx.beginPath();
  if (player === 'blue') {
    ctx.roundRect(-headR * 0.65, headY - headR * 0.08, headR * 1.3, headR * 0.34, headR * 0.14);
  } else {
    ctx.moveTo(-headR * 0.72, headY - headR * 0.12);
    ctx.lineTo(0, headY + headR * 0.06);
    ctx.lineTo(headR * 0.72, headY - headR * 0.12);
    ctx.lineTo(headR * 0.56, headY + headR * 0.25);
    ctx.lineTo(0, headY + headR * 0.32);
    ctx.lineTo(-headR * 0.56, headY + headR * 0.25);
    ctx.closePath();
  }
  ctx.fillStyle = surrendered ? '#1e293b' : palette.visor;
  ctx.fill();

  if (surrendered) {
    ctx.beginPath();
    const m = radius * 0.28;
    ctx.moveTo(-m, -m);
    ctx.lineTo(m, m);
    ctx.moveTo(m, -m);
    ctx.lineTo(-m, m);
    ctx.lineWidth = Math.max(1, radius * 0.12);
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * 3D standing figurine soldier for the tilted tactical command table view.
 */
function draw3DSoldier(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  player: Player,
  options: {
    surrendered?: boolean;
    ghost?: boolean;
    dropScale?: number;
    dropHeight?: number;
    bobOffset?: number;
  } = {}
): void {
  const {
    surrendered = false,
    ghost = false,
    dropScale = 1,
    dropHeight = 0,
    bobOffset = 0,
  } = options;
  const palette = TEAM_COLORS[player];

  const rx = radius * 0.98 * dropScale;
  const ry = rx * 0.58;
  const pedDepth = Math.max(2.5, radius * 0.28);

  ctx.save();
  if (ghost) ctx.globalAlpha = 0.48;
  else if (surrendered) ctx.globalAlpha = 0.45;

  // 1. Soft 3D cast drop shadow on the tilted board surface
  if (!ghost) {
    ctx.beginPath();
    ctx.ellipse(x + rx * 0.22, y + pedDepth + ry * 0.28, rx * 1.05, ry * 0.92, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
    ctx.fill();
  }

  // 2. 3D Extruded Pedestal Cylinder
  if (surrendered) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fill();
    ctx.setLineDash([Math.max(2, radius * 0.24), Math.max(2, radius * 0.22)]);
    ctx.lineWidth = Math.max(1.2, radius * 0.12);
    ctx.strokeStyle = palette.primary;
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    // Cylindrical side wall
    const wallGrad = ctx.createLinearGradient(x - rx, y, x + rx, y);
    wallGrad.addColorStop(0, palette.mid);
    wallGrad.addColorStop(0.35, palette.dark);
    wallGrad.addColorStop(1, '#040914');

    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI, false);
    ctx.lineTo(x - rx, y + pedDepth);
    ctx.ellipse(x, y + pedDepth, rx, ry, 0, Math.PI, 0, true);
    ctx.closePath();
    ctx.fillStyle = wallGrad;
    ctx.fill();

    // Top pedestal disc
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    const topGrad = ctx.createRadialGradient(x - rx * 0.2, y - ry * 0.2, rx * 0.1, x, y, rx);
    topGrad.addColorStop(0, palette.pedTop);
    topGrad.addColorStop(0.65, palette.pedInner);
    topGrad.addColorStop(1, palette.pedOuter);
    ctx.fillStyle = topGrad;
    ctx.fill();

    if (!ghost && radius >= 6.5) {
      ctx.shadowColor = palette.primary;
      ctx.shadowBlur = radius * 0.55;
    }
    ctx.lineWidth = Math.max(1.3, radius * 0.14);
    ctx.strokeStyle = player === 'blue' ? palette.bright : palette.primary;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // 3. Standing Armored Body & Sculpted 3D Helmet
  const figureBaseY = y - dropHeight + bobOffset - (surrendered ? 0 : radius * 0.06);
  const bodyScale = surrendered ? 0.82 : 1;
  const rB = radius * bodyScale * dropScale;

  // Armored chest & pauldrons
  const torsoGrad = ctx.createLinearGradient(x - rB * 0.65, figureBaseY - rB * 0.8, x + rB * 0.65, figureBaseY);
  if (surrendered) {
    torsoGrad.addColorStop(0, '#475569');
    torsoGrad.addColorStop(1, '#1e293b');
  } else {
    torsoGrad.addColorStop(0, palette.bright);
    torsoGrad.addColorStop(0.35, palette.mid);
    torsoGrad.addColorStop(1, palette.dark);
  }

  ctx.beginPath();
  ctx.moveTo(x - rB * 0.64, figureBaseY + rB * 0.06);
  ctx.quadraticCurveTo(x - rB * 0.72, figureBaseY - rB * 0.52, x - rB * 0.25, figureBaseY - rB * 0.68);
  ctx.lineTo(x + rB * 0.25, figureBaseY - rB * 0.68);
  ctx.quadraticCurveTo(x + rB * 0.72, figureBaseY - rB * 0.52, x + rB * 0.64, figureBaseY + rB * 0.06);
  ctx.quadraticCurveTo(x, figureBaseY + rB * 0.2, x - rB * 0.64, figureBaseY + rB * 0.06);
  ctx.closePath();
  ctx.fillStyle = torsoGrad;
  ctx.fill();
  ctx.lineWidth = Math.max(0.8, rB * 0.08);
  ctx.strokeStyle = surrendered ? '#64748b' : palette.primary;
  ctx.stroke();

  // Glowing tactical chest core
  if (!surrendered) {
    ctx.beginPath();
    ctx.arc(x, figureBaseY - rB * 0.28, Math.max(1.2, rB * 0.13), 0, Math.PI * 2);
    ctx.fillStyle = palette.visor;
    ctx.fill();
  }

  // 3D Helmet Sphere / Angular Helm
  const headCenterY = figureBaseY - rB * 0.92;
  const headR = rB * 0.44;
  const helmGrad = ctx.createRadialGradient(
    x - headR * 0.35,
    headCenterY - headR * 0.35,
    headR * 0.1,
    x,
    headCenterY,
    headR * 1.15
  );
  if (surrendered) {
    helmGrad.addColorStop(0, '#64748b');
    helmGrad.addColorStop(0.6, '#475569');
    helmGrad.addColorStop(1, '#1e293b');
  } else {
    helmGrad.addColorStop(0, palette.bright);
    helmGrad.addColorStop(0.45, palette.primary);
    helmGrad.addColorStop(1, palette.dark);
  }

  ctx.beginPath();
  if (player === 'blue') {
    ctx.arc(x, headCenterY, headR, Math.PI * 0.92, Math.PI * 0.08, false);
    ctx.quadraticCurveTo(x, headCenterY + headR * 0.65, x - headR * 0.96, headCenterY + headR * 0.25);
    ctx.closePath();
  } else {
    ctx.moveTo(x - headR * 1.02, headCenterY + headR * 0.28);
    ctx.lineTo(x - headR * 0.82, headCenterY - headR * 0.58);
    ctx.lineTo(x, headCenterY - headR * 1.12);
    ctx.lineTo(x + headR * 0.82, headCenterY - headR * 0.58);
    ctx.lineTo(x + headR * 1.02, headCenterY + headR * 0.28);
    ctx.quadraticCurveTo(x, headCenterY + headR * 0.65, x - headR * 1.02, headCenterY + headR * 0.28);
    ctx.closePath();
  }
  ctx.fillStyle = helmGrad;
  ctx.fill();

  // Top helmet comm crest
  if (!surrendered && rB >= 7) {
    ctx.beginPath();
    ctx.moveTo(x - headR * 0.14, headCenterY - headR * 0.85);
    ctx.lineTo(x, headCenterY - headR * 1.32);
    ctx.lineTo(x + headR * 0.14, headCenterY - headR * 0.85);
    ctx.closePath();
    ctx.fillStyle = palette.bright;
    ctx.fill();
  }

  // Curved 3D Visor
  ctx.beginPath();
  if (player === 'blue') {
    ctx.moveTo(x - headR * 0.68, headCenterY - headR * 0.05);
    ctx.quadraticCurveTo(x, headCenterY + headR * 0.12, x + headR * 0.68, headCenterY - headR * 0.05);
    ctx.lineTo(x + headR * 0.58, headCenterY + headR * 0.26);
    ctx.quadraticCurveTo(x, headCenterY + headR * 0.42, x - headR * 0.58, headCenterY + headR * 0.26);
    ctx.closePath();
  } else {
    ctx.moveTo(x - headR * 0.72, headCenterY - headR * 0.12);
    ctx.lineTo(x, headCenterY + headR * 0.12);
    ctx.lineTo(x + headR * 0.72, headCenterY - headR * 0.12);
    ctx.lineTo(x + headR * 0.55, headCenterY + headR * 0.26);
    ctx.lineTo(x, headCenterY + headR * 0.36);
    ctx.lineTo(x - headR * 0.55, headCenterY + headR * 0.26);
    ctx.closePath();
  }
  ctx.fillStyle = surrendered ? '#0f172a' : palette.visor;
  ctx.fill();

  if (surrendered) {
    ctx.beginPath();
    const m = radius * 0.28;
    ctx.moveTo(x - m, y - m * 0.55);
    ctx.lineTo(x + m, y + m * 0.55);
    ctx.moveTo(x + m, y - m * 0.55);
    ctx.lineTo(x - m, y + m * 0.55);
    ctx.lineWidth = Math.max(1.1, radius * 0.11);
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.6)';
    ctx.stroke();
  }

  ctx.restore();
}

export function draw3DCommandTableSlab(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  layout: BoardLayout,
  tilt: TiltConfig
): void {
  const padSlab = Math.max(12, Math.min(26, layout.step * 0.6));
  const x0 = layout.originX - padSlab;
  const y0 = layout.originY - padSlab;
  const x1 = layout.originX + layout.boardSpan + padSlab;
  const y1 = layout.originY + layout.boardSpan + padSlab;

  const tl = projectPoint(x0, y0, width, height, '3d', tilt);
  const tr = projectPoint(x1, y0, width, height, '3d', tilt);
  const br = projectPoint(x1, y1, width, height, '3d', tilt);
  const bl = projectPoint(x0, y1, width, height, '3d', tilt);

  const slabDepth = Math.max(16, Math.min(28, Math.min(width, height) * 0.04));
  const corners = [tl, tr, br, bl];

  ctx.save();

  // Soft floor drop shadow under the tilted command table
  ctx.beginPath();
  ctx.moveTo(tl.x + 6, tl.y + slabDepth + 10);
  ctx.lineTo(tr.x + 10, tr.y + slabDepth + 14);
  ctx.lineTo(br.x + 12, br.y + slabDepth + 20);
  ctx.lineTo(bl.x - 4, bl.y + slabDepth + 16);
  ctx.closePath();
  ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
  ctx.fill();

  // Continuous, evenly dispersed volumetric cyan glow radiating upward & outward from all 4 glass sides
  // Uses rounded closed perimeter strokes so all 4 corners disperse seamlessly with zero hard cutoffs.
  const perimeterDispersion = [
    { dy: -26, width: 112, alpha: 0.032 },
    { dy: -18, width: 78, alpha: 0.056 },
    { dy: -11, width: 48, alpha: 0.088 },
    { dy: -5, width: 24, alpha: 0.135 },
    { dy: 1, width: 10, alpha: 0.18 },
  ];
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const layer of perimeterDispersion) {
    ctx.beginPath();
    ctx.moveTo(tl.x, tl.y + layer.dy);
    ctx.lineTo(tr.x, tr.y + layer.dy);
    ctx.lineTo(br.x, br.y + layer.dy);
    ctx.lineTo(bl.x, bl.y + layer.dy);
    ctx.closePath();
    ctx.strokeStyle = `rgba(56, 189, 248, ${layer.alpha})`;
    ctx.lineWidth = layer.width;
    ctx.stroke();
  }
  ctx.restore();

  // Tabletop surface
  const deckGrad = ctx.createLinearGradient(tl.x, tl.y, br.x, br.y);
  deckGrad.addColorStop(0, '#08101d');
  deckGrad.addColorStop(0.55, '#0f1b2e');
  deckGrad.addColorStop(1, '#14243d');

  ctx.beginPath();
  ctx.moveTo(tl.x, tl.y);
  ctx.lineTo(tr.x, tr.y);
  ctx.lineTo(br.x, br.y);
  ctx.lineTo(bl.x, bl.y);
  ctx.closePath();
  ctx.fillStyle = deckGrad;
  ctx.fill();

  // Translucent luminous frosted glass side panels (front & side walls) + bottom base dispersion
  for (let i = 0; i < 4; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % 4];
    if (b.x >= a.x) continue;

    const isSideBevel = i === 1 || i === 3;
    const minY = Math.min(a.y, b.y);
    const maxY = Math.max(a.y, b.y);

    // 1. Intense frosted glowing glass panel body
    const glassGrad = ctx.createLinearGradient(0, minY, 0, maxY + slabDepth);
    glassGrad.addColorStop(0, isSideBevel ? 'rgba(125, 211, 252, 0.42)' : 'rgba(186, 230, 253, 0.48)');
    glassGrad.addColorStop(0.45, isSideBevel ? 'rgba(56, 189, 248, 0.24)' : 'rgba(56, 189, 248, 0.30)');
    glassGrad.addColorStop(0.85, 'rgba(14, 165, 233, 0.38)');
    glassGrad.addColorStop(1, 'rgba(186, 230, 253, 0.62)');

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(b.x, b.y + slabDepth);
    ctx.lineTo(a.x, a.y + slabDepth);
    ctx.closePath();
    ctx.fillStyle = 'rgba(7, 22, 42, 0.72)';
    ctx.fill();
    ctx.fillStyle = glassGrad;
    ctx.fill();

    // Vertical glass panel light mullions
    ctx.clip();
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.24)';
    ctx.lineWidth = 1;
    for (let k = 1; k < 8; k++) {
      const t = k / 8;
      const mx = a.x + (b.x - a.x) * t;
      const my = a.y + (b.y - a.y) * t;
      ctx.beginPath();
      ctx.moveTo(mx, my);
      ctx.lineTo(mx, my + slabDepth);
      ctx.stroke();
    }
    ctx.restore();

    // Bright glass top & bottom light rails + rounded downward/outward glow (no corner cutoff!)
    ctx.save();
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y + slabDepth * 0.6);
    ctx.lineTo(b.x, b.y + slabDepth * 0.6);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.lineWidth = slabDepth * 1.4;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.78)';
    ctx.lineWidth = 1.75;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(a.x, a.y + slabDepth);
    ctx.lineTo(b.x, b.y + slabDepth);
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.64)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }

  // Intense smooth inner-rim glass light bleed onto board edges (zero hard cutoffs)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(tl.x, tl.y);
  ctx.lineTo(tr.x, tr.y);
  ctx.lineTo(br.x, br.y);
  ctx.lineTo(bl.x, bl.y);
  ctx.closePath();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.18)';
  ctx.lineWidth = 12;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.62)';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawMinimap(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  size: BoardSize,
  grid: CellState[][],
  layout: BoardLayout
): void {
  if (layout.zoom <= 1.04) return;

  const mapSize = width < 440 ? 52 : 76;
  const margin = width < 440 ? 8 : 12;
  const mx = margin;
  const my = height - mapSize - margin;

  ctx.save();
  ctx.fillStyle = 'rgba(7, 13, 24, 0.82)';
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(mx, my, mapSize, mapSize, 8);
  ctx.fill();
  ctx.stroke();

  const innerPad = 6;
  const innerSpan = mapSize - innerPad * 2;
  const dotStep = innerSpan / Math.max(1, size - 1);

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const cell = grid[r][c];
      if (cell.lockedBy === 'storm') {
        ctx.fillStyle = 'rgba(249, 115, 22, 0.36)';
      } else {
        if (!cell.soldier) continue;
        ctx.fillStyle =
          cell.capturedBy !== null
            ? 'rgba(148, 163, 184, 0.45)'
            : TEAM_COLORS[cell.soldier].mid;
      }
      ctx.beginPath();
      ctx.arc(mx + innerPad + c * dotStep, my + innerPad + r * dotStep, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const vx0 = Math.max(0, Math.min(1, (0 - layout.originX) / layout.boardSpan));
  const vy0 = Math.max(0, Math.min(1, (0 - layout.originY) / layout.boardSpan));
  const vx1 = Math.max(0, Math.min(1, (width - layout.originX) / layout.boardSpan));
  const vy1 = Math.max(0, Math.min(1, (height - layout.originY) / layout.boardSpan));

  ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
  ctx.fillStyle = 'rgba(250, 204, 21, 0.08)';
  ctx.lineWidth = 1.2;
  ctx.fillRect(
    mx + innerPad + vx0 * innerSpan,
    my + innerPad + vy0 * innerSpan,
    Math.max(4, (vx1 - vx0) * innerSpan),
    Math.max(4, (vy1 - vy0) * innerSpan)
  );
  ctx.strokeRect(
    mx + innerPad + vx0 * innerSpan,
    my + innerPad + vy0 * innerSpan,
    Math.max(4, (vx1 - vx0) * innerSpan),
    Math.max(4, (vy1 - vy0) * innerSpan)
  );

  ctx.restore();
}

/**
 * Maps one triangle from the source ground canvas onto destination 2D/3D screen points.
 */
function drawTexturedTriangle(
  ctx: CanvasRenderingContext2D,
  img: HTMLCanvasElement,
  sx0: number,
  sy0: number,
  sx1: number,
  sy1: number,
  sx2: number,
  sy2: number,
  dx0: number,
  dy0: number,
  dx1: number,
  dy1: number,
  dx2: number,
  dy2: number
): void {
  const denom = sx0 * (sy2 - sy1) - sx1 * sy2 + sx2 * sy1 + (sx1 - sx2) * sy0;
  if (Math.abs(denom) < 1e-6) return;

  // Slightly expand vertices away from centroid by 0.45px to eliminate seam anti-aliasing gaps
  const cx = (dx0 + dx1 + dx2) / 3;
  const cy = (dy0 + dy1 + dy2) / 3;
  const pad = (x: number, y: number) => {
    const lx = x - cx;
    const ly = y - cy;
    const len = Math.hypot(lx, ly) || 1;
    return [x + (lx / len) * 0.45, y + (ly / len) * 0.45] as const;
  };
  const [p0x, p0y] = pad(dx0, dy0);
  const [p1x, p1y] = pad(dx1, dy1);
  const [p2x, p2y] = pad(dx2, dy2);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(p0x, p0y);
  ctx.lineTo(p1x, p1y);
  ctx.lineTo(p2x, p2y);
  ctx.closePath();
  ctx.clip();

  const m11 = -(sy0 * (dx2 - dx1) - sy1 * dx2 + sy2 * dx1 + (sy1 - sy2) * dx0) / denom;
  const m12 = (sy1 * dy2 + sy0 * (dy1 - dy2) - sy2 * dy1 + (sy2 - sy1) * dy0) / denom;
  const m21 = (sx0 * (dx2 - dx1) - sx1 * dx2 + sx2 * dx1 + (sx1 - sx2) * dx0) / denom;
  const m22 = -(sx1 * dy2 + sx0 * (dy1 - dy2) - sx2 * dy1 + (sx2 - sx1) * dy0) / denom;
  const dx = (sx0 * (sy2 * dx1 - sy1 * dx2) + sy0 * (sx1 * dx2 - sx2 * dx1) + (sx2 * sy1 - sx1 * sy2) * dx0) / denom;
  const dy = (sx0 * (sy2 * dy1 - sy1 * dy2) + sy0 * (sx1 * dy2 - sx2 * dy1) + (sx2 * sy1 - sx1 * sy2) * dy0) / denom;

  ctx.transform(m11, m12, m21, m22, dx, dy);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}

/**
 * Renders an authentic realistic ground battlefield surface (earth, muddy tracks, meadow turf,
 * shallow craters & stones) directly beneath the grid in both 2D and 3D views without obscuring grid lines.
 */
export function drawBattlefieldGroundTerrain(
  ctx: CanvasRenderingContext2D,
  layout: BoardLayout,
  view: BoardView,
  era: BoardEra,
  proj: (fx: number, fy: number) => ProjectedPoint
): void {
  const groundTex = getBattlefieldGroundCanvas(era);
  if (!groundTex) return;

  const bPt = (u: number, v: number) =>
    proj(layout.originX + u * layout.boardSpan, layout.originY + v * layout.boardSpan);

  const fTL = bPt(0, 0);
  const fTR = bPt(1, 0);
  const fBR = bPt(1, 1);
  const fBL = bPt(0, 1);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(fTL.x, fTL.y);
  ctx.lineTo(fTR.x, fTR.y);
  ctx.lineTo(fBR.x, fBR.y);
  ctx.lineTo(fBL.x, fBL.y);
  ctx.closePath();
  ctx.clip();

  // Keep opacity controlled so realistic soil/turf grounds the battle without interfering with grid lines
  ctx.globalAlpha = view === '3d' ? 0.68 : 0.62;

  if (view === '2d') {
    ctx.drawImage(groundTex, layout.originX, layout.originY, layout.boardSpan, layout.boardSpan);
  } else {
    const segs = 8;
    const tw = groundTex.width;
    const th = groundTex.height;
    const pts: ProjectedPoint[][] = [];
    for (let r = 0; r <= segs; r++) {
      const rowPts: ProjectedPoint[] = [];
      const v = r / segs;
      for (let c = 0; c <= segs; c++) {
        const u = c / segs;
        rowPts.push(bPt(u, v));
      }
      pts.push(rowPts);
    }

    for (let r = 0; r < segs; r++) {
      const sy0 = (r / segs) * th;
      const sy1 = ((r + 1) / segs) * th;
      for (let c = 0; c < segs; c++) {
        const sx0 = (c / segs) * tw;
        const sx1 = ((c + 1) / segs) * tw;
        const p00 = pts[r][c];
        const p10 = pts[r][c + 1];
        const p11 = pts[r + 1][c + 1];
        const p01 = pts[r + 1][c];

        drawTexturedTriangle(
          ctx,
          groundTex,
          sx0,
          sy0,
          sx1,
          sy0,
          sx1,
          sy1,
          p00.x,
          p00.y,
          p10.x,
          p10.y,
          p11.x,
          p11.y
        );
        drawTexturedTriangle(
          ctx,
          groundTex,
          sx0,
          sy0,
          sx1,
          sy1,
          sx0,
          sy1,
          p00.x,
          p00.y,
          p11.x,
          p11.y,
          p01.x,
          p01.y
        );
      }
    }
  }

  // Soft dark tactical scrim so intersections & links read cleanly across every earth/grass patch
  ctx.globalAlpha = 1;
  ctx.fillStyle = era === 'classic' ? 'rgba(8, 12, 18, 0.24)' : 'rgba(6, 11, 22, 0.28)';
  ctx.fillRect(
    Math.min(fTL.x, fBL.x) - 10,
    Math.min(fTL.y, fTR.y) - 10,
    Math.max(fTR.x, fBR.x) - Math.min(fTL.x, fBL.x) + 20,
    Math.max(fBL.y, fBR.y) - Math.min(fTL.y, fTR.y) + 20
  );

  ctx.restore();
}

export function renderTacticalBoard(params: RenderBoardParams): void {
  const {
    ctx,
    width,
    height,
    size,
    grid,
    territories,
    activePlayer,
    hoverCoord,
    lastMove,
    effects,
    pendingDrops = [],
    stormRing = 0,
    stormWarning = false,
    canInteract,
    camera,
    view,
    era = 'modern',
    lang = 'en',
    tilt = DEFAULT_TILT,
    now,
  } = params;

  const pitchCos = Math.cos(tilt.pitchDeg * DEG_TO_RAD);
  const layout = computeBoardLayout(width, height, size, camera);
  const proj = (fx: number, fy: number) => projectPoint(fx, fy, width, height, view, tilt);
  const projCoord = (coord: Coord) => {
    const flat = gridToPixel(coord, layout);
    return proj(flat.x, flat.y);
  };

  // Expanded visible bounds for sideways 3D perspective edges
  const padCull = view === '3d' ? layout.boardSpan * 0.35 + layout.step * 4 : layout.step;
  const minVisibleC = Math.max(0, Math.floor((-padCull - layout.originX) / layout.step));
  const maxVisibleC = Math.min(
    size - 1,
    Math.ceil((width + padCull - layout.originX) / layout.step)
  );
  const minVisibleR = Math.max(0, Math.floor((-padCull - layout.originY) / layout.step));
  const maxVisibleR = Math.min(
    size - 1,
    Math.ceil((height + padCull * 2 - layout.originY) / layout.step)
  );

  // 1. Tactical Battlefield Backdrop
  ctx.clearRect(0, 0, width, height);
  const bgGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.45,
    Math.min(width, height) * 0.1,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.78
  );
  bgGrad.addColorStop(0, view === '3d' ? '#0c1526' : '#0f1b2e');
  bgGrad.addColorStop(0.65, '#09111f');
  bgGrad.addColorStop(1, '#04070e');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Two commanding Generals standing watch over the left & right flanks
  drawBattlefieldGenerals({
    ctx,
    width,
    height,
    layout,
    view,
    era,
    lang,
    activePlayer,
    territories,
    effects,
    now,
  });

  if (view === '3d') {
    draw3DCommandTableSlab(ctx, width, height, layout, tilt);
  } else {
    // Subtle radar range rings centered on the flat 2D board
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.045)';
    ctx.lineWidth = 1;
    const boardCenterX = layout.originX + layout.boardSpan / 2;
    const boardCenterY = layout.originY + layout.boardSpan / 2;
    for (const frac of [0.25, 0.5, 0.78]) {
      ctx.beginPath();
      ctx.arc(boardCenterX, boardCenterY, layout.boardSpan * frac * 0.68, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 1B. Realistic Ground Battlefield Surface Under Grid
  drawBattlefieldGroundTerrain(ctx, layout, view, era, proj);

  // 2. Territory Polygons (shaded enclosed zones, fading in as closing soldier arrives)
  for (const territory of territories) {
    if (territory.perimeter.length < 3) continue;
    const age = Math.max(0, now - territory.createdAtTime - 360);
    const animAlpha = Math.min(1, age / 420);
    const palette = TEAM_COLORS[territory.owner];

    ctx.save();
    ctx.globalAlpha = 0.25 + 0.75 * animAlpha;

    ctx.beginPath();
    territory.perimeter.forEach((p, idx) => {
      const pt = projCoord(p);
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.closePath();

    ctx.fillStyle = palette.fillAlpha;
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.strokeStyle = palette.hatch;
    ctx.lineWidth = 1;
    const span = width + height;
    for (let offset = -height; offset < span; offset += 10) {
      ctx.beginPath();
      ctx.moveTo(offset, 0);
      ctx.lineTo(offset + height, height);
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = palette.borderAlpha;
    ctx.lineWidth = Math.max(1.2, Math.min(3, layout.step * 0.06));
    ctx.stroke();

    ctx.restore();
  }

  // 3. Tactical Grid Lines
  ctx.save();
  ctx.strokeStyle = view === '3d' ? 'rgba(186, 204, 224, 0.26)' : 'rgba(186, 204, 224, 0.22)';
  ctx.lineWidth = 1;
  for (let r = minVisibleR; r <= maxVisibleR; r++) {
    const y = layout.originY + r * layout.step;
    const left = proj(layout.originX, y);
    const right = proj(layout.originX + layout.boardSpan, y);
    ctx.beginPath();
    ctx.moveTo(left.x, left.y);
    ctx.lineTo(right.x, right.y);
    ctx.stroke();
  }
  for (let c = minVisibleC; c <= maxVisibleC; c++) {
    const x = layout.originX + c * layout.step;
    const top = proj(x, layout.originY);
    const bottom = proj(x, layout.originY + layout.boardSpan);
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(bottom.x, bottom.y);
    ctx.stroke();
  }

  // Outer tactical frame with smooth even dispersing cyan glow
  const fTL = proj(layout.originX, layout.originY);
  const fTR = proj(layout.originX + layout.boardSpan, layout.originY);
  const fBR = proj(layout.originX + layout.boardSpan, layout.originY + layout.boardSpan);
  const fBL = proj(layout.originX, layout.originY + layout.boardSpan);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(fTL.x, fTL.y);
  ctx.lineTo(fTR.x, fTR.y);
  ctx.lineTo(fBR.x, fBR.y);
  ctx.lineTo(fBL.x, fBL.y);
  ctx.closePath();
  for (const [lw, al] of [
    [26, 0.045],
    [13, 0.085],
    [5, 0.16],
    [1.6, 0.52],
  ] as const) {
    ctx.strokeStyle = `rgba(125, 211, 252, ${al})`;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
  ctx.restore();

  // Waypoint star points
  for (const sp of getStarPoints(size)) {
    const pt = projCoord(sp);
    if (pt.x < -10 || pt.x > width + 10 || pt.y < -10 || pt.y > height + 10) continue;
    const rDot = Math.max(1.8, Math.min(4.5, layout.step * 0.08 * pt.scale));
    ctx.beginPath();
    if (view === '3d') {
      ctx.ellipse(pt.x, pt.y, rDot, rDot * pitchCos, 0, 0, Math.PI * 2);
    } else {
      ctx.arc(pt.x, pt.y, rDot, 0, Math.PI * 2);
    }
    ctx.fillStyle = 'rgba(148, 163, 184, 0.42)';
    ctx.fill();
  }
  ctx.restore();

  // 4. Sealed / Locked Empty Intersections & Battle Royale Storm Hazard Perimeter
  if (stormRing > 0 && stormRing < Math.floor(size / 2)) {
    const safeMin = stormRing;
    const safeMax = size - 1 - stormRing;
    const sTL = projCoord({ r: safeMin, c: safeMin });
    const sTR = projCoord({ r: safeMin, c: safeMax });
    const sBR = projCoord({ r: safeMax, c: safeMax });
    const sBL = projCoord({ r: safeMax, c: safeMin });

    ctx.save();
    ctx.strokeStyle = 'rgba(249, 115, 22, 0.85)';
    ctx.lineWidth = 2;
    ctx.shadowColor = 'rgba(239, 68, 68, 0.65)';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(sTL.x, sTL.y);
    ctx.lineTo(sTR.x, sTR.y);
    ctx.lineTo(sBR.x, sBR.y);
    ctx.lineTo(sBL.x, sBL.y);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  if (stormWarning && stormRing + 1 < Math.floor(size / 2)) {
    const wMin = stormRing + 1;
    const wMax = size - 1 - (stormRing + 1);
    const wTL = projCoord({ r: wMin, c: wMin });
    const wTR = projCoord({ r: wMin, c: wMax });
    const wBR = projCoord({ r: wMax, c: wMax });
    const wBL = projCoord({ r: wMax, c: wMin });
    const warnPulse = 0.45 + 0.45 * Math.sin(now * 0.008);

    ctx.save();
    ctx.strokeStyle = `rgba(251, 191, 36, ${warnPulse.toFixed(2)})`;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(wTL.x, wTL.y);
    ctx.lineTo(wTR.x, wTR.y);
    ctx.lineTo(wBR.x, wBR.y);
    ctx.lineTo(wBL.x, wBL.y);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  for (let r = minVisibleR; r <= maxVisibleR; r++) {
    for (let c = minVisibleC; c <= maxVisibleC; c++) {
      const cell = grid[r][c];
      if (cell.soldier === null && cell.lockedBy !== null) {
        const pt = projCoord({ r, c });
        const lockColor =
          cell.lockedBy === 'storm'
            ? 'rgba(249, 115, 22, 0.45)'
            : TEAM_COLORS[cell.lockedBy].borderAlpha;
        ctx.save();
        ctx.strokeStyle = lockColor;
        ctx.lineWidth = cell.lockedBy === 'storm' ? 1.5 : 1.2;
        const m = Math.max(2, Math.min(6, layout.step * 0.11 * pt.scale));
        const my = view === '3d' ? m * pitchCos : m;
        ctx.beginPath();
        ctx.moveTo(pt.x - m, pt.y - my);
        ctx.lineTo(pt.x + m, pt.y + my);
        ctx.moveTo(pt.x + m, pt.y - my);
        ctx.lineTo(pt.x - m, pt.y + my);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // 5. Glowing 8-Way Tactical Link Lines between Active Friendly Soldiers
  const linkDirs = [
    { dr: 0, dc: 1 },
    { dr: 1, dc: -1 },
    { dr: 1, dc: 0 },
    { dr: 1, dc: 1 },
  ];

  ctx.save();
  ctx.lineCap = 'round';
  const rStart = Math.max(0, minVisibleR - 1);
  const rEnd = Math.min(size - 1, maxVisibleR + 1);
  const cStart = Math.max(0, minVisibleC - 1);
  const cEnd = Math.min(size - 1, maxVisibleC + 1);

  for (let r = rStart; r <= rEnd; r++) {
    for (let c = cStart; c <= cEnd; c++) {
      const cell = grid[r][c];
      if (!isActiveSoldier(cell) || !cell.soldier) continue;
      const p1 = projCoord({ r, c });
      const palette = TEAM_COLORS[cell.soldier];

      for (const { dr, dc } of linkDirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
        if (!isActiveSoldier(grid[nr][nc], cell.soldier)) continue;

        const p2 = projCoord({ r: nr, c: nc });
        const avgScale = (p1.scale + p2.scale) * 0.5;

        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.strokeStyle = palette.linkGlow;
        ctx.lineWidth = Math.max(2.5, layout.unitRadius * 0.52 * avgScale);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.strokeStyle = palette.link;
        ctx.lineWidth = Math.max(1.2, layout.unitRadius * 0.19 * avgScale);
        ctx.stroke();
      }
    }
  }
  ctx.restore();

  // 6. Expanding Radar Pulse Rings (triggered on soldier touchdown at DISPATCH_FLIGHT_MS)
  for (const eff of effects) {
    const elapsed = now - eff.startedAt - (DISPATCH_FLIGHT_MS - 60);
    const duration = eff.isCapture ? 880 : 580;
    if (elapsed < 0 || elapsed > duration) continue;
    const t = elapsed / duration;
    const pt = projCoord(eff.coord);
    const palette = TEAM_COLORS[eff.player];

    ctx.save();
    const maxR = layout.step * (eff.isCapture ? 1.9 : 1.15) * pt.scale;
    const rx = layout.unitRadius * pt.scale + t * maxR;
    const ry = view === '3d' ? rx * pitchCos : rx;

    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.strokeStyle = palette.ring;
    ctx.globalAlpha = (1 - t) * 0.78;
    ctx.lineWidth = Math.max(1.5, (1 - t) * 3.5);
    ctx.stroke();

    if (eff.isCapture && t > 0.15) {
      const t2 = (t - 0.15) / 0.85;
      const rx2 = layout.unitRadius * pt.scale + t2 * layout.step * 2.5 * pt.scale;
      const ry2 = view === '3d' ? rx2 * pitchCos : rx2;
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, rx2, ry2, 0, 0, Math.PI * 2);
      ctx.strokeStyle = palette.bright;
      ctx.globalAlpha = (1 - t2) * 0.58;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 7. Soldiers (Sorted back-to-front by projected Y; newly deployed units spring up from underground)
  const effectByKey = new Map<string, DeploymentEffect>();
  for (const eff of effects) {
    effectByKey.set(`${eff.coord.r},${eff.coord.c}`, eff);
  }

  const captureTimeByKey = new Map<string, number>();
  for (const territory of territories) {
    for (const c of territory.cells) {
      captureTimeByKey.set(`${c.r},${c.c}`, territory.createdAtTime);
    }
  }

  const visibleSoldiers: { r: number; c: number; cell: CellState; pt: ProjectedPoint }[] = [];
  for (let r = minVisibleR; r <= maxVisibleR; r++) {
    for (let c = minVisibleC; c <= maxVisibleC; c++) {
      const cell = grid[r][c];
      if (!cell.soldier) continue;
      visibleSoldiers.push({ r, c, cell, pt: projCoord({ r, c }) });
    }
  }

  if (view === '3d') {
    visibleSoldiers.sort((a, b) => a.pt.y - b.pt.y);
  }

  for (const { r, c, cell, pt } of visibleSoldiers) {
    if (!cell.soldier) continue;
    const key = `${r},${c}`;
    const eff = effectByKey.get(key);
    const unitRadius = layout.unitRadius * pt.scale;

    // Newly deployed soldier springs upward out of underground hatch while spinning into guard pose
    if (eff) {
      const dt = now - eff.startedAt;
      if (dt >= 0 && dt < DISPATCH_FLIGHT_MS) {
        drawEmergingSoldierUnit(
          ctx,
          pt.x,
          pt.y,
          unitRadius,
          eff.player,
          view,
          era,
          dt / DISPATCH_FLIGHT_MS,
          pitchCos
        );
        continue;
      }
    }

    const surrendered = cell.capturedBy !== null;
    let surrenderProgress = surrendered ? 1 : 0;
    if (surrendered) {
      const capTime = captureTimeByKey.get(key);
      if (capTime !== undefined) {
        const sElapsed = now - capTime - (DISPATCH_FLIGHT_MS - 140);
        surrenderProgress = Math.max(0, Math.min(1, sElapsed / 620));
      }
    }

    let bobOffset = 0;
    if (!surrendered) {
      const phase = r * 0.9 + c * 1.3;
      bobOffset =
        Math.sin(now * 0.0032 + phase) * Math.max(0.4, layout.unitRadius * pt.scale * 0.045);
    }

    const drewRealistic = drawRealisticSoldierUnit(ctx, pt.x, pt.y, unitRadius, cell.soldier, view, {
      era,
      surrendered,
      surrenderProgress,
      bobOffset,
    });

    if (!drewRealistic) {
      if (view === '3d') {
        draw3DSoldier(ctx, pt.x, pt.y, unitRadius, cell.soldier, {
          surrendered,
          bobOffset,
        });
      } else {
        draw2DSoldier(ctx, pt.x, pt.y, layout.unitRadius, cell.soldier, {
          surrendered,
          bobOffset,
        });
      }
    }
  }

  // 8. Last Move Tactical Reticle
  if (lastMove) {
    const pt = projCoord(lastMove);
    const br = Math.max(6, layout.unitRadius * 1.28 * pt.scale);
    const by = view === '3d' ? br * 0.68 : br;
    const arm = br * 0.42;
    const army = by * 0.42;
    ctx.save();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
    ctx.lineWidth = 1.6;
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (const [sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(pt.x + sx * br, pt.y + sy * (by - army));
      ctx.lineTo(pt.x + sx * br, pt.y + sy * by);
      ctx.lineTo(pt.x + sx * (br - arm), pt.y + sy * by);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 9. Ghost Soldier Preview on Hover
  if (canInteract && hoverCoord) {
    const { r, c } = hoverCoord;
    if (r >= 0 && r < size && c >= 0 && c < size && isValidPlacement(grid[r][c])) {
      const pt = projCoord(hoverCoord);
      const palette = TEAM_COLORS[activePlayer];
      const rx = layout.unitRadius * 1.25 * pt.scale;
      const ry = view === '3d' ? rx * 0.62 : rx;

      ctx.save();
      ctx.strokeStyle = palette.borderAlpha;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      const unitRadius = layout.unitRadius * pt.scale;
      const drewRealistic = drawRealisticSoldierUnit(
        ctx,
        pt.x,
        pt.y,
        unitRadius,
        activePlayer,
        view,
        {
          era,
          ghost: true,
          scale: 0.95,
        }
      );

      if (!drewRealistic) {
        if (view === '3d') {
          draw3DSoldier(ctx, pt.x, pt.y, unitRadius, activePlayer, {
            ghost: true,
            dropScale: 0.96,
          });
        } else {
          draw2DSoldier(ctx, pt.x, pt.y, layout.unitRadius, activePlayer, {
            ghost: true,
            scale: 0.96,
          });
        }
      }
    }
  }

  // 9B. Real-Time Free-For-All Incoming Drop Beacons
  for (const drop of pendingDrops) {
    const pt = projCoord(drop.coord);
    const palette = TEAM_COLORS[drop.player];
    const dur = Math.max(1, drop.landsAtMs - drop.placedAtMs);
    const prog = Math.max(0, Math.min(1, (now - drop.placedAtMs) / dur));
    const rx = layout.unitRadius * 1.32 * pt.scale;
    const ry = view === '3d' ? rx * pitchCos : rx;

    ctx.save();
    // Dashed base lock target
    ctx.strokeStyle = palette.borderAlpha;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Sweeping cast-timer countdown arc
    ctx.setLineDash([]);
    ctx.strokeStyle = palette.primary;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(
      pt.x,
      pt.y,
      rx * 0.85,
      ry * 0.85,
      0,
      -Math.PI / 2,
      -Math.PI / 2 + prog * Math.PI * 2
    );
    ctx.stroke();

    // Descending ghost silhouette
    const dropLift = (1 - prog) * Math.max(12, layout.step * 0.85) * pt.scale;
    drawRealisticSoldierUnit(
      ctx,
      pt.x,
      pt.y - dropLift,
      layout.unitRadius * pt.scale,
      drop.player,
      view,
      {
        era,
        ghost: true,
        scale: 0.72 + 0.28 * prog,
        dropHeight: dropLift,
      }
    );
    ctx.restore();
  }

  // 10. Sticky Tactical Coordinate Labels
  ctx.save();
  const labelStep = layout.step < 18 ? 2 : 1;
  const fontSize = Math.max(8, Math.min(11, Math.round(layout.step * 0.28)));
  ctx.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(148, 163, 184, 0.62)';

  const topOffset = Math.max(16, layout.padBase * 0.72);
  const leftOffset = Math.max(14, layout.padBase * 0.56);
  const minimapClearanceY = layout.zoom > 1.04 ? height - 94 : height - 10;

  for (let c = minVisibleC; c <= maxVisibleC; c++) {
    if (c % labelStep !== 0) continue;
    const flatX = layout.originX + c * layout.step;
    const pt = proj(flatX, layout.originY - topOffset);
    const drawY = Math.max(11, pt.y);
    if (pt.x < 18 || pt.x > width - 10) continue;
    ctx.fillText(formatColumnLabel(c), pt.x, drawY);
  }

  for (let r = minVisibleR; r <= maxVisibleR; r++) {
    if (r % labelStep !== 0) continue;
    const flatY = layout.originY + r * layout.step;
    const pt = proj(layout.originX - leftOffset, flatY);
    const drawX = Math.max(12, pt.x);
    if (pt.y < 22 || pt.y > minimapClearanceY) continue;
    ctx.fillText(String(r + 1), drawX, pt.y);
  }
  ctx.restore();

  // 11. Corner Radar Minimap when zoomed in
  drawMinimap(ctx, width, height, size, grid, layout);
}
