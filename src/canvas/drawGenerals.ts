import type {
  BoardEra,
  BoardView,
  DeploymentEffect,
  Player,
  TerritoryPolygon,
} from '../types/game';
import type { BoardLayout } from './drawBoard';
import { getProcessedSprite } from './spriteLoader';

export const DISPATCH_FLIGHT_MS = 680;

interface GeneralRenderOptions {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  layout: BoardLayout;
  view: BoardView;
  era: BoardEra;
  activePlayer: Player;
  territories: TerritoryPolygon[];
  effects: DeploymentEffect[];
  now: number;
}

const SPRITE_PATHS: Record<BoardEra, Record<Player, string>> = {
  modern: {
    blue: './generals/general-blue.png',
    red: './generals/general-red.png',
  },
  classic: {
    blue: './generals/classic-general-blue.png',
    red: './generals/classic-general-red.png',
  },
};

const GENERAL_PALETTES = {
  blue: {
    primary: '#7dd3fc',
    bright: '#f0f9ff',
    mid: '#38bdf8',
    dark: '#0369a1',
    coat: '#0ea5e9',
    gold: '#fbbf24',
    visor: '#ffffff',
    glow: 'rgba(125, 211, 252, 0.45)',
    opticNorm: { x: 0.56, y: 0.145 },
    holoNorm: {
      modern: { x: 0.86, y: 0.34 },
      classic: { x: 0.80, y: 0.30 },
    },
  },
  red: {
    primary: '#e11d48',
    bright: '#fb7185',
    mid: '#9f1239',
    dark: '#2a0612',
    coat: '#1c060e',
    gold: '#fbbf24',
    visor: '#ffe4e6',
    glow: 'rgba(225, 29, 72, 0.42)',
    opticNorm: { x: 0.44, y: 0.145 },
    holoNorm: {
      modern: { x: 0.15, y: 0.62 },
      classic: { x: 0.22, y: 0.32 },
    },
  },
} as const;

export function getGeneralFlankGeometry(
  width: number,
  height: number,
  view: BoardView
): {
  visible: boolean;
  leftX: number;
  rightX: number;
  standY: number;
  scale: number;
} {
  const minDim = Math.min(width, height);
  const flankWidth = (width - minDim) / 2;
  if (flankWidth < 72 || height < 300) {
    return {
      visible: false,
      leftX: 28,
      rightX: width - 28,
      standY: height * 0.5,
      scale: 1,
    };
  }
  return {
    visible: true,
    leftX: Math.max(54, flankWidth * 0.5),
    rightX: Math.min(width - 54, width - flankWidth * 0.5),
    standY: view === '3d' ? height * 0.56 : height * 0.55,
    scale: Math.max(0.75, Math.min(1.42, flankWidth / 128)),
  };
}

/**
 * Returns the screen-space origin from which the commanding General launches a new soldier.
 */
export function getGeneralLaunchAnchor(
  width: number,
  height: number,
  view: BoardView,
  player: Player
): { x: number; y: number } {
  const geom = getGeneralFlankGeometry(width, height, view);
  if (!geom.visible) {
    return {
      x: player === 'blue' ? 20 : width - 20,
      y: height * 0.52,
    };
  }
  const baseX = player === 'blue' ? geom.leftX : geom.rightX;
  const offsetX = (player === 'blue' ? 32 : -30) * geom.scale;
  const offsetY = (player === 'blue' ? -38 : -16) * geom.scale;
  return {
    x: baseX + offsetX,
    y: geom.standY + offsetY,
  };
}

