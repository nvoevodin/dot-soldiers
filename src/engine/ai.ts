import { FastBoard, ID_TO_PLAYER, PLAYER_TO_ID } from './fastBoard';
import {
  DIRS_4,
  DIRS_8,
  getRoyaleStormStatus,
  getValidMoves,
  isActiveSoldier,
  isValidPlacement,
  opponentOf,
} from './rules';
import type {
  AIDifficulty,
  CellState,
  Coord,
  GameState,
  PendingDrop,
  Player,
} from '../types/game';

const KNIGHT_MOVES: readonly Coord[] = [
  { r: -2, c: -1 },
  { r: -2, c: 1 },
  { r: -1, c: -2 },
  { r: -1, c: 2 },
  { r: 1, c: -2 },
  { r: 1, c: 2 },
  { r: 2, c: -1 },
  { r: 2, c: 1 },
];

const DIRS_DIAG: readonly Coord[] = [
  { r: -1, c: -1 },
  { r: -1, c: 1 },
  { r: 1, c: -1 },
  { r: 1, c: 1 },
];

// 65,536-slot zero-GC Zobrist Transposition Table
const TT_SIZE = 1 << 16;
const TT_MASK = TT_SIZE - 1;
const TT_EXACT = 1;
const TT_LOWER = 2;
const TT_UPPER = 3;

const ttKeyLo = new Uint32Array(TT_SIZE);
const ttKeyHi = new Uint32Array(TT_SIZE);
const ttDepth = new Int8Array(TT_SIZE);
const ttFlag = new Uint8Array(TT_SIZE);
const ttScore = new Float32Array(TT_SIZE);
const ttBestMove = new Int32Array(TT_SIZE);
const ttGen = new Uint16Array(TT_SIZE);
let currentTtGen = 1;

// Zero-GC stamp scratch buffer for gatherLocalIndices
let localSeenSize = 0;
let localSeenMarks = new Uint32Array(0);
let localSeenStamp = 1;

function nextLocalStamp(total: number): number {
  if (localSeenSize < total) {
    localSeenSize = total;
    localSeenMarks = new Uint32Array(total);
    localSeenStamp = 1;
  }
  localSeenStamp += 1;
  if (localSeenStamp >= 0xffffff00) {
    localSeenMarks.fill(0);
    localSeenStamp = 1;
  }
  return localSeenStamp;
}

function nextTtGeneration(): number {
  currentTtGen += 1;
  if (currentTtGen >= 65000) {
    ttGen.fill(0);
    currentTtGen = 1;
  }
  return currentTtGen;
}

export interface AIOptions {
  playerOverride?: Player;
  excludeCoords?: Coord[];
  pendingDrops?: PendingDrop[];
  availableCharges?: number;
}

function centerProximity(r: number, c: number, size: number): number {
  const mid = (size - 1) / 2;
  const dist = Math.hypot(r - mid, c - mid);
  const maxDist = Math.hypot(mid, mid) || 1;
  return 1 - dist / maxDist;
}

/**
 * Shortest 4-way distance from padded active box rim without crossing blocking walls.
 */
function buildFastBorderDistance(
  fb: FastBoard,
  isBlockerFn: (idx: number) => boolean
): Int16Array {
  const s = fb.size;
  const dist = new Int16Array(fb.total);
  dist.fill(999);
  if (!fb.hasAnyActive()) return dist;

  const r0 = Math.max(0, fb.actMinR - 2);
  const r1 = Math.min(s - 1, fb.actMaxR + 2);
  const c0 = Math.max(0, fb.actMinC - 2);
  const c1 = Math.min(s - 1, fb.actMaxC + 2);

  const q = new Int32Array(fb.total);
  let head = 0;
  let tail = 0;

  const tryPush = (i: number, d: number) => {
    if (dist[i] <= d || isBlockerFn(i)) return;
    dist[i] = d;
    q[tail++] = i;
  };

  for (let c = c0; c <= c1; c++) {
    tryPush(r0 * s + c, 0);
    tryPush(r1 * s + c, 0);
  }
  for (let r = r0 + 1; r < r1; r++) {
    tryPush(r * s + c0, 0);
    tryPush(r * s + c1, 0);
  }

  while (head < tail) {
    const cur = q[head++];
    const nd = dist[cur] + 1;
    const r = (cur / s) | 0;
    const c = cur % s;
    if (r > r0) tryPush(cur - s, nd);
    if (r < r1) tryPush(cur + s, nd);
    if (c > c0) tryPush(cur - 1, nd);
    if (c < c1) tryPush(cur + 1, nd);
  }

  return dist;
}

function buildFastComponentMap(fb: FastBoard, playerId: number): Int32Array {
  const s = fb.size;
  const map = new Int32Array(fb.total);
  if (!fb.hasAnyActive()) return map;
  const q = new Int32Array(fb.total);
  let nextId = 1;

  for (let r = fb.actMinR; r <= fb.actMaxR; r++) {
    const rowOff = r * s;
    for (let c = fb.actMinC; c <= fb.actMaxC; c++) {
      const i = rowOff + c;
      if (!fb.isActive(i, playerId) || map[i] !== 0) continue;
      const id = nextId++;
      let head = 0;
      let tail = 0;
      map[i] = id;
      q[tail++] = i;
      while (head < tail) {
        const cur = q[head++];
        const cr = (cur / s) | 0;
        const cc = cur % s;
        for (const d of DIRS_8) {
          const nr = cr + d.r;
          const nc = cc + d.c;
          if (nr < 0 || nr >= s || nc < 0 || nc >= s) continue;
          const ni = nr * s + nc;
          if (map[ni] !== 0 || !fb.isActive(ni, playerId)) continue;
          map[ni] = id;
          q[tail++] = ni;
        }
      }
    }
  }
  return map;
}

