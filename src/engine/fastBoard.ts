import { ALL_PLAYERS, type CellState, type Player } from '../types/game';

export const PLAYER_TO_ID: Record<Player, number> = {
  blue: 1,
  red: 2,
  green: 3,
  amber: 4,
  violet: 5,
  cyan: 6,
};

export const ID_TO_PLAYER: Record<number, Player> = {
  1: 'blue',
  2: 'red',
  3: 'green',
  4: 'amber',
  5: 'violet',
  6: 'cyan',
};

const CELL_LOCKED = 16;
const CELL_STORM = 32;

// Shared scratch buffers to achieve zero GC allocations during tree search
let scratchSize = 0;
let scratchVisited = new Uint32Array(0);
let scratchQueue = new Int32Array(0);
let scratchPocket = new Int32Array(0);
let scratchStamp = 1;

function ensureScratch(total: number): void {
  if (scratchSize < total) {
    scratchSize = total;
    scratchVisited = new Uint32Array(total);
    scratchQueue = new Int32Array(total);
    scratchPocket = new Int32Array(total);
  }
}

function nextStamp(): number {
  scratchStamp += 1;
  if (scratchStamp >= 0xffffff00) {
    scratchVisited.fill(0);
    scratchStamp = 1;
  }
  return scratchStamp;
}

export interface FastCaptureStats {
  captured: number;
  liberated: number;
  locked: number;
}

/**
 * Allocation-minimal flat typed-array board representation of Dot Soldiers
 * supporting 2..6 factions, exact counter-capture liberation scores, and undo checkpoints.
 */
export class FastBoard {
  public readonly size: number;
  public readonly total: number;
  public readonly soldier: Uint8Array;
  public readonly capturedBy: Uint8Array;
  public readonly scores = new Int16Array(7);
  public readonly activeCounts = new Int16Array(7);
  public readonly factionIds: number[];

  constructor(size: number, factionIds: number[]) {
    this.size = size;
    this.total = size * size;
    this.soldier = new Uint8Array(this.total);
    this.capturedBy = new Uint8Array(this.total);
    this.factionIds = factionIds;
    ensureScratch(this.total);
  }

