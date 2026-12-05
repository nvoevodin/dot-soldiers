import {
  FastBoard,
  ID_TO_PLAYER,
  PLAYER_TO_ID,
} from './fastBoard';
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

function hasAnyActiveOnFastBoard(fb: FastBoard): boolean {
  for (let i = 0; i < fb.total; i++) {
    if (fb.isAnyActive(i)) return true;
  }
  return false;
}

/**
 * Shortest 4-way distance from outer edges without crossing active blocking walls.
 */
function buildFastBorderDistance(
  fb: FastBoard,
  isBlockerFn: (idx: number) => boolean
): Int16Array {
  const s = fb.size;
  const dist = new Int16Array(fb.total);
  dist.fill(999);
  const q = new Int32Array(fb.total);
  let head = 0;
  let tail = 0;

  const tryPush = (i: number, d: number) => {
    if (dist[i] <= d || isBlockerFn(i)) return;
    dist[i] = d;
    q[tail++] = i;
  };

  for (let i = 0; i < s; i++) {
    tryPush(i, 0);
    tryPush((s - 1) * s + i, 0);
    tryPush(i * s, 0);
    tryPush(i * s + (s - 1), 0);
  }

  while (head < tail) {
    const cur = q[head++];
    const nd = dist[cur] + 1;
    const r = (cur / s) | 0;
    const c = cur % s;
    if (r > 0) tryPush(cur - s, nd);
    if (r + 1 < s) tryPush(cur + s, nd);
    if (c > 0) tryPush(cur - 1, nd);
    if (c + 1 < s) tryPush(cur + 1, nd);
  }

  return dist;
}

function buildFastComponentMap(fb: FastBoard, playerId: number): Int32Array {
  const s = fb.size;
  const map = new Int32Array(fb.total);
  const q = new Int32Array(fb.total);
  let nextId = 1;

  for (let i = 0; i < fb.total; i++) {
    if (!fb.isActive(i, playerId) || map[i] !== 0) continue;
    const id = nextId++;
    let head = 0;
    let tail = 0;
    map[i] = id;
    q[tail++] = i;
    while (head < tail) {
      const cur = q[head++];
      const r = (cur / s) | 0;
      const c = cur % s;
      for (const d of DIRS_8) {
        const nr = r + d.r;
        const nc = c + d.c;
        if (nr < 0 || nr >= s || nc < 0 || nc >= s) continue;
        const ni = nr * s + nc;
        if (map[ni] !== 0 || !fb.isActive(ni, playerId)) continue;
        map[ni] = id;
        q[tail++] = ni;
      }
    }
  }
  return map;
}