/**
 * Gathers valid empty cells within `radius` of active soldiers strictly inside the active
 * bounding box — O(activeBoxArea) so 39x39 runs just as fast as 13x13!
 */
function gatherCandidateIndices(
  fb: FastBoard,
  radius = 2,
  excludeSet?: Set<number>
): number[] {
  const s = fb.size;
  const out: number[] = [];

  if (!fb.hasAnyActive()) {
    for (let i = 0; i < fb.total; i++) {
      if (fb.isValidEmpty(i) && (!excludeSet || !excludeSet.has(i))) out.push(i);
    }
    return out;
  }

  const rStart = Math.max(0, fb.actMinR - radius);
  const rEnd = Math.min(s - 1, fb.actMaxR + radius);
  const cStart = Math.max(0, fb.actMinC - radius);
  const cEnd = Math.min(s - 1, fb.actMaxC + radius);

  for (let r = rStart; r <= rEnd; r++) {
    for (let c = cStart; c <= cEnd; c++) {
      const idx = r * s + c;
      if (!fb.isValidEmpty(idx) || (excludeSet && excludeSet.has(idx))) continue;
      let near = false;
      const nr0 = Math.max(0, r - radius);
      const nr1 = Math.min(s - 1, r + radius);
      const nc0 = Math.max(0, c - radius);
      const nc1 = Math.min(s - 1, c + radius);
      for (let nr = nr0; nr <= nr1 && !near; nr++) {
        const off = nr * s;
        for (let nc = nc0; nc <= nc1; nc++) {
          const sv = fb.soldier[off + nc];
          if (sv >= 1 && sv <= 6) {
            near = true;
            break;
          }
        }
      }
      if (near) out.push(idx);
    }
  }

  if (out.length === 0) {
    for (let i = 0; i < fb.total; i++) {
      if (fb.isValidEmpty(i) && (!excludeSet || !excludeSet.has(i))) out.push(i);
    }
  }
  return out;
}

function gatherLocalIndices(
  fb: FastBoard,
  anchorIndices: number[],
  radius: number,
  extraIndices: number[] = [],
  excludeSet?: Set<number>
): number[] {
  const s = fb.size;
  const stamp = nextLocalStamp(fb.total);
  const out: number[] = [];

  for (const a of anchorIndices) {
    const ar = (a / s) | 0;
    const ac = a % s;
    const r0 = ar > radius ? ar - radius : 0;
    const r1 = ar + radius < s ? ar + radius : s - 1;
    const c0 = ac > radius ? ac - radius : 0;
    const c1 = ac + radius < s ? ac + radius : s - 1;
    for (let r = r0; r <= r1; r++) {
      const rowOff = r * s;
      for (let c = c0; c <= c1; c++) {
        const i = rowOff + c;
        if (
          localSeenMarks[i] === stamp ||
          fb.soldier[i] !== 0 ||
          (excludeSet && excludeSet.has(i))
        ) {
          continue;
        }
        localSeenMarks[i] = stamp;
        out.push(i);
      }
    }
  }

  for (const e of extraIndices) {
    if (
      localSeenMarks[e] !== stamp &&
      fb.soldier[e] === 0 &&
      (!excludeSet || !excludeSet.has(e))
    ) {
      localSeenMarks[e] = stamp;
      out.push(e);
    }
  }

  return out;
}

interface FastScoredMove {
  idx: number;
  score: number;
  capGain: number;
  blockValue: number;
  isForcing: boolean;
}

/**
 * Easy AI: prioritizes valid intersections adjacent (8-way) to existing soldiers near the center.
 */
function pickEasyMove(state: GameState, player: Player, excludeSet?: Set<number>): Coord | null {
  const validMoves = getValidMoves(state.grid).filter(
    (c) => !excludeSet || !excludeSet.has(c.r * state.size + c.c)
  );
  if (validMoves.length === 0) return null;

  const size = state.size;
  const hasSoldiers = validMoves.length < size * size;
  if (!hasSoldiers) {
    const mid = Math.floor(size / 2);
    return { r: mid, c: mid };
  }

  const adjacent: { coord: Coord; score: number }[] = [];
  for (const coord of validMoves) {
    let near = 0;
    for (const d of DIRS_8) {
      const nr = coord.r + d.r;
      const nc = coord.c + d.c;
      if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
        if (isActiveSoldier(state.grid[nr][nc])) {
          near += state.grid[nr][nc].soldier === player ? 1.2 : 1;
        }
      }
    }
    if (near > 0) {
      adjacent.push({
        coord,
        score:
          centerProximity(coord.r, coord.c, size) * 10 +
          Math.min(near, 3) * 2 +
          Math.random() * 2.5,
      });
    }
  }

  if (adjacent.length > 0) {
    adjacent.sort((a, b) => b.score - a.score);
    const pool = Math.min(3, adjacent.length);
    return adjacent[Math.floor(Math.random() * pool)].coord;
  }

  validMoves.sort(
    (a, b) => centerProximity(b.r, b.c, size) - centerProximity(a.r, a.c, size)
  );
  return validMoves[0];
}

