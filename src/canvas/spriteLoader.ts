import type { BoardEra, Player } from '../types/game';

export type SpriteTint = Exclude<Player, 'blue' | 'red'>;

const FACTION_RGB: Record<SpriteTint, [number, number, number]> = {
  green: [40, 224, 112],
  amber: [250, 178, 32],
  violet: [182, 98, 252],
  cyan: [36, 226, 210],
};

export interface ProcessedSprite {
  canvas: HTMLCanvasElement;
  dimCanvas: HTMLCanvasElement;
  cropX: number;
  cropY: number;
  cropW: number;
  cropH: number;
}

interface SpriteEntry {
  status: 'idle' | 'loading' | 'ready' | 'error';
  sprite: ProcessedSprite | null;
}

const CACHE = new Map<string, SpriteEntry>();

/**
 * Removes solid pitch-black backgrounds using border-connected 4-way BFS flood fill
 * so dark interior details remain intact, crops tightly to the non-transparent silhouette,
 * optionally lifts dark Red armor/coats into crisp vibrant scarlet-crimson so Red units
 * never vanish on dark tactical ground, and pre-renders a dimmed variant for surrendered units.
 */
function buildProcessedSprite(
  img: HTMLImageElement,
  options: { liftRedVisibility?: boolean; recolorFromBlue?: SpriteTint } = {}
): ProcessedSprite | null {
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
  const bgMask = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const isNearBlack = (idx: number): boolean => {
    const p = idx * 4;
    return Math.max(data[p], data[p + 1], data[p + 2]) < 24;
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
        let bgNeighbors = 0;
        if (x > 0 && bgMask[idx - 1] === 1) bgNeighbors++;
        if (x + 1 < w && bgMask[idx + 1] === 1) bgNeighbors++;
        if (y > 0 && bgMask[idx - w] === 1) bgNeighbors++;
        if (y + 1 < h && bgMask[idx + w] === 1) bgNeighbors++;

        const lum = Math.max(data[p], data[p + 1], data[p + 2]);
        if (bgNeighbors > 0 && lum < 46) {
          data[p + 3] = Math.round(data[p + 3] * (1 - bgNeighbors * 0.18));
        }

        // Lift dark charcoal/black uniform zones on Red soldiers into crisp scarlet-crimson
        if (options.liftRedVisibility && data[p + 3] > 20) {
          const r = data[p];
          const g = data[p + 1];
          const b = data[p + 2];
          const maxC = Math.max(r, g, b);
          const isWarmSkin = r - b > 26 && g > 56 && r > 98;
          const isLowerBoot = y > h * 0.72;

          if (!isWarmSkin && !isLowerBoot && maxC >= 24 && maxC <= 145) {
            const t = maxC / 145;
            const lifted = 0.24 + 0.76 * Math.pow(t, 0.54);
            const targetR = Math.min(255, Math.round(lifted * 238 + 20));
            const targetG = Math.min(255, Math.round(lifted * 54 + g * 0.18));
            const targetB = Math.min(255, Math.round(lifted * 64 + b * 0.18));
            const blend = isLowerBoot ? 0.35 : r > g + 30 ? 0.55 : 0.88;
            data[p] = Math.min(255, Math.round(r * (1 - blend) + targetR * blend));
            data[p + 1] = Math.min(255, Math.round(g * (1 - blend) + targetG * blend));
            data[p + 2] = Math.min(255, Math.round(b * (1 - blend) + targetB * blend));
          } else if (!isWarmSkin && r > g + 30) {
            data[p] = Math.min(255, Math.round(r * 1.24 + 10));
            data[p + 1] = Math.min(255, Math.round(g * 1.05));
            data[p + 2] = Math.min(255, Math.round(b * 1.05));
          }
        }

        // Recolor blue uniform armor/coats into Emerald Green, Solar Amber, Violet, or Cyan
        if (options.recolorFromBlue && data[p + 3] > 20) {
          const r = data[p];
          const g = data[p + 1];
          const b = data[p + 2];
          const isWarmSkin = r - b > 24 && g > 56 && r > 98;
          const isBlueDominant = b > r + 14 && b >= g * 0.88;
          if (!isWarmSkin && isBlueDominant) {
            const [tr, tg, tb] = FACTION_RGB[options.recolorFromBlue];
            const lum = Math.min(1.15, (b * 0.65 + g * 0.35) / 185);
            data[p] = Math.min(255, Math.round(tr * lum));
            data[p + 1] = Math.min(255, Math.round(tg * lum));
            data[p + 2] = Math.min(255, Math.round(tb * lum));
          }
        }

        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  octx.putImageData(imgData, 0, 0);

  // Build pre-desaturated dimmed version for surrendered/disarmed units
  const dim = document.createElement('canvas');
  dim.width = w;
  dim.height = h;
  const dctx = dim.getContext('2d');
  if (dctx) {
    const dimData = new ImageData(new Uint8ClampedArray(data), w, h);
    const dd = dimData.data;
    for (let i = 0; i < dd.length; i += 4) {
      if (dd[i + 3] === 0) continue;
      const gray = 0.299 * dd[i] + 0.587 * dd[i + 1] + 0.114 * dd[i + 2];
      dd[i] = Math.round((dd[i] * 0.25 + gray * 0.75) * 0.72);
      dd[i + 1] = Math.round((dd[i + 1] * 0.25 + gray * 0.75) * 0.72);
      dd[i + 2] = Math.round((dd[i + 2] * 0.25 + gray * 0.75) * 0.78);
    }
    dctx.putImageData(dimData, 0, 0);
  }

  if (maxX <= minX || maxY <= minY) {
    return { canvas: off, dimCanvas: dim, cropX: 0, cropY: 0, cropW: w, cropH: h };
  }

  const cropX = Math.max(0, minX - 2);
  const cropY = Math.max(0, minY - 2);
  return {
    canvas: off,
    dimCanvas: dim,
    cropX,
    cropY,
    cropW: Math.min(w - cropX, maxX - minX + 5),
    cropH: Math.min(h - cropY, maxY - minY + 5),
  };
}

const GROUND_TERRAIN_CACHE = new Map<BoardEra, HTMLCanvasElement>();

function hash2D(ix: number, iy: number, seed: number): number {
  let n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);

  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm2D(x: number, y: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise2D(x * freq, y * freq, seed + i * 97);
    norm += amp;
    amp *= 0.5;
    freq *= 2.04;
  }
  return sum / norm;
}