function gatherCandidateIndices(
  fb: FastBoard,
  radius = 2,
  excludeSet?: Set<number>
): number[] {
  const s = fb.size;
  const out: number[] = [];

  if (fb.total <= 121) {
    for (let i = 0; i < fb.total; i++) {
      if (fb.isValidEmpty(i) && (!excludeSet || !excludeSet.has(i))) {
        out.push(i);
      }
    }
    return out;
  }

  for (let r = 0; r < s; r++) {
    for (let c = 0; c < s; c++) {
      const idx = r * s + c;
      if (!fb.isValidEmpty(idx) || (excludeSet && excludeSet.has(idx))) continue;
      let near = false;
      const rMin = Math.max(0, r - radius);
      const rMax = Math.min(s - 1, r + radius);
      const cMin = Math.max(0, c - radius);
      const cMax = Math.min(s - 1, c + radius);
      for (let nr = rMin; nr <= rMax && !near; nr++) {
        const off = nr * s;
        for (let nc = cMin; nc <= cMax; nc++) {
          if (fb.soldier[off + nc] >= 1 && fb.soldier[off + nc] <= 6) {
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
      if (fb.isValidEmpty(i) && (!excludeSet || !excludeSet.has(i))) {
        out.push(i);
      }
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
  const seen = new Set<number>();
  const out: number[] = [];

  const tryAdd = (r: number, c: number) => {
    if (r < 0 || r >= s || c < 0 || c >= s) return;
    const i = r * s + c;
    if (seen.has(i) || !fb.isValidEmpty(i) || (excludeSet && excludeSet.has(i))) return;
    seen.add(i);
    out.push(i);
  };

  for (const a of anchorIndices) {
    const ar = (a / s) | 0;
    const ac = a % s;
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        tryAdd(ar + dr, ac + dc);
      }
    }
  }

  for (const e of extraIndices) {
    if (!seen.has(e) && fb.isValidEmpty(e) && (!excludeSet || !excludeSet.has(e))) {
      seen.add(e);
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

  // Map enemy 1-move capture threats across ALL enemy factions
  const threatScoreMap = new Int32Array(fb.total);
  for (const idx of pool) {
    for (const eid of enemyIds) {
      if (fb.count8Active(idx, eid) >= 2) {
        const cap = fb.simulateMove(eid, idx);
        const gain = cap.captured * 1900 + cap.liberated * 1650 + cap.locked * 14;
        if (gain > threatScoreMap[idx]) {
          threatScoreMap[idx] = gain;
        }
      }
    }
  }

  const results: FastScoredMove[] = [];

  for (const idx of pool) {
    const r = (idx / s) | 0;
    const c = idx % s;
    let score = 0;
    let capGain = 0;
    let isForcing = false;

    const friendly8 = fb.count8Active(idx, playerId);
    const friendly4 = fb.count4Active(idx, playerId);

    // 1. Immediate Capture
    if (friendly8 >= 2) {
      const cap = fb.simulateMove(playerId, idx);
      if (cap.captured > 0 || cap.liberated > 0) {
        capGain = cap.captured + cap.liberated;
        score += cap.captured * 2200 + cap.liberated * 1950 + cap.locked * 18;
        isForcing = true;
      }
    }

    // 2. Urgent Block against Enemy Capture
    const blockValue = threatScoreMap[idx];
    if (blockValue > 0) {
      score += blockValue;
      isForcing = true;
    }

    // 3. Direct trap avoidance: don't step into a square surrounded by 3-4 adjacent enemy soldiers
    let maxSingleEnemy4 = 0;
    let anyEnemy8 = 0;
    for (const eid of enemyIds) {
      const e4 = fb.count4Active(idx, eid);
      if (e4 > maxSingleEnemy4) maxSingleEnemy4 = e4;
      anyEnemy8 += fb.count8Active(idx, eid);
    }
    if (maxSingleEnemy4 >= 4 && capGain === 0) {
      score -= 1100;
    } else if (maxSingleEnemy4 === 3 && capGain === 0 && blockValue === 0) {
      score -= 420;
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
        score += (seenComp.size - 1) * 58;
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
      score += 36 + Math.min(friendlyDiag, 2) * 14;
    } else if (friendly8 === 1) {
      score += 22;
    } else if (friendly8 === 2) {
      score += 28;
    } else if (friendly8 >= 3) {
      score += 10;
    }

    // Penalize heavy clumping when neither capturing nor blocking
    if (friendly4 >= 2 && capGain === 0 && blockValue === 0) {
      score -= 22 * (friendly4 - 1);
    }

    // 5. Knight's Jump Pincer & Diagonal Wall Cut Pressure against active enemies
    let knightCutBonus = 0;
    for (const k of KNIGHT_MOVES) {
      const kr = r + k.r;
      const kc = c + k.c;
      if (kr >= 0 && kr < s && kc >= 0 && kc < s) {
        const kIdx = kr * s + kc;
        if (fb.isActive(kIdx, playerId)) {
          // Knight leap pairs very strongly near enemy sectors
          if (anyEnemy8 > 0) knightCutBonus += 14;
        } else if (fb.isAnyActive(kIdx)) {
          knightCutBonus += 9;
        }
      }
    }
    score += Math.min(44, knightCutBonus);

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
            if (fb.isAnyActive(ni) && fb.soldier[ni] !== playerId && oppDist[ni] > oDist && oppDist[ni] < 900) {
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
          score += Math.min(4, deeperEnemies) * (lowEscapeExits <= 1 ? 75 : 32);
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
            score += Math.min(4, trappedAllies) * (escapeGates === 1 ? 82 : 34);
            if (escapeGates === 1) isForcing = true;
          }
        }
      }
    }

    // 7. Storm Warning Ring avoidance (Battle Royale)
    if (options.stormWarningRing !== undefined && options.stormWarningRing >= 0) {
      const wr = options.stormWarningRing;
      if ((r <= wr || r >= s - 1 - wr || c <= wr || c >= s - 1 - wr) && capGain === 0) {
        score -= 220;
      }
    }

    // 8. Real-Time Charge Conservation (penalize 2-charge far drops unless huge tactical swing)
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
          combatTouch += cheb === 1 ? (man === 2 ? 18 : 11) : 5;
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
 * Counts 1-move threats and tight 1-liberty / 2-liberty clusters around `focusPool`.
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
  for (let i = 0; i < fb.total; i++) {
    const sv = fb.soldier[i];
    if (sv === 0 || sv >= 16 || fb.capturedBy[i] !== 0) continue;
    const r = (i / s) | 0;
    const c = i % s;
    let libs = 0;
    if (r > 0 && fb.isValidEmpty(i - s)) libs += 1;
    if (r + 1 < s && fb.isValidEmpty(i + s)) libs += 1;
    if (c > 0 && fb.isValidEmpty(i - 1)) libs += 1;
    if (c + 1 < s && fb.isValidEmpty(i + 1)) libs += 1;

    if (sv === aiId) {
      if (libs === 1) libertyEdge -= 125;
      else if (libs === 2) libertyEdge -= 32;
    } else {
      if (libs === 1) libertyEdge += 130;
      else if (libs === 2) libertyEdge += 34;
    }
  }

  return { aiThreatCount, aiMaxCap, oppThreatCount, oppMaxCap, libertyEdge };
}

/**
 * Evaluates a `FastBoard` leaf from the perspective of `sideToMove` vs `otherId`.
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

  // Side to move gets immediate cash-in advantage on 1-move threats, penalized heavily for opponent double forks
  const nextCapBonus = aiMaxCap * 820 + (aiThreatCount >= 2 ? 620 : 0);
  const oppForkPenalty = oppMaxCap * (oppThreatCount >= 2 ? 960 : 280);

  return (
    scoreDiff * 2400 +
    activeDiff * 85 +
    nextCapBonus -
    oppForkPenalty +
    libertyEdge
  );
}

/**
 * Deep iterative-deepening Alpha-Beta Negamax on `FastBoard` (2..4 plies + quiescence threat check).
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

  if (!hasAnyActiveOnFastBoard(rootFb)) {
    const mid = Math.floor(size / 2);
    return { r: mid, c: mid };
  }

  const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const rankedRoot = rankMovesFast(rootFb, aiId, {
    useDeepFeatures: true,
    jitter: 0.05,
    stormWarningRing: extraOptions?.stormWarningRing,
    nearFriendlyChargeRadius: state.mode === 'realtime' ? 3 : undefined,
    availableCharges: extraOptions?.availableCharges,
    pool: gatherCandidateIndices(rootFb, 2, excludeSet),
  });
  if (rankedRoot.length === 0) return null;

  // Choose primary adversary for focused adversarial tree search (nearest active rival in N-player, or Red/Blue in 1v1)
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

  const rootBeamWidth = Math.min(size >= 25 ? 11 : 13, rankedRoot.length);
  const rootCandidates = rankedRoot.slice(0, rootBeamWidth);

  // Also ensure any top opponent immediate capture block or forcing move isn't dropped from beam
  const seenRoot = new Set(rootCandidates.map((m) => m.idx));
  for (const extra of rankedRoot) {
    if (!seenRoot.has(extra.idx) && (extra.isForcing || extra.blockValue > 0)) {
      rootCandidates.push(extra);
      seenRoot.add(extra.idx);
      if (rootCandidates.length >= rootBeamWidth + 3) break;
    }
  }

  // Hotspots used to build local focus pools without whole-board scans inside recursion
  const rootOppRanked = rankMovesFast(rootFb, primaryOppId, { useDeepFeatures: false });
  const rootHotspots = [
    ...rootCandidates.slice(0, 6).map((c) => c.idx),
    ...rootOppRanked.slice(0, 6).map((c) => c.idx),
  ];

  // Pre-allocate scratch FastBoards per depth + forcing capture extension headroom
  const stackCap = maxDepth + 4;
  const fbStack: FastBoard[] = Array.from(
    { length: stackCap },
    () => new FastBoard(size, rootFb.factionIds)
  );

  let timedOut = false;
  let globalBestIdx = rootCandidates[0].idx;
  let globalBestScore = -Infinity;
  let killerIdx = new Int32Array(stackCap).fill(-1);

  const negamax = (
    depth: number,
    ply: number,
    turnId: number,
    otherId: number,
    alpha: number,
    beta: number,
    anchors: number[]
  ): number => {
    if (ply > 0 && (ply & 1) === 0) {
      const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startMs;
      if (elapsed > timeBudgetMs) {
        timedOut = true;
        return alpha;
      }
    }

    const fb = fbStack[ply];
    const focusPool = gatherLocalIndices(fb, anchors, 4, rootHotspots);

    if (depth <= 0 || ply >= stackCap - 1 || focusPool.length === 0) {
      return evaluateFastLeaf(fb, turnId, otherId, focusPool);
    }

    const ranked = rankMovesFast(fb, turnId, {
      pool: focusPool,
      useDeepFeatures: depth >= 2,
      jitter: 0,
    });
    if (ranked.length === 0) {
      return evaluateFastLeaf(fb, turnId, otherId, focusPool);
    }

    // Prioritize killer heuristic at interior nodes
    const kill = killerIdx[ply];
    if (kill >= 0) {
      const kPos = ranked.findIndex((m) => m.idx === kill);
      if (kPos > 0) {
        const [kItem] = ranked.splice(kPos, 1);
        ranked.unshift(kItem);
      }
    }

    const width =
      depth >= 3
        ? Math.min(8, ranked.length)
        : depth === 2
          ? Math.min(6, ranked.length)
          : Math.min(5, ranked.length);

    let bestVal = -Infinity;
    const nextFb = fbStack[ply + 1];

    for (let i = 0; i < width; i++) {
      const m = ranked[i];
      nextFb.copyFrom(fb);
      nextFb.playMoveInPlace(turnId, m.idx);

      const nextAnchors =
        anchors.length >= 2 ? [anchors[anchors.length - 1], m.idx] : [...anchors, m.idx];

      // Threat-space extension: extend 1 extra ply on major captures/blocks within stack headroom
      const ext = depth === 1 && m.isForcing && ply < maxDepth ? 1 : 0;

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
      }
      if (score > alpha) {
        alpha = score;
        if (alpha >= beta) {
          killerIdx[ply] = m.idx;
          break;
        }
      }
    }

    return bestVal;
  };

  // Iterative Deepening from depth 2 up to maxDepth
  for (let targetDepth = Math.min(2, maxDepth); targetDepth <= maxDepth; targetDepth++) {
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

      const totalVal = val + cand.score * 0.03;
      if (totalVal > iterBestScore) {
        iterBestScore = totalVal;
        iterBestIdx = cand.idx;
      }
      if (totalVal > alpha) {
        alpha = totalVal;
      }
    }

    if (!timedOut) {
      globalBestIdx = iterBestIdx;
      globalBestScore = iterBestScore;

      // Reorder rootCandidates so PV move goes first on the next deeper iteration!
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
    if (!hasAnyActiveOnFastBoard(fb)) {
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
  const stormWarningRing =
    stormStatus?.warningActive ? state.stormRing : undefined;

  if (difficulty === 'advanced') {
    // Depth 3 fast negamax (or depth 2 in multi-bot fast modes)
    const maxDepth = state.factions.length > 2 ? 2 : 3;
    const budget = state.factions.length > 2 ? 55 : 95;
    return pickNegamaxBestMove(state, player, maxDepth, budget, excludeSet, {
      stormWarningRing,
      availableCharges: options.availableCharges,
    });
  }

  // Insane (Warlord): 4-ply deep Negamax + Threat-Space capture extensions
  const maxDepth = state.factions.length > 2 ? 3 : 4;
  const budget = state.factions.length > 2 ? 85 : 155;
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
  // Clone grid and project pendingDrops as active threats so AI reacts proactively to incoming enemy drops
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

  const maxDepth = difficulty === 'insane' ? 3 : 2;
  const budget = difficulty === 'insane' ? 50 : 30;
  return pickNegamaxBestMove(projectedState, player, maxDepth, budget, excludeSet, {
    availableCharges: options.availableCharges,
  });
}

export { ID_TO_PLAYER };