function rankMovesFast(
  fb: FastBoard,
  playerId: number,
  options: {
    pool?: number[];
    useDeepFeatures?: boolean;
    jitter?: number;
    stormWarningRing?: number;
    nearFriendlyChargeRadius?: number;
    availableCharges?: number;
  } = {}
): FastScoredMove[] {
  const s = fb.size;
  const pool = options.pool ?? gatherCandidateIndices(fb, 2);
  if (pool.length === 0) return [];

  const enemyIds = fb.factionIds.filter((id) => id !== playerId);
  const useDeep = options.useDeepFeatures ?? true;
  const jitter = options.jitter ?? 0;

  const compMap = useDeep ? buildFastComponentMap(fb, playerId) : null;
  const oppDist = useDeep
    ? buildFastBorderDistance(fb, (i) => fb.isActive(i, playerId))
    : null;
  const selfDist = useDeep
    ? buildFastBorderDistance(
        fb,
        (i) => fb.isAnyActive(i) && fb.soldier[i] !== playerId
      )
    : null;

  const results: FastScoredMove[] = [];
  const isOpening = fb.activeCounts[playerId] <= 1;

  for (const idx of pool) {
    const r = (idx / s) | 0;
    const c = idx % s;
    let score = 0;
    let capGain = 0;
    let blockValue = 0;
    let isForcing = false;

    const friendly8 = fb.count8Active(idx, playerId);
    const friendly4 = fb.count4Active(idx, playerId);

    // 1. Immediate Capture
    if (friendly8 >= 2) {
      const cap = fb.simulateMove(playerId, idx);
      if (cap.captured > 0 || cap.liberated > 0) {
        capGain = cap.captured + cap.liberated;
        score += cap.captured * 2500 + cap.liberated * 2250 + cap.locked * 20;
        isForcing = true;
      }
    }

    // 2. Urgent Block against Enemy Capture (inline, zero-GC!)
    for (const eid of enemyIds) {
      if (fb.count8Active(idx, eid) >= 2) {
        const cap = fb.simulateMove(eid, idx);
        const gain = cap.captured * 2100 + cap.liberated * 1850 + cap.locked * 16;
        if (gain > blockValue) {
          blockValue = gain;
        }
      }
    }
    if (blockValue > 0) {
      score += blockValue;
      isForcing = true;
    }

    // 3. Direct suicide-trap avoidance
    let maxSingleEnemy4 = 0;
    let anyEnemy8 = 0;
    let anyEnemyDiag = 0;
    for (const eid of enemyIds) {
      const e4 = fb.count4Active(idx, eid);
      if (e4 > maxSingleEnemy4) maxSingleEnemy4 = e4;
      anyEnemy8 += fb.count8Active(idx, eid);
    }
    for (const d of DIRS_DIAG) {
      const nr = r + d.r;
      const nc = c + d.c;
      if (nr >= 0 && nr < s && nc >= 0 && nc < s) {
        const ni = nr * s + nc;
        if (fb.isAnyActive(ni) && fb.soldier[ni] !== playerId) anyEnemyDiag += 1;
      }
    }

    if (maxSingleEnemy4 >= 4 && capGain === 0) {
      score -= 1300;
    } else if (maxSingleEnemy4 === 3 && capGain === 0 && blockValue === 0) {
      score -= 520;
    }

    // 3b. O(1) Atari Pressure & 1-Liberty Rescue (works at EVERY search depth 1..6)
    let selfEmpty4 = 0;
    if (r > 0 && fb.isValidEmpty(idx - s)) selfEmpty4 += 1;
    if (r + 1 < s && fb.isValidEmpty(idx + s)) selfEmpty4 += 1;
    if (c > 0 && fb.isValidEmpty(idx - 1)) selfEmpty4 += 1;
    if (c + 1 < s && fb.isValidEmpty(idx + 1)) selfEmpty4 += 1;

    const checkNeighborAtari = (nr: number, nc: number) => {
      if (nr < 0 || nr >= s || nc < 0 || nc >= s) return;
      const ni = nr * s + nc;
      const nsv = fb.soldier[ni];
      if (nsv === 0 || nsv >= 16 || fb.capturedBy[ni] !== 0) return;
      let nLibs = 0;
      if (nr > 0 && fb.isValidEmpty(ni - s)) nLibs += 1;
      if (nr + 1 < s && fb.isValidEmpty(ni + s)) nLibs += 1;
      if (nc > 0 && fb.isValidEmpty(ni - 1)) nLibs += 1;
      if (nc + 1 < s && fb.isValidEmpty(ni + 1)) nLibs += 1;

      if (nsv === playerId) {
        // Rescue a friendly soldier down to its last 1-2 liberties (avoid blind self-atari)
        if (nLibs === 1 && (selfEmpty4 >= 2 || maxSingleEnemy4 <= 2)) {
          score += 135;
          isForcing = true;
        } else if (nLibs === 2 && maxSingleEnemy4 <= 2) {
          score += 36;
        }
      } else {
        // Put an enemy soldier into atari (2 -> 1 liberty) or tighten from 3 -> 2
        if (nLibs === 2) {
          score += 120;
          isForcing = true;
        } else if (nLibs === 3) {
          score += 26;
        }
      }
    };
    checkNeighborAtari(r - 1, c);
    checkNeighborAtari(r + 1, c);
    checkNeighborAtari(r, c - 1);
    checkNeighborAtari(r, c + 1);

    // Opening discipline: diagonal contact vs isolated opponent beats passive orthogonal contact
    if (isOpening && anyEnemyDiag >= 1 && maxSingleEnemy4 === 0) {
      score += 48;
    }

    // 4. Bridging distinct friendly components + Diagonal Mesh Wall Geometry
    if (compMap) {
      const seenComp = new Set<number>();
      for (const d of DIRS_8) {
        const nr = r + d.r;
        const nc = c + d.c;
        if (nr >= 0 && nr < s && nc >= 0 && nc < s) {
          const cid = compMap[nr * s + nc];
          if (cid > 0) seenComp.add(cid);
        }
      }
      if (seenComp.size >= 2) {
        score += (seenComp.size - 1) * 72;
        if (anyEnemy8 > 0) isForcing = true;
      }
    }

    let friendlyDiag = 0;
    for (const d of DIRS_DIAG) {
      const nr = r + d.r;
      const nc = c + d.c;
      if (nr >= 0 && nr < s && nc >= 0 && nc < s && fb.isActive(nr * s + nc, playerId)) {
        friendlyDiag += 1;
      }
    }

    if (friendlyDiag >= 1 && anyEnemy8 >= 1) {
      score += 42 + Math.min(friendlyDiag, 2) * 16;
    } else if (friendly8 === 1) {
      score += 20;
    } else if (friendly8 === 2) {
      score += 26;
    } else if (friendly8 >= 3) {
      score += 8;
    }

    // Penalize wasteful orthogonal clumping
    if (friendly4 >= 2 && capGain === 0 && blockValue === 0) {
      score -= 26 * (friendly4 - 1);
    }

    // 5. Knight's Jump Pincer & Diagonal Wall Cut Pressure
    let knightCutBonus = 0;
    for (const k of KNIGHT_MOVES) {
      const kr = r + k.r;
      const kc = c + k.c;
      if (kr >= 0 && kr < s && kc >= 0 && kc < s) {
        const kIdx = kr * s + kc;
        if (fb.isActive(kIdx, playerId)) {
          if (anyEnemy8 > 0) knightCutBonus += 18;
        } else if (fb.isAnyActive(kIdx)) {
          knightCutBonus += 11;
        }
      }
    }
    score += Math.min(54, knightCutBonus);

    // 6. Funnel Choke (Offense) & Breakout Escape (Defense) via Border Distance
    if (oppDist && selfDist) {
      const oDist = oppDist[idx];
      if (oDist < 900 && oDist >= 3) {
        let deeperEnemies = 0;
        let lowEscapeExits = 0;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr < 0 || nr >= s || nc < 0 || nc >= s) continue;
            const ni = nr * s + nc;
            if (
              fb.isAnyActive(ni) &&
              fb.soldier[ni] !== playerId &&
              oppDist[ni] > oDist &&
              oppDist[ni] < 900
            ) {
              deeperEnemies += 1;
            }
          }
        }
        if (deeperEnemies > 0) {
          for (const d of DIRS_4) {
            const nr = r + d.r;
            const nc = c + d.c;
            if (nr >= 0 && nr < s && nc >= 0 && nc < s) {
              const ni = nr * s + nc;
              if (fb.isValidEmpty(ni) && oppDist[ni] < oDist) lowEscapeExits += 1;
            }
          }
          score += Math.min(5, deeperEnemies) * (lowEscapeExits <= 1 ? 105 : 44);
          if (lowEscapeExits <= 1) isForcing = true;
        }
      }

      const sDist = selfDist[idx];
      if (sDist < 900 && sDist >= 3) {
        let trappedAllies = 0;
        let escapeGates = 0;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr < 0 || nr >= s || nc < 0 || nc >= s) continue;
            const ni = nr * s + nc;
            if (fb.isActive(ni, playerId) && selfDist[ni] > sDist && selfDist[ni] < 900) {
              trappedAllies += 1;
            }
          }
        }
        if (trappedAllies > 0) {
          for (const d of DIRS_4) {
            const nr = r + d.r;
            const nc = c + d.c;
            if (nr >= 0 && nr < s && nc >= 0 && nc < s) {
              const ni = nr * s + nc;
              if (fb.isValidEmpty(ni) && selfDist[ni] < sDist) escapeGates += 1;
            }
          }
          if (escapeGates >= 1) {
            score += Math.min(5, trappedAllies) * (escapeGates === 1 ? 118 : 48);
            if (escapeGates === 1) isForcing = true;
          }
        }
      }
    }

    // 7. Storm Warning Ring avoidance (Battle Royale)
    if (options.stormWarningRing !== undefined && options.stormWarningRing >= 0) {
      const wr = options.stormWarningRing;
      if ((r <= wr || r >= s - 1 - wr || c <= wr || c >= s - 1 - wr) && capGain === 0) {
        score -= 260;
      }
    }

    // 8. Real-Time Charge Conservation
    if (
      options.availableCharges !== undefined &&
      options.nearFriendlyChargeRadius !== undefined &&
      fb.activeCounts[playerId] > 0 &&
      friendly8 === 0
    ) {
      let withinRadius = false;
      const rad = options.nearFriendlyChargeRadius;
      const rMin = Math.max(0, r - rad);
      const rMax = Math.min(s - 1, r + rad);
      const cMin = Math.max(0, c - rad);
      const cMax = Math.min(s - 1, c + rad);
      for (let nr = rMin; nr <= rMax && !withinRadius; nr++) {
        for (let nc = cMin; nc <= cMax; nc++) {
          if (fb.isActive(nr * s + nc, playerId)) {
            withinRadius = true;
            break;
          }
        }
      }
      if (!withinRadius) {
        if (options.availableCharges < 2) continue;
        if (capGain === 0 && blockValue === 0) score -= 140;
      }
    }

    // 9. Local enemy encirclement & center bias
    let combatTouch = 0;
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= s || nc < 0 || nc >= s) continue;
        const ni = nr * s + nc;
        if (fb.isAnyActive(ni) && fb.soldier[ni] !== playerId) {
          const cheb = Math.max(Math.abs(dr), Math.abs(dc));
          const man = Math.abs(dr) + Math.abs(dc);
          combatTouch += cheb === 1 ? (man === 2 ? 20 : 10) : 6;
        }
      }
    }
    score += combatTouch;
    score += centerProximity(r, c, s) * 16;
    if (jitter > 0) score += Math.random() * jitter;

    results.push({ idx, score, capGain, blockValue, isForcing });
  }

  results.sort((a, b) => b.score - a.score);
  return results;
}