  public static fromGrid(grid: CellState[][], factions: readonly Player[]): FastBoard {
    const size = grid.length;
    const ids = factions.map((p) => PLAYER_TO_ID[p]);
    const fb = new FastBoard(size, ids);

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const cell = grid[r][c];
        const idx = r * size + c;
        if (cell.soldier !== null) {
          const sId = PLAYER_TO_ID[cell.soldier];
          fb.soldier[idx] = sId;
          if (cell.capturedBy !== null) {
            const capId = PLAYER_TO_ID[cell.capturedBy];
            fb.capturedBy[idx] = capId;
            fb.scores[capId] += 1;
          } else {
            fb.activeCounts[sId] += 1;
          }
        } else if (cell.lockedBy === 'storm') {
          fb.soldier[idx] = CELL_LOCKED | CELL_STORM;
        } else if (cell.lockedBy !== null) {
          fb.soldier[idx] = CELL_LOCKED;
        }
      }
    }
    return fb;
  }

  public clone(): FastBoard {
    const copy = new FastBoard(this.size, this.factionIds);
    copy.soldier.set(this.soldier);
    copy.capturedBy.set(this.capturedBy);
    copy.scores.set(this.scores);
    copy.activeCounts.set(this.activeCounts);
    return copy;
  }

  public copyFrom(other: FastBoard): void {
    this.soldier.set(other.soldier);
    this.capturedBy.set(other.capturedBy);
    this.scores.set(other.scores);
    this.activeCounts.set(other.activeCounts);
  }

  public isValidEmpty(idx: number): boolean {
    return this.soldier[idx] === 0;
  }

  public isActive(idx: number, playerId: number): boolean {
    return this.soldier[idx] === playerId && this.capturedBy[idx] === 0;
  }

  public isAnyActive(idx: number): boolean {
    const s = this.soldier[idx];
    return s >= 1 && s <= 6 && this.capturedBy[idx] === 0;
  }

  public count8Active(idx: number, playerId: number): number {
    const s = this.size;
    const r = (idx / s) | 0;
    const c = idx % s;
    let cnt = 0;
    const rMin = r > 0 ? r - 1 : 0;
    const rMax = r + 1 < s ? r + 1 : s - 1;
    const cMin = c > 0 ? c - 1 : 0;
    const cMax = c + 1 < s ? c + 1 : s - 1;
    for (let nr = rMin; nr <= rMax; nr++) {
      const rowOff = nr * s;
      for (let nc = cMin; nc <= cMax; nc++) {
        const nIdx = rowOff + nc;
        if (nIdx !== idx && this.soldier[nIdx] === playerId && this.capturedBy[nIdx] === 0) {
          cnt += 1;
        }
      }
    }
    return cnt;
  }

  public count4Active(idx: number, playerId: number): number {
    const s = this.size;
    const r = (idx / s) | 0;
    const c = idx % s;
    let cnt = 0;
    if (r > 0 && this.isActive(idx - s, playerId)) cnt += 1;
    if (r + 1 < s && this.isActive(idx + s, playerId)) cnt += 1;
    if (c > 0 && this.isActive(idx - 1, playerId)) cnt += 1;
    if (c + 1 < s && this.isActive(idx + 1, playerId)) cnt += 1;
    return cnt;
  }

  /**
   * Simulates placing `playerId` at `moveIdx` (read-only) and returns capture/liberation counts.
   */
  public simulateMove(playerId: number, moveIdx: number): FastCaptureStats {
    const s = this.size;
    const total = this.total;
    ensureScratch(total);
    const stampBorder = nextStamp();
    const stampInterior = nextStamp();

    let head = 0;
    let tail = 0;

    const tryEnqueue = (i: number) => {
      if (i === moveIdx) return;
      if (scratchVisited[i] === stampBorder) return;
      if (this.soldier[i] === playerId && this.capturedBy[i] === 0) return;
      scratchVisited[i] = stampBorder;
      scratchQueue[tail++] = i;
    };

    for (let i = 0; i < s; i++) {
      tryEnqueue(i);
      tryEnqueue((s - 1) * s + i);
      tryEnqueue(i * s);
      tryEnqueue(i * s + (s - 1));
    }

    while (head < tail) {
      const cur = scratchQueue[head++];
      const r = (cur / s) | 0;
      const c = cur % s;
      if (r > 0) tryEnqueue(cur - s);
      if (r + 1 < s) tryEnqueue(cur + s);
      if (c > 0) tryEnqueue(cur - 1);
      if (c + 1 < s) tryEnqueue(cur + 1);
    }

    let captured = 0;
    let liberated = 0;
    let locked = 0;

    for (let i = 0; i < total; i++) {
      if (i === moveIdx) continue;
      if (scratchVisited[i] === stampBorder || scratchVisited[i] === stampInterior) continue;
      if (this.soldier[i] === playerId && this.capturedBy[i] === 0) continue;

      let pHead = 0;
      let pTail = 0;
      scratchVisited[i] = stampInterior;
      scratchQueue[pTail++] = i;

      let hasEnemy = false;
      let pCap = 0;
      let pLib = 0;
      let pLock = 0;

      while (pHead < pTail) {
        const cur = scratchQueue[pHead++];
        const sVal = this.soldier[cur];
        const cVal = this.capturedBy[cur];

        if (sVal >= 1 && sVal <= 6 && sVal !== playerId && cVal === 0) {
          hasEnemy = true;
          pCap += 1;
        } else if (sVal === playerId && cVal !== 0) {
          pLib += 1;
        } else if (sVal === 0) {
          pLock += 1;
        }

        const r = (cur / s) | 0;
        const c = cur % s;
        const pushInt = (ni: number) => {
          if (ni === moveIdx) return;
          if (scratchVisited[ni] === stampBorder || scratchVisited[ni] === stampInterior) return;
          if (this.soldier[ni] === playerId && this.capturedBy[ni] === 0) return;
          scratchVisited[ni] = stampInterior;
          scratchQueue[pTail++] = ni;
        };
        if (r > 0) pushInt(cur - s);
        if (r + 1 < s) pushInt(cur + s);
        if (c > 0) pushInt(cur - 1);
        if (c + 1 < s) pushInt(cur + 1);
      }

      if (hasEnemy) {
        captured += pCap;
        liberated += pLib;
        locked += pLock;
      }
    }

    return { captured, liberated, locked };
  }

  /**
   * Mutates board in place for `playerId` placing at `moveIdx`, resolving captures/liberations cleanly.
   */
  public playMoveInPlace(playerId: number, moveIdx: number): FastCaptureStats {
    this.soldier[moveIdx] = playerId;
    this.capturedBy[moveIdx] = 0;
    this.activeCounts[playerId] += 1;

    const s = this.size;
    const total = this.total;
    ensureScratch(total);
    const stampBorder = nextStamp();
    const stampInterior = nextStamp();

    let head = 0;
    let tail = 0;

    const tryEnqueue = (i: number) => {
      if (scratchVisited[i] === stampBorder) return;
      if (this.soldier[i] === playerId && this.capturedBy[i] === 0) return;
      scratchVisited[i] = stampBorder;
      scratchQueue[tail++] = i;
    };

    for (let i = 0; i < s; i++) {
      tryEnqueue(i);
      tryEnqueue((s - 1) * s + i);
      tryEnqueue(i * s);
      tryEnqueue(i * s + (s - 1));
    }

    while (head < tail) {
      const cur = scratchQueue[head++];
      const r = (cur / s) | 0;
      const c = cur % s;
      if (r > 0) tryEnqueue(cur - s);
      if (r + 1 < s) tryEnqueue(cur + s);
      if (c > 0) tryEnqueue(cur - 1);
      if (c + 1 < s) tryEnqueue(cur + 1);
    }

    let captured = 0;
    let liberated = 0;
    let locked = 0;

    for (let i = 0; i < total; i++) {
      if (scratchVisited[i] === stampBorder || scratchVisited[i] === stampInterior) continue;
      if (this.soldier[i] === playerId && this.capturedBy[i] === 0) continue;

      let pHead = 0;
      let pTail = 0;
      scratchVisited[i] = stampInterior;
      scratchQueue[pTail++] = i;
      let hasEnemy = false;

      while (pHead < pTail) {
        const cur = scratchQueue[pHead];
        scratchPocket[pHead] = cur;
        pHead += 1;

        const sVal = this.soldier[cur];
        if (sVal >= 1 && sVal <= 6 && sVal !== playerId && this.capturedBy[cur] === 0) {
          hasEnemy = true;
        }

        const r = (cur / s) | 0;
        const c = cur % s;
        const pushInt = (ni: number) => {
          if (scratchVisited[ni] === stampBorder || scratchVisited[ni] === stampInterior) return;
          if (this.soldier[ni] === playerId && this.capturedBy[ni] === 0) return;
          scratchVisited[ni] = stampInterior;
          scratchQueue[pTail++] = ni;
        };
        if (r > 0) pushInt(cur - s);
        if (r + 1 < s) pushInt(cur + s);
        if (c > 0) pushInt(cur - 1);
        if (c + 1 < s) pushInt(cur + 1);
      }

      if (!hasEnemy) continue;

      for (let k = 0; k < pHead; k++) {
        const pIdx = scratchPocket[k];
        const sVal = this.soldier[pIdx];
        const cVal = this.capturedBy[pIdx];

        if (sVal >= 1 && sVal <= 6 && sVal !== playerId && cVal === 0) {
          this.capturedBy[pIdx] = playerId;
          this.scores[playerId] += 1;
          this.activeCounts[sVal] -= 1;
          captured += 1;
        } else if (sVal === playerId && cVal !== 0) {
          this.scores[cVal] -= 1;
          this.capturedBy[pIdx] = 0;
          this.activeCounts[playerId] += 1;
          liberated += 1;
        } else if (sVal === 0) {
          this.soldier[pIdx] = CELL_LOCKED;
          locked += 1;
        }
      }
    }

    return { captured, liberated, locked };
  }
}

export function playerListToIds(factions: readonly Player[]): number[] {
  return (factions.length > 0 ? factions : ALL_PLAYERS.slice(0, 2)).map(
    (p) => PLAYER_TO_ID[p]
  );
}