/**
 * Generates and caches a realistic top-down procedural ground battlefield texture
 * (earth soil, grass turf, muddy vehicle/wagon tracks, pebbles, and subtle heightmap shading)
 * muted in brightness so tactical grid lines always stay crystal clear.
 */
export function getBattlefieldGroundCanvas(era: BoardEra): HTMLCanvasElement | null {
  const cached = GROUND_TERRAIN_CACHE.get(era);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;

  const size = 360;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;
  const heights = new Float32Array(size * size);
  const seed = era === 'classic' ? 419 : 887;

  const craters =
    era === 'modern'
      ? [
          { cx: 0.28, cy: 0.34, r: 0.068, depth: 0.45 },
          { cx: 0.72, cy: 0.64, r: 0.075, depth: 0.5 },
          { cx: 0.62, cy: 0.24, r: 0.048, depth: 0.35 },
        ]
      : [
          { cx: 0.24, cy: 0.72, r: 0.085, depth: 0.22 },
          { cx: 0.76, cy: 0.26, r: 0.075, depth: 0.18 },
        ];

  // Pass 1: Build height & soil/path/turf elevation map
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = fbm2D(u * 4.5, v * 4.5, seed, 4);
      const detail = fbm2D(u * 18.0 + macro * 1.4, v * 18.0 - macro * 1.2, seed + 31, 3);
      let h = macro * 0.68 + detail * 0.32;

      // Natural dirt track / road rut carving
      const roadWobble = (fbm2D(u * 3.4, v * 3.4, seed + 77, 2) - 0.5) * 0.14;
      const roadCoord =
        era === 'classic'
          ? v - (0.64 - u * 0.28 + roadWobble)
          : u * 0.58 + v * 0.82 - (0.72 + roadWobble);
      const roadDist = Math.abs(roadCoord);
      if (roadDist < 0.085) {
        const roadT = 1 - roadDist / 0.085;
        // Twin wheel/wagon ruts inside the packed dirt track
        const twinRuts = Math.exp(-Math.pow((roadDist - 0.024) / 0.008, 2));
        h -= roadT * 0.14 + twinRuts * 0.12;
      }

      // Shallow shell craters (modern) or worn mud hollows (classic)
      for (const cr of craters) {
        const d = Math.hypot(u - cr.cx, v - cr.cy) / cr.r;
        if (d < 1.35) {
          if (d < 1.0) {
            h -= Math.cos(d * Math.PI * 0.5) * cr.depth;
          } else {
            const rim = 1 - Math.abs(d - 1.12) / 0.24;
            if (rim > 0) h += rim * cr.depth * 0.32;
          }
        }
      }

      heights[y * size + x] = h;
    }
  }

  // Pass 2: Shade ground terrain with realistic soil/grass/road palette + directional micro-bump
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const ym = Math.max(0, y - 1);
    const yp = Math.min(size - 1, y + 1);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const xm = Math.max(0, x - 1);
      const xp = Math.min(size - 1, x + 1);
      const idx = y * size + x;
      const p = idx * 4;

      const macro = fbm2D(u * 4.5, v * 4.5, seed, 4);
      const turfMask = fbm2D(u * 6.5 + 3.1, v * 6.5 - 1.9, seed + 111, 3);
      const grit = hash2D(x, y, seed + 211) - 0.5;

      const dhx = heights[y * size + xp] - heights[y * size + xm];
      const dhy = heights[yp * size + x] - heights[ym * size + x];
      const bump = 1 + (dhx * -1.8 + dhy * -1.8) + grit * 0.08;

      const roadWobble = (fbm2D(u * 3.4, v * 3.4, seed + 77, 2) - 0.5) * 0.14;
      const roadCoord =
        era === 'classic'
          ? v - (0.64 - u * 0.28 + roadWobble)
          : u * 0.58 + v * 0.82 - (0.72 + roadWobble);
      const roadDist = Math.abs(roadCoord);
      const roadFactor = roadDist < 0.08 ? Math.pow(1 - roadDist / 0.08, 1.3) : 0;

      let r = 0;
      let g = 0;
      let b = 0;

      if (era === 'classic') {
        // 18th-century countryside field: muted mossy meadow turf + packed ochre mud road
        const grassR = 26 + turfMask * 20 + macro * 10;
        const grassG = 42 + turfMask * 28 + macro * 12;
        const grassB = 22 + turfMask * 12 + macro * 8;

        const dirtR = 54 + macro * 20;
        const dirtG = 43 + macro * 15;
        const dirtB = 29 + macro * 10;

        const mudMix = Math.min(1, roadFactor * 0.85 + Math.max(0, 0.48 - turfMask) * 1.15);
        r = grassR * (1 - mudMix) + dirtR * mudMix;
        g = grassG * (1 - mudMix) + dirtG * mudMix;
        b = grassB * (1 - mudMix) + dirtB * mudMix;
      } else {
        // Modern war-torn ground: dark compacted dirt, scrub moss, weathered concrete/gravel scar
        const earthR = 32 + macro * 18;
        const earthG = 35 + macro * 16 + turfMask * 10;
        const earthB = 30 + macro * 14;

        const trackR = 46 + macro * 16;
        const trackG = 44 + macro * 15;
        const trackB = 42 + macro * 14;

        const mix = Math.min(1, roadFactor * 0.88 + Math.max(0, turfMask - 0.56) * 0.55);
        r = earthR * (1 - mix) + trackR * mix;
        g = earthG * (1 - mix) + trackG * mix;
        b = earthB * (1 - mix) + trackB * mix;

        // Subtle concrete rubble / weathered slab fragment in one flank sector
        if (u > 0.62 && v < 0.36 && fbm2D(u * 10, v * 10, seed + 505, 2) > 0.56) {
          r = r * 0.45 + 48 * 0.55;
          g = g * 0.45 + 52 * 0.55;
          b = b * 0.45 + 58 * 0.55;
        }
      }

      // Soft dark craters & damp puddle hollows
      for (const cr of craters) {
        const d = Math.hypot(u - cr.cx, v - cr.cy) / cr.r;
        if (d < 1.05) {
          const damp = (1 - d / 1.05) * 0.45;
          r *= 1 - damp;
          g *= 1 - damp * 0.92;
          b = b * (1 - damp * 0.72) + 8 * damp;
        }
      }

      // Scattered subtle pebbles/stones
      if (hash2D(x >> 1, y >> 1, seed + 999) > 0.992) {
        r += 18;
        g += 17;
        b += 15;
      }

      // Radial vignette so the terrain never jars against dark board edges
      const edgeDist = Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2;
      const vig = 1 - Math.pow(Math.max(0, edgeDist - 0.48) / 0.52, 1.8) * 0.48;

      data[p] = Math.max(0, Math.min(255, Math.round(r * bump * vig)));
      data[p + 1] = Math.max(0, Math.min(255, Math.round(g * bump * vig)));
      data[p + 2] = Math.max(0, Math.min(255, Math.round(b * bump * vig)));
      data[p + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  GROUND_TERRAIN_CACHE.set(era, canvas);
  return canvas;
}

export function getProcessedSprite(path: string, tint?: SpriteTint): ProcessedSprite | null {
  const cacheKey = tint ? `${path}#${tint}` : path;
  let entry = CACHE.get(cacheKey);
  if (entry) {
    return entry.status === 'ready' ? entry.sprite : null;
  }

  if (typeof Image === 'undefined') return null;

  entry = { status: 'loading', sprite: null };
  CACHE.set(cacheKey, entry);

  const img = new Image();
  img.onload = () => {
    const processed = buildProcessedSprite(img, {
      liftRedVisibility: path.endsWith('/soldier-red.png'),
      recolorFromBlue: tint,
    });
    if (processed) {
      entry!.sprite = processed;
      entry!.status = 'ready';
    } else {
      entry!.status = 'error';
    }
  };
  img.onerror = () => {
    entry!.status = 'error';
  };
  img.src = path;
  return null;
}