/**
 * Counts 1-move capture threats & active bounding-box tight liberties.
 */
function scanFastThreatsAndLiberties(
  fb: FastBoard,
  focusPool: number[],
  aiId: number,
  oppId: number
): {
  aiThreatCount: number;
  aiMaxCap: number;
  oppThreatCount: number;
  oppMaxCap: number;
  libertyEdge: number;
} {
  let aiThreatCount = 0;
  let aiMaxCap = 0;
  let oppThreatCount = 0;
  let oppMaxCap = 0;

  for (const idx of focusPool) {
    if (!fb.isValidEmpty(idx)) continue;
    if (fb.count8Active(idx, aiId) >= 2) {
      const sim = fb.simulateMove(aiId, idx);
      const gain = sim.captured + sim.liberated;
      if (gain > 0) {
        aiThreatCount += 1;
        if (gain > aiMaxCap) aiMaxCap = gain;
      }
    }
    if (fb.count8Active(idx, oppId) >= 2) {
      const sim = fb.simulateMove(oppId, idx);
      const gain = sim.captured + sim.liberated;
      if (gain > 0) {
        oppThreatCount += 1;
        if (gain > oppMaxCap) oppMaxCap = gain;
      }
    }
  }

  const s = fb.size;
  let libertyEdge = 0;
  if (fb.hasAnyActive()) {
    for (let r = fb.actMinR; r <= fb.actMaxR; r++) {
      const rowOff = r * s;
      for (let c = fb.actMinC; c <= fb.actMaxC; c++) {
        const i = rowOff + c;
        const sv = fb.soldier[i];
        if (sv === 0 || sv >= 16 || fb.capturedBy[i] !== 0) continue;
        let libs = 0;
        if (r > 0 && fb.isValidEmpty(i - s)) libs += 1;
        if (r + 1 < s && fb.isValidEmpty(i + s)) libs += 1;
        if (c > 0 && fb.isValidEmpty(i - 1)) libs += 1;
        if (c + 1 < s && fb.isValidEmpty(i + 1)) libs += 1;

        if (sv === aiId) {
          if (libs === 1) libertyEdge -= 95;
          else if (libs === 2) libertyEdge -= 24;
        } else {
          if (libs === 1) libertyEdge += 100;
          else if (libs === 2) libertyEdge += 26;
        }
      }
    }
  }

  libertyEdge = Math.max(-650, Math.min(650, libertyEdge));
  return { aiThreatCount, aiMaxCap, oppThreatCount, oppMaxCap, libertyEdge };
}