function drawFallbackVectorGeneral(
  ctx: CanvasRenderingContext2D,
  player: Player,
  isActiveTurn: boolean,
  justCaptured: boolean,
  now: number
): void {
  const pal = GENERAL_PALETTES[player];
  const facing = player === 'blue' ? 1 : -1;
  const breath = Math.sin(now * 0.0028 + (player === 'blue' ? 0 : 1.7)) * 1.8;

  ctx.save();
  ctx.scale(facing, 1);
  ctx.fillStyle = pal.coat;
  ctx.strokeStyle = pal.primary;
  ctx.lineWidth = 1.4;

  ctx.beginPath();
  ctx.moveTo(-16, -24 + breath);
  ctx.lineTo(15, -24 + breath);
  ctx.lineTo(19, 36 + breath * 0.4);
  ctx.lineTo(-18, 34 + breath * 0.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  const headY = -42 + breath;
  ctx.beginPath();
  ctx.arc(0, headY, 10.5, 0, Math.PI * 2);
  ctx.fillStyle = '#1e293b';
  ctx.fill();

  ctx.beginPath();
  ctx.roundRect(0, headY - 3, 10, 4.5, 2);
  ctx.fillStyle = pal.visor;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-12, headY - 6);
  ctx.lineTo(-15, headY - 15);
  ctx.quadraticCurveTo(0, headY - 21, 15, headY - 13);
  ctx.lineTo(11, headY - 6);
  ctx.closePath();
  ctx.fillStyle = pal.coat;
  ctx.fill();
  ctx.strokeStyle = pal.gold;
  ctx.stroke();

  if (isActiveTurn || justCaptured) {
    ctx.beginPath();
    ctx.arc(24, -12 + breath, 10, -0.5, 0.5);
    ctx.strokeStyle = pal.primary;
    ctx.stroke();
  }
  ctx.restore();
}

