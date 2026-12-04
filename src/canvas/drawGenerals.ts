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

interface ProcessedSprite {
  canvas: HTMLCanvasElement;
  cropX: number;
  cropY: number;
  cropW: number;
  cropH: number;
}

interface SpriteEntry {
  status: 'idle' | 'loading' | 'ready' | 'error';
  sprite: ProcessedSprite | null;
}

const SPRITE_PATHS: Record<Player, string> = {
  blue: './generals/general-blue.png',
  red: './generals/general-red.png',
};

const SPRITE_CACHE: Record<Player, SpriteEntry> = {
  blue: { status: 'idle', sprite: null },
  red: { status: 'idle', sprite: null },
};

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
    glow: 'rgba(56, 189, 248, 0.42)',
    opticNorm: { x: 0.56, y: 0.145 },
    holoNorm: { x: 0.86, y: 0.34 },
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
    glow: 'rgba(251, 113, 133, 0.42)',
    opticNorm: { x: 0.44, y: 0.145 },
    holoNorm: { x: 0.15, y: 0.62 },
  },
} as const;

/**
 * Removes the solid pitch-black backdrop using a border-connected BFS flood fill
 * so dark interior details (boots, belts, shadows) remain 100% intact, with soft
 * edge anti-aliasing and tight silhouette cropping.
 */