/**
 * Evaluates a `FastBoard` leaf from the perspective of `sideToMove` vs `otherId`,
 * incorporating exact captures, double-threat forks, wide-ring detour encirclement pressure,
 * and tight liberties — strictly hierarchy-scaled so positional pressure NEVER outweighs a real capture!
 */
function evaluateFastLeaf(
  fb: FastBoard,
  sideToMove: number,
  otherId: number,
  focusPool: number[]
): number {
  const scoreDiff = fb.scores[sideToMove] - fb.scores[otherId];
  const activeDiff = fb.activeCounts[sideToMove] - fb.activeCounts[otherId];

  const {
    aiThreatCount,
    aiMaxCap,
    oppThreatCount,
    oppMaxCap,
    libertyEdge,
  } = scanFastThreatsAndLiberties(fb, focusPool, sideToMove, otherId);

  // Wide-ring enclosure & escape awareness (strictly bounded below real capture value!)
  const oppEnc = fb.analyzeEnclosure(sideToMove, otherId);
  const selfEnc = fb.analyzeEnclosure(otherId, sideToMove);
  const rawEnclosure =
    (oppEnc.detourPressure * 0.45 - selfEnc.detourPressure * 0.52) +
    (oppEnc.trappedCount * 35 - selfEnc.trappedCount * 45);
  const enclosureBalance = Math.max(-1200, Math.min(1200, rawEnclosure));

  // Side to move can immediately cash in its best 1-move capture (unless opponent holds an unstoppable double fork!)
  const nextCapBonus = aiMaxCap * 2600 + (aiThreatCount >= 2 ? 900 : 0);
  const oppForkPenalty =
    oppThreatCount >= 2 ? oppMaxCap * 2900 + 600 : oppMaxCap * 420;

  return (
    scoreDiff * 5000 +
    activeDiff * 90 +
    nextCapBonus -
    oppForkPenalty +
    enclosureBalance +
    libertyEdge
  );
}

/**
 * Enhances root candidate ordering with 1-ply Fork Creation, Pre-Emptive Fork Prevention,
 * and Wide-Ring Enclosure/Breakout delta detection so deep Negamax never misses a killer move!
 */
