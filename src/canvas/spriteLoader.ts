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
 * and pre-renders a dimmed/desaturated variant for surrendered states.
 */
function buildProcessedSprite(img: HTMLImageElement): ProcessedSprite | null {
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

export function getProcessedSprite(path: string): ProcessedSprite | null {
  let entry = CACHE.get(path);
  if (entry) {
    return entry.status === 'ready' ? entry.sprite : null;
  }

  if (typeof Image === 'undefined') return null;

  entry = { status: 'loading', sprite: null };
  CACHE.set(path, entry);

  const img = new Image();
  img.onload = () => {
    const processed = buildProcessedSprite(img);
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