function buildTransparentSprite(img: HTMLImageElement): ProcessedSprite | null {
  if (typeof document === 'undefined') return null;
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) return null;

  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const octx = off.getContext('2d');
  if (!octx) return null;

  octx.drawImage(img, 0, 0);
  const imgData = octx.getImageData(0, 0, w, h);
  const data = imgData.data;

  const total = w * h;
  const bgMask = new Uint8Array(total); // 1 = background
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const isNearBlack = (idx: number): boolean => {
    const p = idx * 4;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    return Math.max(r, g, b) < 22;
  };

  const tryPush = (x: number, y: number) => {
    const idx = y * w + x;
    if (bgMask[idx] !== 0 || !isNearBlack(idx)) return;
    bgMask[idx] = 1;
    queue[tail++] = idx;
  };

  for (let x = 0; x < w; x++) {
    tryPush(x, 0);
    tryPush(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    tryPush(0, y);
    tryPush(w - 1, y);
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = Math.floor(idx / w);
    if (x > 0) tryPush(x - 1, y);
    if (x + 1 < w) tryPush(x + 1, y);
    if (y > 0) tryPush(x, y - 1);
    if (y + 1 < h) tryPush(x, y + 1);
  }

  // Apply transparent alpha & 1px soft silhouette feathering
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const p = idx * 4;
      if (bgMask[idx] === 1) {
        data[p + 3] = 0;
      } else {
        // Check if adjacent to background for clean anti-aliased edge
        let bgNeighbors = 0;
        if (x > 0 && bgMask[idx - 1] === 1) bgNeighbors++;
        if (x + 1 < w && bgMask[idx + 1] === 1) bgNeighbors++;
        if (y > 0 && bgMask[idx - w] === 1) bgNeighbors++;
        if (y + 1 < h && bgMask[idx + w] === 1) bgNeighbors++;

        const lum = Math.max(data[p], data[p + 1], data[p + 2]);
        if (bgNeighbors > 0 && lum < 45) {
          data[p + 3] = Math.round(data[p + 3] * (1 - bgNeighbors * 0.18));
        }

        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  octx.putImageData(imgData, 0, 0);

  if (maxX <= minX || maxY <= minY) {
    return { canvas: off, cropX: 0, cropY: 0, cropW: w, cropH: h };
  }

  return {
    canvas: off,
    cropX: Math.max(0, minX - 2),
    cropY: Math.max(0, minY - 2),
    cropW: Math.min(w - Math.max(0, minX - 2), maxX - minX + 5),
    cropH: Math.min(h - Math.max(0, minY - 2), maxY - minY + 5),
  };
}

function ensureGeneralSprite(player: Player): ProcessedSprite | null {
  const entry = SPRITE_CACHE[player];
  if (entry.status === 'ready') return entry.sprite;
  if (entry.status === 'loading' || entry.status === 'error') return null;
  if (typeof Image === 'undefined') return null;

  entry.status = 'loading';
  const img = new Image();
  img.onload = () => {
    const processed = buildTransparentSprite(img);
    if (processed) {
      entry.sprite = processed;
      entry.status = 'ready';
    } else {
      entry.status = 'error';
    }
  };
  img.onerror = () => {
    entry.status = 'error';
  };
  img.src = SPRITE_PATHS[player];
  return null;
}

/**
 * Fallback procedural vector silhouette while PNG assets load or in headless environments.
 */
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

  // Torso coat
  ctx.beginPath();
  ctx.moveTo(-16, -24 + breath);
  ctx.lineTo(15, -24 + breath);
  ctx.lineTo(19, 36 + breath * 0.4);
  ctx.lineTo(-18, 34 + breath * 0.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Head & cap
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
  const facing = player === 'blue' ? 1 : -1;
  const phase = player === 'blue' ? 0 : 1.7;
  const activePulse = isActiveTurn ? 0.65 + 0.35 * Math.sin(now * 0.0055) : 0.22;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;

  const plinthY = 66;

  // 1. Holographic Command Plinth & Ground Shadow
  ctx.beginPath();
  ctx.ellipse(0, plinthY + 6, 40, 14, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
  ctx.fill();

  const pedGrad = ctx.createLinearGradient(-36, plinthY - 2, 36, plinthY + 10);
  pedGrad.addColorStop(0, pal.mid);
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
  ctx.fillStyle = '#070e1c';
  ctx.fill();
  ctx.save();
  ctx.shadowColor = pal.primary;
  ctx.shadowBlur = isActiveTurn ? 18 : 7;
  ctx.lineWidth = isActiveTurn ? 2.1 : 1.25;
  ctx.strokeStyle = pal.primary;
  ctx.stroke();
  ctx.restore();

  // Upward volumetric hologram light cone when commanding turn
  if (isActiveTurn || justCaptured) {
    const beamGrad = ctx.createLinearGradient(0, plinthY, 0, -90);
    beamGrad.addColorStop(0, pal.glow);
    beamGrad.addColorStop(0.55, 'rgba(56, 189, 248, 0.06)');
    beamGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(-30, plinthY - 1);
    ctx.lineTo(-48, -95);
    ctx.lineTo(48, -95);
    ctx.lineTo(30, plinthY - 1);
    ctx.closePath();
    ctx.globalAlpha = alpha * (justCaptured ? 0.42 : 0.16 + 0.14 * activePulse);
    ctx.fill();
    ctx.globalAlpha = alpha;
  }

  // 2. Realistic Illustrated General Sprite + Split-Zone Breathing & Live Optics
  const sprite = ensureGeneralSprite(player);
  if (sprite) {
    const targetH = 166;
    const aspect = sprite.cropW / sprite.cropH;
    const targetW = targetH * aspect;
    const drawX = -targetW / 2;
    const drawY = plinthY + 3 - targetH;

    // Gentle living idle motion (breathing chest expansion + subtle weight sway)
    const breathWave = Math.sin(now * 0.0026 + phase);
    const swayWave = Math.sin(now * 0.0014 + phase);
    const upperBreathScaleY = 1 + breathWave * 0.014;
    const upperSwayX = swayWave * 1.4 + (justCaptured ? facing * 3.5 : 0);

    // Split line at ~68% down the character (waist/hip): boots stay planted, upper body breathes!
    const splitRatio = 0.68;
    const srcSplitY = Math.round(sprite.cropH * splitRatio);
    const dstSplitY = drawY + targetH * splitRatio;

    ctx.save();
    if (isActiveTurn) {
      ctx.shadowColor = pal.primary;
      ctx.shadowBlur = 14 + 6 * activePulse;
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

    // Upper body (breathing + subtle command sway anchored at waist)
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

    // Live animated tactical eyepiece glint
    const opticX = drawX + targetW * pal.opticNorm.x + upperSwayX;
    const opticY =
      dstSplitY -
      targetH * splitRatio +
      targetH * pal.opticNorm.y * upperBreathScaleY;
    const opticRadius = isActiveTurn ? 7 + 3 * activePulse : 4.5;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const opticGrad = ctx.createRadialGradient(opticX, opticY, 0.5, opticX, opticY, opticRadius);
    opticGrad.addColorStop(0, pal.visor);
    opticGrad.addColorStop(0.45, pal.glow);
    opticGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = opticGrad;
    ctx.beginPath();
    ctx.arc(opticX, opticY, opticRadius, 0, Math.PI * 2);
    ctx.fill();

    // Animated holo-pad / command baton transmission wave toward the battlefield
    if (isActiveTurn || justCaptured) {
      const holoX = drawX + targetW * pal.holoNorm.x + upperSwayX;
      const holoY =
        dstSplitY -
        targetH * splitRatio +
        targetH * pal.holoNorm.y * upperBreathScaleY;

      for (let w = 0; w < 2; w++) {
        const waveT = ((now * 0.0014 + w * 0.5) % 1);
        const arcR = 8 + waveT * 26;
        ctx.beginPath();
        if (facing === 1) {
          ctx.arc(holoX, holoY, arcR, -0.55, 0.55);
        } else {
          ctx.arc(holoX, holoY, arcR, Math.PI - 0.55, Math.PI + 0.55);
        }
        ctx.strokeStyle = pal.primary;
        ctx.globalAlpha = alpha * (1 - waveT) * 0.72;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      // Floating holographic data motes rising from tablet/baton
      for (let m = 0; m < 4; m++) {
        const mt = ((now * 0.00085 + m * 0.25 + phase) % 1);
        const mx = holoX + Math.sin(mt * 6 + m) * 7 + facing * mt * 12;
        const my = holoY - mt * 34;
        ctx.beginPath();
        ctx.arc(mx, my, 1.4, 0, Math.PI * 2);
        ctx.fillStyle = pal.bright;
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
  ctx.fillText(player === 'blue' ? 'GEN. BLUE' : 'GEN. RED', 0, plinthY + 21);

  ctx.restore();
}

/**
 * Draws the two opposing Generals standing watch on the left and right flanks
 * whenever horizontal viewport space permits.
 */
export function drawBattlefieldGenerals(opts: GeneralRenderOptions): void {
  const { ctx, width, height, layout, view, activePlayer, territories, now } = opts;

  const minDim = Math.min(width, height);
  const flankWidth = (width - minDim) / 2;
  if (flankWidth < 72 || height < 300) {
    return;
  }

  const leftX = Math.max(54, flankWidth * 0.5);
  const rightX = Math.min(width - 54, width - flankWidth * 0.5);
  const standY = view === '3d' ? height * 0.56 : height * 0.55;
  const generalScale = Math.max(0.75, Math.min(1.42, flankWidth / 128));

  const leftClear = layout.originX >= leftX + 34;
  const rightClear = layout.originX + layout.boardSpan <= rightX - 34;
  const leftAlpha = leftClear ? 0.98 : 0.22;
  const rightAlpha = rightClear ? 0.98 : 0.22;

  const latestTerritory = territories[territories.length - 1];
  const recentCapture =
    latestTerritory && now - latestTerritory.createdAtTime < 1500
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