function enrichRootCandidatesTactically(
  rootFb: FastBoard,
  candidates: FastScoredMove[],
  aiId: number,
  oppId: number,
  rootHotspots: number[],
  oppTopIndices: number[] = []
): void {
  const scratch = rootFb.clone();
  const baseOppEnc = rootFb.analyzeEnclosure(aiId, oppId);
  const baseSelfEnc = rootFb.analyzeEnclosure(oppId, aiId);

  // Build evaluation set: AI's top 28 candidates PLUS opponent's top 12 offensive moves
  // (catches sneaky cross-front forks on huge 39x39 boards!)
  const candByIdx = new Map<number, FastScoredMove>();
  for (const c of candidates) candByIdx.set(c.idx, c);
  const toInspect: FastScoredMove[] = [];
  const inspectedSet = new Set<number>();
  const limit = Math.min(28, candidates.length);
  for (let i = 0; i < limit; i++) {
    toInspect.push(candidates[i]);
    inspectedSet.add(candidates[i].idx);
  }
  for (const oIdx of oppTopIndices.slice(0, 12)) {
    if (!inspectedSet.has(oIdx)) {
      const existing = candByIdx.get(oIdx);
      if (existing) {
        toInspect.push(existing);
        inspectedSet.add(oIdx);
      }
    }
  }

  for (let i = 0; i < toInspect.length; i++) {
    const cand = toInspect[i];
    const localPool = gatherLocalIndices(rootFb, [cand.idx], 4, rootHotspots);

    // A. Simulate AI playing `cand.idx` -> check Fork creation & wide-ring enclosure/breakout delta
    scratch.copyFrom(rootFb);
    const aiCap = scratch.playMoveInPlace(aiId, cand.idx);

    let aiThreats = 0;
    let aiMaxCap = 0;
    let oppImmediateCounter = 0;
    for (const pIdx of localPool) {
      if (!scratch.isValidEmpty(pIdx)) continue;
      if (scratch.count8Active(pIdx, aiId) >= 2) {
        const s = scratch.simulateMove(aiId, pIdx);
        const g = s.captured + s.liberated;
        if (g > 0) {
          aiThreats += 1;
          if (g > aiMaxCap) aiMaxCap = g;
        }
      }
      if (scratch.count8Active(pIdx, oppId) >= 2) {
        const s = scratch.simulateMove(oppId, pIdx);
        const g = s.captured + s.liberated;
        if (g > oppImmediateCounter) oppImmediateCounter = g;
      }
    }

    if (aiThreats >= 2 && oppImmediateCounter <= aiCap.captured + aiCap.liberated) {
      cand.score += 1550 + aiMaxCap * 420;
      cand.isForcing = true;
    } else if (aiThreats === 1 && oppImmediateCounter === 0) {
      cand.score += 180 + aiMaxCap * 85;
    }

    if (oppImmediateCounter > aiCap.captured + aiCap.liberated) {
      cand.score -= oppImmediateCounter * 1250;
    }

    // Wide-ring enclosure & breakout gain (capped cleanly below direct capture / fork priority)
    const nextOppEnc = scratch.analyzeEnclosure(aiId, oppId);
    const nextSelfEnc = scratch.analyzeEnclosure(oppId, aiId);
    const rawEncGain =
      (nextOppEnc.detourPressure - baseOppEnc.detourPressure) * 0.9 +
      (baseSelfEnc.detourPressure - nextSelfEnc.detourPressure) * 1.15;
    const encGain = Math.max(-550, Math.min(550, rawEncGain));
    cand.score += encGain;
    if (encGain >= 140) cand.isForcing = true;

    // B. Pre-Emptive Fork Block: Would Opponent playing `cand.idx` create >= 2 unstoppable threats?
    scratch.copyFrom(rootFb);
    scratch.playMoveInPlace(oppId, cand.idx);
    let oppForkThreats = 0;
    let oppForkMax = 0;
    for (const pIdx of localPool) {
      if (!scratch.isValidEmpty(pIdx)) continue;
      if (scratch.count8Active(pIdx, oppId) >= 2) {
        const s = scratch.simulateMove(oppId, pIdx);
        const g = s.captured + s.liberated;
        if (g > 0) {
          oppForkThreats += 1;
          if (g > oppForkMax) oppForkMax = g;
        }
      }
    }
    if (oppForkThreats >= 2) {
      cand.score += 1350 + oppForkMax * 350;
      cand.isForcing = true;
      if (!rootHotspots.includes(cand.idx)) {
        rootHotspots.push(cand.idx);
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
}

/**
 * Deep Iterative-Deepening Alpha-Beta Negamax with Zobrist Transposition Table,
 * Principal Variation move ordering, wide-ring detour evaluation, and Threat-Space extensions.
 */
function pickNegamaxBestMove(
  state: GameState,
  player: Player,
  maxDepth: number,
  timeBudgetMs: number,
  excludeSet?: Set<number>,
  extraOptions?: {
    stormWarningRing?: number;
    availableCharges?: number;
  }
): Coord | null {
  const rootFb = FastBoard.fromGrid(state.grid, state.factions);
  const aiId = PLAYER_TO_ID[player];
  const size = rootFb.size;

  if (!rootFb.hasAnyActive()) {
    const mid = Math.floor(size / 2);
    return { r: mid, c: mid };
  }

  const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const rankedRoot = rankMovesFast(rootFb, aiId, {
    useDeepFeatures: true,
    jitter: 0.01,
    stormWarningRing: extraOptions?.stormWarningRing,
    nearFriendlyChargeRadius: state.mode === 'realtime' ? 3 : undefined,
    availableCharges: extraOptions?.availableCharges,
    pool: gatherCandidateIndices(rootFb, 2, excludeSet),
  });
  if (rankedRoot.length === 0) return null;

  // Choose primary adversary (strongest active rival in N-player, or opponent in 1v1)
  let primaryOppId = rootFb.factionIds.find((id) => id !== aiId) ?? PLAYER_TO_ID[opponentOf(player)];
  if (rootFb.factionIds.length > 2) {
    let bestOppScore = -1;
    for (const fid of rootFb.factionIds) {
      if (fid === aiId) continue;
      if (rootFb.activeCounts[fid] > 0 && rootFb.scores[fid] + rootFb.activeCounts[fid] > bestOppScore) {
        bestOppScore = rootFb.scores[fid] + rootFb.activeCounts[fid];
        primaryOppId = fid;
      }
    }
  }

  const rootOppRanked = rankMovesFast(rootFb, primaryOppId, { useDeepFeatures: false });
  const hotspotSet = new Set<number>();
  for (const c of rankedRoot.slice(0, 8)) hotspotSet.add(c.idx);
  for (const c of rootOppRanked.slice(0, 8)) hotspotSet.add(c.idx);
  // Always keep every live 1-move capture or urgent block anywhere on the board in focusPool!
  for (const c of rankedRoot) {
    if (c.capGain > 0 || c.blockValue > 0) hotspotSet.add(c.idx);
  }
  for (const c of rootOppRanked) {
    if (c.capGain > 0 || c.blockValue > 0) hotspotSet.add(c.idx);
  }
  const rootHotspots = Array.from(hotspotSet);

  // Enrich top 28 candidates + opponent top 12 offensive threats with Fork Creation,
  // Pre-Emptive Cross-Front Fork Prevention & Wide-Ring Breakout Delta
  enrichRootCandidatesTactically(
    rootFb,
    rankedRoot,
    aiId,
    primaryOppId,
    rootHotspots,
    rootOppRanked.slice(0, 12).map((c) => c.idx)
  );

  const rootBeamWidth = Math.min(size >= 25 ? 12 : 14, rankedRoot.length);
  const rootCandidates = rankedRoot.slice(0, rootBeamWidth);

  const seenRoot = new Set(rootCandidates.map((m) => m.idx));
  for (const extra of rankedRoot) {
    if (!seenRoot.has(extra.idx) && (extra.isForcing || extra.blockValue > 0)) {
      rootCandidates.push(extra);
      seenRoot.add(extra.idx);
      if (rootCandidates.length >= rootBeamWidth + 4) break;
    }
  }

  const stackCap = maxDepth + 4;
  const fbStack: FastBoard[] = Array.from(
    { length: stackCap },
    () => new FastBoard(size, rootFb.factionIds)
  );

  const gen = nextTtGeneration();
  let timedOut = false;
  let allowTimeout = false;
  let currentTargetDepth = 2;
  let globalBestIdx = rootCandidates[0].idx;
  let globalBestScore = -Infinity;
  let killerIdx = new Int32Array(stackCap).fill(-1);
  let nodeCounter = 0;

  const negamax = (
    depth: number,
    ply: number,
    turnId: number,
    otherId: number,
    alpha: number,
    beta: number,
    anchors: number[]
  ): number => {
    nodeCounter += 1;
    if (allowTimeout && (nodeCounter & 31) === 0) {
      const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startMs;
      if (elapsed > timeBudgetMs) {
        timedOut = true;
        return alpha;
      }
    }

    const fb = fbStack[ply];
    const origAlpha = alpha;

    // 1. Zobrist Transposition Table lookup
    const keyLo = (fb.hashLo ^ Math.imul(turnId, 0x9e3779b9)) >>> 0;
    const keyHi = (fb.hashHi ^ Math.imul(otherId, 0x85ebca6b)) >>> 0;
    const ttSlot = keyLo & TT_MASK;
    let ttMove = -1;
    if (
      ttGen[ttSlot] === gen &&
      ttKeyLo[ttSlot] === keyLo &&
      ttKeyHi[ttSlot] === keyHi
    ) {
      ttMove = ttBestMove[ttSlot];
      if (ttDepth[ttSlot] >= depth) {
        const fl = ttFlag[ttSlot];
        const sc = ttScore[ttSlot];
        if (fl === TT_EXACT) return sc;
        if (fl === TT_LOWER && sc > alpha) alpha = sc;
        else if (fl === TT_UPPER && sc < beta) beta = sc;
        if (alpha >= beta) return sc;
      }
    }

    const focusPool = gatherLocalIndices(fb, anchors, depth <= 1 ? 3 : 4, rootHotspots);
    if (depth <= 0 || ply >= stackCap - 1 || focusPool.length === 0) {
      return evaluateFastLeaf(fb, turnId, otherId, focusPool);
    }

    const ranked = rankMovesFast(fb, turnId, {
      pool: focusPool,
      useDeepFeatures: depth >= 3,
      jitter: 0,
    });
    if (ranked.length === 0) {
      return evaluateFastLeaf(fb, turnId, otherId, focusPool);
    }

    // Move ordering: TT Best Move first, then Killer Move
    const kill = killerIdx[ply];
    if (kill >= 0 && kill !== ttMove) {
      const kPos = ranked.findIndex((m) => m.idx === kill);
      if (kPos > 0) {
        const [kItem] = ranked.splice(kPos, 1);
        ranked.unshift(kItem);
      }
    }
    if (ttMove >= 0) {
      const tPos = ranked.findIndex((m) => m.idx === ttMove);
      if (tPos > 0) {
        const [tItem] = ranked.splice(tPos, 1);
        ranked.unshift(tItem);
      }
    }

    const width =
      depth >= 4
        ? Math.min(8, ranked.length)
        : depth === 3
          ? Math.min(7, ranked.length)
          : depth === 2
            ? Math.min(7, ranked.length)
            : Math.min(6, ranked.length);

    let bestVal = -Infinity;
    let bestMoveHere = ranked[0].idx;
    const nextFb = fbStack[ply + 1];

    for (let i = 0; i < width; i++) {
      const m = ranked[i];
      nextFb.copyFrom(fb);
      nextFb.playMoveInPlace(turnId, m.idx);

      const nextAnchors =
        anchors.length >= 2 ? [anchors[anchors.length - 1], m.idx] : [...anchors, m.idx];

      // Bounded tactical quiescence extension: extend AT MOST 1 ply past currentTargetDepth
      // and ONLY on actual captures or capture-blocks (prevents runaway exponential blowup!)
      const isTacticalCapture = m.capGain > 0 || m.blockValue > 0;
      const ext = depth === 1 && isTacticalCapture && ply < currentTargetDepth ? 1 : 0;

      const score = -negamax(
        depth - 1 + ext,
        ply + 1,
        otherId,
        turnId,
        -beta,
        -alpha,
        nextAnchors
      );

      if (timedOut) return bestVal === -Infinity ? alpha : bestVal;

      if (score > bestVal) {
        bestVal = score;
        bestMoveHere = m.idx;
      }
      if (score > alpha) {
        alpha = score;
        if (alpha >= beta) {
          killerIdx[ply] = m.idx;
          break;
        }
      }
    }

    // Store result in Transposition Table
    if (!timedOut) {
      ttGen[ttSlot] = gen;
      ttKeyLo[ttSlot] = keyLo;
      ttKeyHi[ttSlot] = keyHi;
      ttDepth[ttSlot] = depth;
      ttScore[ttSlot] = bestVal;
      ttBestMove[ttSlot] = bestMoveHere;
      ttFlag[ttSlot] =
        bestVal <= origAlpha ? TT_UPPER : bestVal >= beta ? TT_LOWER : TT_EXACT;
    }

    return bestVal;
  };

  // Iterative Deepening from Depth 2 up to maxDepth (e.g., 4..6)
  for (let targetDepth = Math.min(2, maxDepth); targetDepth <= maxDepth; targetDepth++) {
    currentTargetDepth = targetDepth;
    allowTimeout = targetDepth > 2;
    killerIdx = new Int32Array(stackCap).fill(-1);
    let iterBestIdx = rootCandidates[0].idx;
    let iterBestScore = -Infinity;
    let alpha = -Infinity;
    const beta = Infinity;

    for (let i = 0; i < rootCandidates.length; i++) {
      const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startMs;
      if (targetDepth > 2 && elapsed > timeBudgetMs) {
        timedOut = true;
        break;
      }

      const cand = rootCandidates[i];
      const nextFb = fbStack[1];
      nextFb.copyFrom(rootFb);
      nextFb.playMoveInPlace(aiId, cand.idx);

      const val = -negamax(
        targetDepth - 1,
        1,
        primaryOppId,
        aiId,
        -beta,
        -alpha,
        [cand.idx]
      );

      if (timedOut) break;

      const totalVal = val + Math.max(-25, Math.min(25, cand.score * 0.008));
      if (totalVal > iterBestScore) {
        iterBestScore = totalVal;
        iterBestIdx = cand.idx;
      }
      if (val > alpha) {
        alpha = val;
      }
    }

    if (!timedOut) {
      globalBestIdx = iterBestIdx;
      globalBestScore = iterBestScore;

      // Principal Variation promotion for next deeper iteration
      const pvPos = rootCandidates.findIndex((c) => c.idx === iterBestIdx);
      if (pvPos > 0) {
        const [pv] = rootCandidates.splice(pvPos, 1);
        rootCandidates.unshift(pv);
      }
    } else {
      break;
    }
  }

  if (state.consecutivePasses >= 1 && globalBestScore < -400 && state.mode !== 'realtime') {
    return null;
  }

  return {
    r: (globalBestIdx / size) | 0,
    c: globalBestIdx % size,
  };
}

function getEffectiveDifficulty(state: GameState): AIDifficulty {
  if (state.mode === 'royale' || state.mode === 'realtime') {
    return state.aiDifficulty;
  }
  if (state.mode === 'pvp') return 'tactical';
  return state.mode;
}

/**
 * Computes an AI move for any mode (Easy, Tactical, Advanced, Insane, Battle Royale, Real-Time).
 */
export function computeAIMove(state: GameState, options: AIOptions = {}): Coord | null {
  if (state.gameOver) return null;

  const player = options.playerOverride ?? state.activePlayer;
  const difficulty = getEffectiveDifficulty(state);
  const size = state.size;

  const excludeSet = options.excludeCoords
    ? new Set(options.excludeCoords.map((c) => c.r * size + c.c))
    : undefined;

  if (options.pendingDrops && options.pendingDrops.length > 0) {
    const s = excludeSet ?? new Set<number>();
    for (const d of options.pendingDrops) {
      s.add(d.coord.r * size + d.coord.c);
    }
    return computeAIMoveWithDrops(state, player, difficulty, s, options);
  }

  if (difficulty === 'easy') {
    return pickEasyMove(state, player, excludeSet);
  }

  if (difficulty === 'tactical') {
    const fb = FastBoard.fromGrid(state.grid, state.factions);
    const aiId = PLAYER_TO_ID[player];
    if (!fb.hasAnyActive()) {
      const mid = Math.floor(size / 2);
      return { r: mid, c: mid };
    }
    const ranked = rankMovesFast(fb, aiId, {
      pool: gatherCandidateIndices(fb, 2, excludeSet),
      useDeepFeatures: false,
      jitter: 1.4,
    });
    if (ranked.length === 0) return null;
    if (state.consecutivePasses >= 1 && ranked[0].score < -100) return null;
    return { r: (ranked[0].idx / size) | 0, c: ranked[0].idx % size };
  }

  const stormStatus =
    state.mode === 'royale'
      ? getRoyaleStormStatus(size, state.factions.length, state.moveCount, state.stormRing)
      : null;
  const stormWarningRing = stormStatus?.warningActive ? state.stormRing : undefined;

  if (difficulty === 'advanced') {
    const maxDepth = state.factions.length > 2 ? 3 : 4;
    const budget = state.factions.length > 2 ? 60 : 120;
    return pickNegamaxBestMove(state, player, maxDepth, budget, excludeSet, {
      stormWarningRing,
      availableCharges: options.availableCharges,
    });
  }

  // Insane (Warlord): Iterative Deepening up to Depth 6 + Zobrist TT + Wide-Ring Detour + Fork Solver
  const maxDepth = state.factions.length > 2 ? 4 : 6;
  const budget = state.factions.length > 2 ? 95 : 280;
  return pickNegamaxBestMove(state, player, maxDepth, budget, excludeSet, {
    stormWarningRing,
    availableCharges: options.availableCharges,
  });
}

function computeAIMoveWithDrops(
  state: GameState,
  player: Player,
  difficulty: AIDifficulty,
  excludeSet: Set<number>,
  options: AIOptions
): Coord | null {
  const projectedGrid: CellState[][] = state.grid.map((row) =>
    row.map((cell) => ({ ...cell }))
  );
  for (const drop of options.pendingDrops ?? []) {
    if (drop.player !== player && isValidPlacement(projectedGrid[drop.coord.r][drop.coord.c])) {
      projectedGrid[drop.coord.r][drop.coord.c].soldier = drop.player;
    }
  }
  const projectedState: GameState = {
    ...state,
    grid: projectedGrid,
  };

  if (difficulty === 'easy') {
    return pickEasyMove(projectedState, player, excludeSet);
  }

  const maxDepth = difficulty === 'insane' ? 4 : 2;
  const budget = difficulty === 'insane' ? 65 : 35;
  return pickNegamaxBestMove(projectedState, player, maxDepth, budget, excludeSet, {
    availableCharges: options.availableCharges,
  });
}

export { ID_TO_PLAYER };
