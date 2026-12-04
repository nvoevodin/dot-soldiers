import type {
  BoardEra,
  BoardSize,
  BoardView,
  CellState,
  Coord,
  DeploymentEffect,
  Player,
  TerritoryPolygon,
} from '../types/game';
import { formatColumnLabel, isActiveSoldier, isValidPlacement } from '../engine/rules';
import {
  DISPATCH_FLIGHT_MS,
  drawBattlefieldGenerals,
  getGeneralLaunchAnchor,
} from './drawGenerals';
import { getProcessedSprite } from './spriteLoader';

const SOLDIER_SPRITE_PATHS: Record<BoardEra, Record<Player, string>> = {
  modern: {
    blue: './soldiers/soldier-blue.png',
    red: './soldiers/soldier-red.png',
  },
  classic: {
    blue: './soldiers/classic-soldier-blue.png',
    red: './soldiers/classic-soldier-red.png',
  },
};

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
  pitchDeg: 36,
  yawDeg: 18,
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
  canInteract: boolean;
  camera: BoardCamera;
  view: BoardView;
  era?: BoardEra;
  tilt?: TiltConfig;
  now: number;
}

const TEAM_COLORS = {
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
    borderAlpha: 'rgba(125, 211, 252, 0.7)',
    link: 'rgba(125, 211, 252, 0.72)',
    linkGlow: 'rgba(56, 189, 248, 0.28)',
    ring: 'rgba(125, 211, 252, 0.9)',
  },
  red: {
    primary: '#e11d48',
    bright: '#fb7185',
    mid: '#9f1239',
    dark: '#2a0612',
    visor: '#ffe4e6',
    pedTop: '#16040a',
    pedInner: '#0d0206',
    pedOuter: '#4c0519',
    fillAlpha: 'rgba(225, 29, 72, 0.17)',
    borderAlpha: 'rgba(225, 29, 72, 0.65)',
    link: 'rgba(225, 29, 72, 0.66)',
    linkGlow: 'rgba(159, 18, 57, 0.28)',
    ring: 'rgba(225, 29, 72, 0.88)',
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
  if (size <= 19) return 1;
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

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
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
function drawRealisticSoldierUnit(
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
  if (radius < 7.2) return false;
  const era = options.era ?? 'modern';
  const sprite = getProcessedSprite(SOLDIER_SPRITE_PATHS[era][player]);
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

function draw3DCommandTableSlab(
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

  const slabDepth = Math.max(13, Math.min(24, Math.min(width, height) * 0.034));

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

  // Render any front-facing extruded 3D bevel sides (clockwise edges where Q.x < P.x)
  const corners = [tl, tr, br, bl];
  for (let i = 0; i < 4; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % 4];
    if (b.x >= a.x) continue;

    const isSideBevel = i === 1 || i === 3;
    const sideGrad = ctx.createLinearGradient(0, Math.min(a.y, b.y), 0, Math.max(a.y, b.y) + slabDepth);
    if (isSideBevel) {
      sideGrad.addColorStop(0, '#0f172a');
      sideGrad.addColorStop(1, '#040811');
    } else {
      sideGrad.addColorStop(0, '#1e293b');
      sideGrad.addColorStop(0.45, '#0f172a');
      sideGrad.addColorStop(1, '#050912');
    }

    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(b.x, b.y + slabDepth);
    ctx.lineTo(a.x, a.y + slabDepth);
    ctx.closePath();
    ctx.fillStyle = sideGrad;
    ctx.fill();
    ctx.strokeStyle = isSideBevel ? 'rgba(56, 189, 248, 0.18)' : 'rgba(56, 189, 248, 0.32)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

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

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.38)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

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

  const mapSize = 76;
  const margin = 12;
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
      if (!cell.soldier) continue;
      ctx.fillStyle =
        cell.capturedBy !== null
          ? 'rgba(148, 163, 184, 0.45)'
          : cell.soldier === 'blue'
            ? '#38bdf8'
            : '#fb7185';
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
 * Draws very subtle battlefield terrain (soft elevation contours, winding valley river,
 * ridge shading, and micro-features) directly beneath the grid lines in both 2D and 3D views.
 * Opacities are intentionally muted so the grid intersections and units always dominate.
 */
function drawSubtleTerrain(
  ctx: CanvasRenderingContext2D,
  layout: BoardLayout,
  era: BoardEra,
  proj: (fx: number, fy: number) => ProjectedPoint
): void {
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

  // 1. Subtle ground field tone wash
  const fieldCenter = bPt(0.5, 0.5);
  const fieldRadius = Math.max(layout.boardSpan * 0.72, 60);
  const fieldGrad = ctx.createRadialGradient(
    fieldCenter.x,
    fieldCenter.y,
    fieldRadius * 0.1,
    fieldCenter.x,
    fieldCenter.y,
    fieldRadius
  );
  if (era === 'classic') {
    fieldGrad.addColorStop(0, 'rgba(66, 86, 52, 0.13)');
    fieldGrad.addColorStop(0.6, 'rgba(54, 62, 42, 0.08)');
    fieldGrad.addColorStop(1, 'rgba(28, 24, 18, 0.04)');
  } else {
    fieldGrad.addColorStop(0, 'rgba(20, 48, 60, 0.14)');
    fieldGrad.addColorStop(0.65, 'rgba(15, 34, 46, 0.08)');
    fieldGrad.addColorStop(1, 'rgba(9, 17, 31, 0.03)');
  }
  ctx.fillStyle = fieldGrad;
  ctx.fillRect(
    Math.min(fTL.x, fBL.x) - 20,
    Math.min(fTL.y, fTR.y) - 20,
    Math.max(fTR.x, fBR.x) - Math.min(fTL.x, fBL.x) + 40,
    Math.max(fBL.y, fBR.y) - Math.min(fTL.y, fTR.y) + 40
  );

  // 2. Subtle Winding Valley River / Stream crossing diagonally
  const riverSteps = 28;
  const upperBank: ProjectedPoint[] = [];
  const lowerBank: ProjectedPoint[] = [];
  for (let i = 0; i <= riverSteps; i++) {
    const u = -0.04 + (i / riverSteps) * 1.08;
    const centerV =
      0.66 - u * 0.32 + Math.sin(u * Math.PI * 2.1 + 0.4) * 0.065 + Math.cos(u * 9.0) * 0.015;
    const halfW = 0.022 + 0.008 * Math.sin(u * 6.2);
    upperBank.push(bPt(u, centerV - halfW));
    lowerBank.push(bPt(u, centerV + halfW));
  }

  ctx.beginPath();
  upperBank.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  for (let i = lowerBank.length - 1; i >= 0; i--) {
    ctx.lineTo(lowerBank[i].x, lowerBank[i].y);
  }
  ctx.closePath();
  ctx.fillStyle = era === 'classic' ? 'rgba(56, 118, 152, 0.11)' : 'rgba(14, 116, 144, 0.12)';
  ctx.fill();

  ctx.strokeStyle = era === 'classic' ? 'rgba(147, 197, 253, 0.075)' : 'rgba(56, 189, 248, 0.075)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  upperBank.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke();

  // Subtle central ford / bridge crossing hint around mid-river
  const fordA = bPt(0.47, 0.475);
  const fordB = bPt(0.53, 0.525);
  ctx.strokeStyle = era === 'classic' ? 'rgba(217, 179, 110, 0.13)' : 'rgba(148, 163, 184, 0.12)';
  ctx.lineWidth = Math.max(2, layout.step * 0.12 * fordA.scale);
  ctx.beginPath();
  ctx.moveTo(fordA.x, fordA.y);
  ctx.lineTo(fordB.x, fordB.y);
  ctx.stroke();

  // 3. Soft Topographic Hills & Concentric Elevation Contours
  const hills = [
    { cu: 0.25, cv: 0.27, rx: 0.18, ry: 0.14, rot: -0.35, seed: 1.1 },
    { cu: 0.76, cv: 0.74, rx: 0.19, ry: 0.15, rot: 0.45, seed: 2.7 },
    { cu: 0.78, cv: 0.21, rx: 0.12, ry: 0.09, rot: 0.2, seed: 4.3 },
    { cu: 0.21, cv: 0.80, rx: 0.13, ry: 0.10, rot: -0.2, seed: 5.8 },
  ];

  const ringStroke =
    era === 'classic' ? 'rgba(214, 180, 120, 0.085)' : 'rgba(103, 232, 249, 0.068)';
  const hillFill =
    era === 'classic' ? 'rgba(84, 108, 62, 0.045)' : 'rgba(34, 82, 92, 0.045)';

  for (const h of hills) {
    const cosR = Math.cos(h.rot);
    const sinR = Math.sin(h.rot);

    for (let level = 0; level < 4; level++) {
      const s = 1 - level * 0.22;
      const pts = 24;
      ctx.beginPath();
      for (let i = 0; i <= pts; i++) {
        const theta = (i / pts) * Math.PI * 2;
        const wobble =
          1 +
          0.11 * Math.sin(theta * 3 + h.seed) +
          0.06 * Math.cos(theta * 5 - h.seed * 1.4);
        const lx = Math.cos(theta) * h.rx * s * wobble;
        const ly = Math.sin(theta) * h.ry * s * wobble;
        const u = h.cu + lx * cosR - ly * sinR;
        const v = h.cv + lx * sinR + ly * cosR;
        const pt = bPt(u, v);
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.closePath();
      ctx.fillStyle = hillFill;
      ctx.fill();
      ctx.strokeStyle = ringStroke;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // 4. Faint Battlefield Micro-Stipples / Trench & Woodland Ticks
  const dotColor =
    era === 'classic' ? 'rgba(163, 184, 128, 0.09)' : 'rgba(148, 163, 184, 0.075)';
  ctx.fillStyle = dotColor;
  for (let i = 0; i < 36; i++) {
    const u = ((i * 37 + 13) % 94) / 100 + 0.03;
    const v = ((i * 53 + 29) % 94) / 100 + 0.03;
    const pt = bPt(u, v);
    const rDot = Math.max(0.9, 1.5 * pt.scale);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, rDot, 0, Math.PI * 2);
    ctx.fill();
  }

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
    canInteract,
    camera,
    view,
    era = 'modern',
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

  // 1B. Subtle Topographic Battlefield Terrain Under Grid
  drawSubtleTerrain(ctx, layout, era, proj);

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
    ctx.strokeStyle =
      territory.owner === 'blue' ? 'rgba(56, 189, 248, 0.09)' : 'rgba(251, 113, 133, 0.09)';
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
  ctx.strokeStyle = view === '3d' ? 'rgba(148, 163, 184, 0.2)' : 'rgba(148, 163, 184, 0.16)';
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

  // Outer tactical frame
  const fTL = proj(layout.originX, layout.originY);
  const fTR = proj(layout.originX + layout.boardSpan, layout.originY);
  const fBR = proj(layout.originX + layout.boardSpan, layout.originY + layout.boardSpan);
  const fBL = proj(layout.originX, layout.originY + layout.boardSpan);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(fTL.x, fTL.y);
  ctx.lineTo(fTR.x, fTR.y);
  ctx.lineTo(fBR.x, fBR.y);
  ctx.lineTo(fBL.x, fBL.y);
  ctx.closePath();
  ctx.stroke();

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

  // 4. Sealed / Locked Empty Intersections
  for (let r = minVisibleR; r <= maxVisibleR; r++) {
    for (let c = minVisibleC; c <= maxVisibleC; c++) {
      const cell = grid[r][c];
      if (cell.soldier === null && cell.lockedBy !== null) {
        const pt = projCoord({ r, c });
        const lockColor =
          cell.lockedBy === 'blue' ? 'rgba(56, 189, 248, 0.48)' : 'rgba(251, 113, 133, 0.48)';
        ctx.save();
        ctx.strokeStyle = lockColor;
        ctx.lineWidth = 1.2;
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

  // 7. Soldiers (Sorted back-to-front by projected Y; airborne dispatched units render in step 7B)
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

  const inFlightEffects: DeploymentEffect[] = [];

  for (const { r, c, cell, pt } of visibleSoldiers) {
    if (!cell.soldier) continue;
    const key = `${r},${c}`;
    const eff = effectByKey.get(key);

    // Defer rendering airborne dispatched soldier to the parabolic flight pass
    if (eff) {
      const dt = now - eff.startedAt;
      if (dt >= 0 && dt < DISPATCH_FLIGHT_MS) {
        inFlightEffects.push(eff);
        // Draw pulsing target lock ring at destination intersection while soldier is incoming
        const palette = TEAM_COLORS[eff.player];
        const pulseR = layout.unitRadius * pt.scale * (0.95 + 0.2 * Math.sin(now * 0.015));
        const pulseRy = view === '3d' ? pulseR * pitchCos : pulseR;
        ctx.save();
        ctx.strokeStyle = palette.ring;
        ctx.globalAlpha = 0.72;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y, pulseR, pulseRy, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        continue;
      }
    }

    const surrendered = cell.capturedBy !== null;
    let surrenderProgress = surrendered ? 1 : 0;
    if (surrendered) {
      const capTime = captureTimeByKey.get(key);
      if (capTime !== undefined) {
        const sElapsed = now - capTime - (DISPATCH_FLIGHT_MS - 180);
        surrenderProgress = Math.max(0, Math.min(1, sElapsed / 620));
      }
    }

    let landingScale = 1;
    if (eff) {
      const postDt = now - eff.startedAt - DISPATCH_FLIGHT_MS;
      if (postDt >= 0 && postDt < 220) {
        landingScale = 0.86 + 0.14 * easeOutBack(postDt / 220);
      }
    }

    let bobOffset = 0;
    if (!surrendered) {
      const phase = r * 0.9 + c * 1.3;
      bobOffset =
        Math.sin(now * 0.0036 + phase) * Math.max(0.5, layout.unitRadius * pt.scale * 0.06);
    }

    const unitRadius = layout.unitRadius * pt.scale;
    const drewRealistic = drawRealisticSoldierUnit(ctx, pt.x, pt.y, unitRadius, cell.soldier, view, {
      era,
      surrendered,
      surrenderProgress,
      scale: landingScale,
      bobOffset,
    });

    if (!drewRealistic) {
      if (view === '3d') {
        draw3DSoldier(ctx, pt.x, pt.y, unitRadius, cell.soldier, {
          surrendered,
          dropScale: landingScale,
          bobOffset,
        });
      } else {
        draw2DSoldier(ctx, pt.x, pt.y, layout.unitRadius, cell.soldier, {
          surrendered,
          scale: landingScale,
          bobOffset,
        });
      }
    }
  }

  // 7B. Dispatched Soldiers Flying From General to Battlefield with Spin-Up & Beam Trail
  for (const eff of inFlightEffects) {
    const dt = now - eff.startedAt;
    const flightT = Math.max(0, Math.min(1, dt / DISPATCH_FLIGHT_MS));
    const easeT = easeInOutCubic(flightT);

    const startPt = getGeneralLaunchAnchor(width, height, view, eff.player);
    const targetPt = projCoord(eff.coord);
    const palette = TEAM_COLORS[eff.player];

    const arcPeak = Math.min(115, Math.max(44, Math.hypot(targetPt.x - startPt.x, targetPt.y - startPt.y) * 0.24));
    const curX = startPt.x + (targetPt.x - startPt.x) * easeT;
    const curY = startPt.y + (targetPt.y - startPt.y) * easeT - Math.sin(flightT * Math.PI) * arcPeak;

    // Glowing parabolic command beam trail behind the dispatched soldier
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const trailSteps = 10;
    ctx.beginPath();
    for (let i = 0; i <= trailSteps; i++) {
      const subT = Math.max(0, flightT - (1 - i / trailSteps) * 0.35);
      const subEase = easeInOutCubic(subT);
      const tx = startPt.x + (targetPt.x - startPt.x) * subEase;
      const ty =
        startPt.y +
        (targetPt.y - startPt.y) * subEase -
        Math.sin(subT * Math.PI) * arcPeak;
      if (i === 0) ctx.moveTo(tx, ty);
      else ctx.lineTo(tx, ty);
    }
    ctx.strokeStyle = palette.primary;
    ctx.globalAlpha = 0.55 * (1 - flightT * 0.45);
    ctx.lineWidth = Math.max(2, layout.unitRadius * 0.28);
    ctx.lineCap = 'round';
    ctx.stroke();

    // Spark particles trailing along the arc
    for (let s = 1; s <= 4; s++) {
      const st = Math.max(0, flightT - s * 0.055);
      const se = easeInOutCubic(st);
      const sx = startPt.x + (targetPt.x - startPt.x) * se;
      const sy = startPt.y + (targetPt.y - startPt.y) * se - Math.sin(st * Math.PI) * arcPeak;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(1.2, (5 - s) * 0.65), 0, Math.PI * 2);
      ctx.fillStyle = palette.bright;
      ctx.globalAlpha = (1 - s * 0.2) * 0.75;
      ctx.fill();
    }
    ctx.restore();

    // Spin-up scale & horizontal 360-spin animation
    const flightRadius = layout.unitRadius * targetPt.scale;
    const flightScale = 0.45 + 0.62 * Math.sin(flightT * Math.PI * 0.5 + 0.2);
    const spinFactor = Math.cos(flightT * Math.PI * 4); // 2 full crisp spins!

    const drewRealistic = drawRealisticSoldierUnit(
      ctx,
      curX,
      curY,
      flightRadius,
      eff.player,
      view,
      {
        era,
        scale: flightScale,
        spinFactor,
        dropHeight: 10,
      }
    );
    if (!drewRealistic) {
      draw2DSoldier(ctx, curX, curY, Math.max(5, flightRadius * Math.max(0.25, Math.abs(spinFactor))), eff.player, {
        scale: flightScale,
      });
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
