import type { BoardView, Player, TerritoryPolygon } from '../types/game';
import type { BoardLayout } from './drawBoard';

interface GeneralRenderOptions {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  layout: BoardLayout;
  view: BoardView;
  activePlayer: Player;
  territories: TerritoryPolygon[];
  now: number;
}

const GENERAL_PALETTES = {
  blue: {
    primary: '#38bdf8',
    bright: '#bae6fd',
    mid: '#0284c7',
    dark: '#082f49',
    coat: '#0f2942',
    coatShade: '#071729',
    gold: '#fbbf24',
    visor: '#e0f2fe',
    glow: 'rgba(56, 189, 248, 0.38)',
  },
  red: {
    primary: '#fb7185',
    bright: '#fecdd3',
    mid: '#e11d48',
    dark: '#4c0519',
    coat: '#3b0d1d',
    coatShade: '#1f0610',
    gold: '#fbbf24',
    visor: '#ffe4e6',
    glow: 'rgba(251, 113, 133, 0.38)',
  },
} as const;

function drawSingleGeneral(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  player: Player,
  options: {
    isActiveTurn: boolean;
    justCaptured: boolean;
    alpha: number;
    now: number;
  }
): void {
  const { isActiveTurn, justCaptured, alpha, now } = options;
  const pal = GENERAL_PALETTES[player];
  // Blue stands on left looking right (+1); Red stands on right looking left (-1)
  const facing = player === 'blue' ? 1 : -1;

  const breath = Math.sin(now * 0.0028 + (player === 'blue' ? 0 : 1.7)) * 1.8;
  const saluteLift = justCaptured
    ? Math.sin(Math.min(1, 0.5) * Math.PI) * 7
    : 0;
  const activePulse = isActiveTurn ? 0.65 + 0.35 * Math.sin(now * 0.006) : 0.2;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;

  // 1. Command Plinth / Podium Shadow & Holographic Base
  ctx.beginPath();
  ctx.ellipse(0, 52, 34, 12, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
  ctx.fill();

  // Extruded podium rim
  const pedGrad = ctx.createLinearGradient(-30, 44, 30, 56);
  pedGrad.addColorStop(0, pal.mid);
  pedGrad.addColorStop(0.5, pal.dark);
  pedGrad.addColorStop(1, '#020617');
  ctx.beginPath();
  ctx.ellipse(0, 46, 30, 10, 0, 0, Math.PI, false);
  ctx.lineTo(-30, 53);
  ctx.ellipse(0, 53, 30, 10, 0, Math.PI, 0, true);
  ctx.closePath();
  ctx.fillStyle = pedGrad;
  ctx.fill();

  // Top plinth disc
  ctx.beginPath();
  ctx.ellipse(0, 46, 30, 10, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#09111f';
  ctx.fill();
  ctx.save();
  ctx.shadowColor = pal.primary;
  ctx.shadowBlur = isActiveTurn ? 16 : 6;
  ctx.lineWidth = isActiveTurn ? 2 : 1.2;
  ctx.strokeStyle = pal.primary;
  ctx.stroke();
  ctx.restore();

  // Subtle upward hologram beam behind General when active
  if (isActiveTurn) {
    const beamGrad = ctx.createLinearGradient(0, 46, 0, -52);
    beamGrad.addColorStop(0, pal.glow);
    beamGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(-24, 45);
    ctx.lineTo(-32, -48);
    ctx.lineTo(32, -48);
    ctx.lineTo(24, 45);
    ctx.closePath();
    ctx.globalAlpha = alpha * (0.18 + 0.14 * activePulse);
    ctx.fill();
    ctx.globalAlpha = alpha;
  }

  // Flip horizontally according to facing (+1 = looking right, -1 = looking left)
  ctx.save();
  ctx.scale(facing, 1);

  // 2. Boots / Lower Stance
  ctx.fillStyle = '#090f1d';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.2;
  // Back leg
  ctx.beginPath();
  ctx.roundRect(-12, 22, 9, 24, 3);
  ctx.fill();
  ctx.stroke();
  // Front leg
  ctx.beginPath();
  ctx.roundRect(2, 22, 9, 25, 3);
  ctx.fill();
  ctx.stroke();

  // 3. Flowing Tactical Officer Greatcoat & Cape
  const torsoY = breath;
  const coatGrad = ctx.createLinearGradient(-22, -24 + torsoY, 20, 34 + torsoY);
  coatGrad.addColorStop(0, pal.coat);
  coatGrad.addColorStop(0.65, pal.coatShade);
  coatGrad.addColorStop(1, '#040811');

  // Back cape tail
  ctx.beginPath();
  ctx.moveTo(-10, -20 + torsoY);
  ctx.quadraticCurveTo(-28, 6 + torsoY, -24, 38 + torsoY * 0.5);
  ctx.lineTo(-6, 33 + torsoY * 0.5);
  ctx.closePath();
  ctx.fillStyle = pal.dark;
  ctx.fill();
  ctx.strokeStyle = pal.primary;
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Main armored greatcoat torso
  ctx.beginPath();
  ctx.moveTo(-15, -22 + torsoY);
  ctx.lineTo(14, -22 + torsoY);
  ctx.lineTo(18, 32 + torsoY * 0.4);
  ctx.quadraticCurveTo(0, 36 + torsoY * 0.4, -17, 31 + torsoY * 0.4);
  ctx.closePath();
  ctx.fillStyle = coatGrad;
  ctx.fill();
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = pal.primary;
  ctx.stroke();

  // Officer chest sash & glowing tactical core
  ctx.beginPath();
  ctx.moveTo(-11, -20 + torsoY);
  ctx.lineTo(11, 8 + torsoY);
  ctx.lineWidth = 3;
  ctx.strokeStyle = pal.gold;
  ctx.stroke();

  // Belt buckle
  ctx.fillStyle = pal.gold;
  ctx.fillRect(-14, 7 + torsoY, 28, 3.5);
  ctx.fillStyle = pal.visor;
  ctx.fillRect(0, 6.5 + torsoY, 6, 4.5);

  // Gold-trimmed Officer Epaulettes (Shoulder Boards)
  ctx.fillStyle = pal.gold;
  ctx.beginPath();
  ctx.roundRect(-18, -25 + torsoY, 10, 5, 2);
  ctx.roundRect(7, -25 + torsoY, 11, 5, 2);
  ctx.fill();

  // High tactical collar
  ctx.fillStyle = pal.dark;
  ctx.strokeStyle = pal.gold;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-8, -22 + torsoY);
  ctx.lineTo(-10, -30 + torsoY);
  ctx.lineTo(10, -30 + torsoY);
  ctx.lineTo(8, -22 + torsoY);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 4. Command Arm holding Holographic Battle-Pad / Baton toward the board
  const armAngle = justCaptured ? -0.35 : -0.05;
  ctx.save();
  ctx.translate(11, -17 + torsoY - saluteLift * 0.25);
  ctx.rotate(armAngle);

  // Forearm
  ctx.beginPath();
  ctx.roundRect(0, -3, 18, 7, 3);
  ctx.fillStyle = pal.coat;
  ctx.fill();
  ctx.strokeStyle = pal.primary;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Holographic Battle-Pad / Command Baton
  ctx.beginPath();
  ctx.roundRect(15, -7, 8, 12, 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.strokeStyle = pal.bright;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Emitting radar scan arc toward battlefield
  if (isActiveTurn || justCaptured) {
    ctx.beginPath();
    ctx.arc(24, -1, 10 + 4 * activePulse, -0.55, 0.55);
    ctx.strokeStyle = pal.primary;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();

  // 5. Head, Glowing Visor & Peaked Commander Cap
  const headY = -39 + torsoY * 1.1;
  // Head sphere
  const headGrad = ctx.createRadialGradient(-2, headY - 2, 2, 0, headY, 13);
  headGrad.addColorStop(0, '#475569');
  headGrad.addColorStop(0.6, '#1e293b');
  headGrad.addColorStop(1, '#090f1d');
  ctx.beginPath();
  ctx.arc(0, headY, 10.5, 0, Math.PI * 2);
  ctx.fillStyle = headGrad;
  ctx.fill();

  // Glowing tactical visor / monocle facing inward toward the board
  ctx.save();
  ctx.shadowColor = pal.primary;
  ctx.shadowBlur = isActiveTurn ? 10 : 4;
  ctx.beginPath();
  ctx.roundRect(0, headY - 3, 10, 4.5, 2);
  ctx.fillStyle = pal.visor;
  ctx.fill();
  ctx.restore();

  // Peaked Officer Cap (with golden emblem star)
  ctx.beginPath();
  ctx.moveTo(-12, headY - 6);
  ctx.lineTo(-15, headY - 15);
  ctx.quadraticCurveTo(0, headY - 21, 15, headY - 13);
  ctx.lineTo(11, headY - 6);
  ctx.closePath();
  ctx.fillStyle = pal.coat;
  ctx.fill();
  ctx.strokeStyle = pal.gold;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Cap visor brim extending forward
  ctx.beginPath();
  ctx.moveTo(4, headY - 6);
  ctx.lineTo(16, headY - 4);
  ctx.lineTo(12, headY - 2);
  ctx.lineTo(2, headY - 4);
  ctx.closePath();
  ctx.fillStyle = '#020617';
  ctx.fill();

  // Cap crown star/insignia
  ctx.beginPath();
  ctx.arc(4, headY - 11.5, 2.5, 0, Math.PI * 2);
  ctx.fillStyle = pal.gold;
  ctx.fill();

  ctx.restore(); // undo horizontal flip

  // 6. Rank Label beneath plinth
  ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isActiveTurn ? pal.bright : 'rgba(148, 163, 184, 0.65)';
  ctx.fillText(player === 'blue' ? 'GEN. BLUE' : 'GEN. RED', 0, 67);

  ctx.restore();
}

/**
 * Draws the two opposing Generals standing watch on the left and right flanks
 * whenever horizontal viewport space permits.
 */
export function drawBattlefieldGenerals(opts: GeneralRenderOptions): void {
  const { ctx, width, height, layout, view, activePlayer, territories, now } = opts;

  // Determine available flank room on each side of the centered board
  const minDim = Math.min(width, height);
  const flankWidth = (width - minDim) / 2;
  if (flankWidth < 66 || height < 280) {
    return;
  }

  const leftX = Math.max(44, flankWidth * 0.5);
  const rightX = Math.min(width - 44, width - flankWidth * 0.5);
  const standY = view === '3d' ? height * 0.52 : height * 0.5;
  const generalScale = Math.max(0.72, Math.min(1.18, flankWidth / 130));

  // Fade gently if user zooms in so far that the grid overlaps the flanks
  const leftClear = layout.originX >= leftX + 26;
  const rightClear = layout.originX + layout.boardSpan <= rightX - 26;
  const leftAlpha = leftClear ? 0.96 : 0.24;
  const rightAlpha = rightClear ? 0.96 : 0.24;

  const latestTerritory = territories[territories.length - 1];
  const recentCapture =
    latestTerritory && now - latestTerritory.createdAtTime < 1400
      ? latestTerritory.owner
      : null;

  drawSingleGeneral(ctx, leftX, standY, generalScale, 'blue', {
    isActiveTurn: activePlayer === 'blue',
    justCaptured: recentCapture === 'blue',
    alpha: leftAlpha,
    now,
  });

  drawSingleGeneral(ctx, rightX, standY, generalScale, 'red', {
    isActiveTurn: activePlayer === 'red',
    justCaptured: recentCapture === 'red',
    alpha: rightAlpha,
    now,
  });
}