export function drawSingleGeneral(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  player: Player,
  era: BoardEra,
  options: {
    isActiveTurn: boolean;
    justCaptured: boolean;
    dispatchProgress: number | null;
    alpha: number;
    now: number;
  }
): void {
  const { isActiveTurn, justCaptured, dispatchProgress, alpha, now } = options;
  const pal = GENERAL_PALETTES[player];
  const facing = player === 'blue' ? 1 : -1;
  const phase = player === 'blue' ? 0 : 1.7;
  const activePulse = isActiveTurn ? 0.65 + 0.35 * Math.sin(now * 0.0055) : 0.22;
  const dispatchSurge =
    dispatchProgress !== null ? Math.sin(Math.min(1, dispatchProgress) * Math.PI) : 0;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;

  const plinthY = 66;

  // 1. Command Plinth & Ground Shadow
  ctx.beginPath();
  ctx.ellipse(0, plinthY + 6, 40, 14, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
  ctx.fill();

  const pedGrad = ctx.createLinearGradient(-36, plinthY - 2, 36, plinthY + 10);
  pedGrad.addColorStop(0, era === 'classic' ? '#92400e' : pal.mid);
  pedGrad.addColorStop(0.5, pal.dark);
  pedGrad.addColorStop(1, '#020617');
  ctx.beginPath();
  ctx.ellipse(0, plinthY, 36, 11, 0, 0, Math.PI, false);
  ctx.lineTo(-36, plinthY + 7);
  ctx.ellipse(0, plinthY + 7, 36, 11, 0, Math.PI, 0, true);
  ctx.closePath();
  ctx.fillStyle = pedGrad;
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(0, plinthY, 36, 11, 0, 0, Math.PI * 2);
  ctx.fillStyle = player === 'blue' ? '#0c233a' : '#090306';
  ctx.fill();
  ctx.save();
  ctx.shadowColor = pal.primary;
  ctx.shadowBlur = isActiveTurn || dispatchSurge > 0.1 ? 20 : 7;
  ctx.lineWidth = isActiveTurn || dispatchSurge > 0.1 ? 2.1 : 1.25;
  ctx.strokeStyle = era === 'classic' ? pal.gold : pal.primary;
  ctx.stroke();
  ctx.restore();

  // Upward light aura when commanding or dispatching
  if (isActiveTurn || justCaptured || dispatchSurge > 0.05) {
    const beamGrad = ctx.createLinearGradient(0, plinthY, 0, -90);
    beamGrad.addColorStop(0, era === 'classic' ? 'rgba(251, 191, 36, 0.24)' : pal.glow);
    beamGrad.addColorStop(
      0.55,
      era === 'classic' ? 'rgba(251, 191, 36, 0.04)' : 'rgba(56, 189, 248, 0.06)'
    );
    beamGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(-30, plinthY - 1);
    ctx.lineTo(-48, -95);
    ctx.lineTo(48, -95);
    ctx.lineTo(30, plinthY - 1);
    ctx.closePath();
    ctx.globalAlpha =
      alpha * Math.max(justCaptured ? 0.36 : 0.14 + 0.12 * activePulse, dispatchSurge * 0.42);
    ctx.fill();
    ctx.globalAlpha = alpha;
  }

  // 2. Realistic Illustrated General Sprite + Split-Zone Breathing & Dispatch Lean
  const sprite = getProcessedSprite(SPRITE_PATHS[era][player]);
  if (sprite) {
    const targetH = 166;
    const aspect = sprite.cropW / sprite.cropH;
    const targetW = targetH * aspect;
    const drawX = -targetW / 2;
    const drawY = plinthY + 3 - targetH;

    const breathWave = Math.sin(now * 0.0026 + phase);
    const swayWave = Math.sin(now * 0.0014 + phase);
    const upperBreathScaleY = 1 + breathWave * 0.014;
    const upperSwayX =
      swayWave * 1.4 +
      (justCaptured ? facing * 3.5 : 0) +
      dispatchSurge * facing * 5.5;

    const splitRatio = 0.68;
    const srcSplitY = Math.round(sprite.cropH * splitRatio);
    const dstSplitY = drawY + targetH * splitRatio;

    ctx.save();
    if (isActiveTurn || dispatchSurge > 0.1) {
      ctx.shadowColor = pal.primary;
      ctx.shadowBlur = 14 + 6 * activePulse + dispatchSurge * 12;
    }

    // Lower body (legs & boots firmly planted on plinth)
    ctx.drawImage(
      sprite.canvas,
      sprite.cropX,
      sprite.cropY + srcSplitY,
      sprite.cropW,
      sprite.cropH - srcSplitY,
      drawX,
      dstSplitY - 1,
      targetW,
      targetH * (1 - splitRatio) + 1
    );

    // Upper body (breathing + dispatch forward surge anchored at waist)
    ctx.save();
    ctx.translate(upperSwayX, dstSplitY);
    ctx.scale(1 + breathWave * 0.006, upperBreathScaleY);
    ctx.drawImage(
      sprite.canvas,
      sprite.cropX,
      sprite.cropY,
      sprite.cropW,
      srcSplitY + 2,
      drawX,
      -targetH * splitRatio,
      targetW,
      targetH * splitRatio + 2
    );
    ctx.restore();
    ctx.restore();

    // Live animated tactical eyepiece glint (Modern cyber-officers only)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (era === 'modern') {
      const opticX = drawX + targetW * pal.opticNorm.x + upperSwayX;
      const opticY =
        dstSplitY - targetH * splitRatio + targetH * pal.opticNorm.y * upperBreathScaleY;
      const opticRadius = isActiveTurn || dispatchSurge > 0.1 ? 7.5 + 3 * activePulse : 4.5;

      const opticGrad = ctx.createRadialGradient(opticX, opticY, 0.5, opticX, opticY, opticRadius);
      opticGrad.addColorStop(0, pal.visor);
      opticGrad.addColorStop(0.45, pal.glow);
      opticGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = opticGrad;
      ctx.beginPath();
      ctx.arc(opticX, opticY, opticRadius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Animated command origin (holo-pad in modern; brass spyglass / saber glint in classic)
    const handNorm = pal.holoNorm[era];
    const holoX = drawX + targetW * handNorm.x + upperSwayX;
    const holoY =
      dstSplitY - targetH * splitRatio + targetH * handNorm.y * upperBreathScaleY;

    if (dispatchProgress !== null && dispatchProgress < 0.85) {
      const burstT = dispatchProgress / 0.85;
      const burstR = 6 + burstT * 34;
      ctx.beginPath();
      ctx.arc(holoX, holoY, burstR, 0, Math.PI * 2);
      ctx.strokeStyle = era === 'classic' ? pal.gold : pal.bright;
      ctx.globalAlpha = alpha * (1 - burstT) * 0.9;
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }

    if (isActiveTurn || justCaptured || dispatchSurge > 0.1) {
      for (let w = 0; w < 2; w++) {
        const waveT = (now * 0.0014 + w * 0.5) % 1;
        const arcR = 8 + waveT * 26;
        ctx.beginPath();
        if (facing === 1) {
          ctx.arc(holoX, holoY, arcR, -0.55, 0.55);
        } else {
          ctx.arc(holoX, holoY, arcR, Math.PI - 0.55, Math.PI + 0.55);
        }
        ctx.strokeStyle = era === 'classic' ? pal.gold : pal.primary;
        ctx.globalAlpha = alpha * (1 - waveT) * (era === 'classic' ? 0.5 : 0.72);
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      for (let m = 0; m < 4; m++) {
        const mt = (now * 0.00085 + m * 0.25 + phase) % 1;
        const mx = holoX + Math.sin(mt * 6 + m) * 7 + facing * mt * 12;
        const my = holoY - mt * 34;
        ctx.beginPath();
        ctx.arc(mx, my, 1.4, 0, Math.PI * 2);
        ctx.fillStyle = era === 'classic' ? pal.gold : pal.bright;
        ctx.globalAlpha = alpha * Math.sin(mt * Math.PI) * 0.8;
        ctx.fill();
      }
    }
    ctx.restore();
  } else {
    ctx.save();
    ctx.translate(0, 14);
    drawFallbackVectorGeneral(ctx, player, isActiveTurn, justCaptured, now);
    ctx.restore();
  }

  // 3. Rank Label beneath plinth
  ctx.font = '700 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isActiveTurn ? pal.bright : 'rgba(148, 163, 184, 0.68)';
  ctx.fillText(
    era === 'classic'
      ? player === 'blue'
        ? 'MARSHAL BLUE'
        : 'MARSHAL RED'
      : player === 'blue'
        ? 'GEN. BLUE'
        : 'GEN. RED',
    0,
    plinthY + 21
  );

  ctx.restore();
}

/**
 * Draws the two opposing Generals standing watch on the left and right flanks
 * whenever horizontal viewport space permits.
 */
export function drawBattlefieldGenerals(opts: GeneralRenderOptions): void {
  const { ctx, width, height, layout, view, era, activePlayer, territories, effects, now } = opts;

  const geom = getGeneralFlankGeometry(width, height, view);
  if (!geom.visible) {
    return;
  }

  const leftClear = layout.originX >= geom.leftX + 34;
  const rightClear = layout.originX + layout.boardSpan <= geom.rightX - 34;
  const leftAlpha = leftClear ? 0.98 : 0.22;
  const rightAlpha = rightClear ? 0.98 : 0.22;

  const latestTerritory = territories[territories.length - 1];
  const recentCapture =
    latestTerritory && now - latestTerritory.createdAtTime < 1500
      ? latestTerritory.owner
      : null;

  const getDispatchProgress = (p: Player): number | null => {
    for (let i = effects.length - 1; i >= 0; i--) {
      const eff = effects[i];
      if (eff.player !== p) continue;
      const dt = now - eff.startedAt;
      if (dt >= 0 && dt < DISPATCH_FLIGHT_MS) {
        return dt / DISPATCH_FLIGHT_MS;
      }
    }
    return null;
  };

  drawSingleGeneral(ctx, geom.leftX, geom.standY, geom.scale, 'blue', era, {
    isActiveTurn: activePlayer === 'blue',
    justCaptured: recentCapture === 'blue',
    dispatchProgress: getDispatchProgress('blue'),
    alpha: leftAlpha,
    now,
  });

  drawSingleGeneral(ctx, geom.rightX, geom.standY, geom.scale, 'red', era, {
    isActiveTurn: activePlayer === 'red',
    justCaptured: recentCapture === 'red',
    dispatchProgress: getDispatchProgress('red'),
    alpha: rightAlpha,
    now,
  });
}
