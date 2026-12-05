import {
  DIRS_4,
  DIRS_8,
  cloneGrid,
  computeCounts,
  findBorderReachable,
  getValidMoves,
  isActiveSoldier,
  isValidPlacement,
  opponentOf,
  resolveCaptures,
  simulateCaptureCounts,
} from './rules';
import type { CellState, Coord, GameState, Player } from '../types/game';

const DIRS_DIAG: readonly Coord[] = [
  { r: -1, c: -1 },
  { r: -1, c: 1 },
  { r: 1, c: -1 },
  { r: 1, c: 1 },
];

function hasAnySoldier(grid: CellState[][]): boolean {
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      if (grid[r][c].soldier !== null) return true;
    }
  }
  return false;
}

function centerProximity(coord: Coord, size: number): number {
  const mid = (size - 1) / 2;
  const dist = Math.hypot(coord.r - mid, coord.c - mid);
  const maxDist = Math.hypot(mid, mid) || 1;
  return 1 - dist / maxDist;
}

function count8Neighbors(grid: CellState[][], coord: Coord, player: Player): number {
  const size = grid.length;
  let count = 0;
  for (const d of DIRS_8) {
    const nr = coord.r + d.r;
    const nc = coord.c + d.c;
    if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
      if (isActiveSoldier(grid[nr][nc], player)) count += 1;
    }
  }
  return count;
}

function count4Neighbors(grid: CellState[][], coord: Coord, player: Player): number {
  const size = grid.length;
  let count = 0;
  for (const d of DIRS_4) {
    const nr = coord.r + d.r;
    const nc = coord.c + d.c;
    if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
      if (isActiveSoldier(grid[nr][nc], player)) count += 1;
    }
  }
  return count;
}

function countDiagNeighbors(grid: CellState[][], coord: Coord, player: Player): number {
  const size = grid.length;
  let count = 0;
  for (const d of DIRS_DIAG) {
    const nr = coord.r + d.r;
    const nc = coord.c + d.c;
    if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
      if (isActiveSoldier(grid[nr][nc], player)) count += 1;
    }
  }
  return count;
}

/**
 * Easy AI: prioritizes valid intersections adjacent (8-way) to existing soldiers near the center.
 */
function pickEasyMove(state: GameState): Coord | null {
  const validMoves = getValidMoves(state.grid);
  if (validMoves.length === 0) return null;

  const size = state.size;
  if (!hasAnySoldier(state.grid)) {
    const mid = Math.floor(size / 2);
    return { r: mid, c: mid };
  }

  const adjacentMoves: { coord: Coord; score: number }[] = [];
  for (const coord of validMoves) {
    const friendlyAdj = count8Neighbors(state.grid, coord, state.activePlayer);
    const enemyAdj = count8Neighbors(state.grid, coord, opponentOf(state.activePlayer));
    const totalAdj = friendlyAdj + enemyAdj;
    if (totalAdj > 0) {
      const score =
        centerProximity(coord, size) * 10 +
        Math.min(totalAdj, 3) * 2 +
        Math.random() * 2.5;
      adjacentMoves.push({ coord, score });
    }
  }

  if (adjacentMoves.length > 0) {
    adjacentMoves.sort((a, b) => b.score - a.score);
    const poolSize = Math.min(3, adjacentMoves.length);
    return adjacentMoves[Math.floor(Math.random() * poolSize)].coord;
  }

  validMoves.sort((a, b) => centerProximity(b, size) - centerProximity(a, size));
  return validMoves[0];
}

/**
 * Computes shortest 4-way distance from outer edges for cells NOT blocked by `blocker`.
 * High distance inside a pocket highlights bottleneck exits ("chokes") and endangered groups.
 */
function buildBorderDistanceMap(grid: CellState[][], blocker: Player): number[][] {
  const size = grid.length;
  const dist = Array.from({ length: size }, () => Array<number>(size).fill(Infinity));
  const queueR: number[] = [];
  const queueC: number[] = [];

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (r !== 0 && r !== size - 1 && c !== 0 && c !== size - 1) continue;
      const cell = grid[r][c];
      if (isActiveSoldier(cell, blocker) || cell.lockedBy === blocker) continue;
      dist[r][c] = 0;
      queueR.push(r);
      queueC.push(c);
    }
  }

  let head = 0;
  while (head < queueR.length) {
    const cr = queueR[head];
    const cc = queueC[head];
    head += 1;
    const nextDist = dist[cr][cc] + 1;

    for (const d of DIRS_4) {
      const nr = cr + d.r;
      const nc = cc + d.c;
      if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
      if (dist[nr][nc] <= nextDist) continue;
      const cell = grid[nr][nc];
      if (isActiveSoldier(cell, blocker) || cell.lockedBy === blocker) continue;
      dist[nr][nc] = nextDist;
      queueR.push(nr);
      queueC.push(nc);
    }
  }

  return dist;
}

/**
 * Checks if a coordinate is trapped inside a small enclosed or near-closed enemy pocket.
 */
function evaluateTrapPenalty(
  grid: CellState[][],
  coord: Coord,
  aiPlayer: Player,
  opponent: Player
): number {
  const size = grid.length;
  const opp4 = count4Neighbors(grid, coord, opponent);
  const opp8 = count8Neighbors(grid, coord, opponent);

  if (opp4 >= 4) return 480;

  const visited = new Set<string>();
  const queue: Coord[] = [coord];
  visited.add(`${coord.r},${coord.c}`);
  let reachedBorder = false;
  let friendlyAlliesInside = 0;

  let head = 0;
  while (head < queue.length && visited.size < 18) {
    const cur = queue[head++];
    if (cur.r === 0 || cur.r === size - 1 || cur.c === 0 || cur.c === size - 1) {
      reachedBorder = true;
      break;
    }
    for (const d of DIRS_4) {
      const nr = cur.r + d.r;
      const nc = cur.c + d.c;
      if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
      const key = `${nr},${nc}`;
      if (visited.has(key)) continue;
      const cell = grid[nr][nc];
      if (isActiveSoldier(cell, opponent) || cell.lockedBy === opponent) continue;
      if (isActiveSoldier(cell, aiPlayer)) friendlyAlliesInside += 1;
      visited.add(key);
      queue.push({ r: nr, c: nc });
    }
  }

  if (!reachedBorder && visited.size <= 4 && friendlyAlliesInside === 0) {
    return 440;
  }
  if (!reachedBorder && visited.size <= 8 && opp4 >= 2 && friendlyAlliesInside <= 1) {
    return 250;
  }
  if (opp4 === 3 && opp8 >= 5) {
    return 190;
  }
  return 0;
}

function buildFriendlyComponentMap(grid: CellState[][], player: Player): number[][] {
  const size = grid.length;
  const map = Array.from({ length: size }, () => Array<number>(size).fill(0));
  let nextId = 1;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!isActiveSoldier(grid[r][c], player) || map[r][c] !== 0) continue;
      const id = nextId++;
      const queue: Coord[] = [{ r, c }];
      map[r][c] = id;
      let head = 0;
      while (head < queue.length) {
        const cur = queue[head++];
        for (const d of DIRS_8) {
          const nr = cur.r + d.r;
          const nc = cur.c + d.c;
          if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
          if (map[nr][nc] !== 0 || !isActiveSoldier(grid[nr][nc], player)) continue;
          map[nr][nc] = id;
          queue.push({ r: nr, c: nc });
        }
      }
    }
  }

  return map;
}

function countBridgedFriendlyComponents(
  grid: CellState[][],
  coord: Coord,
  componentMap: number[][]
): number {
  const size = grid.length;
  const seen = new Set<number>();
  for (const d of DIRS_8) {
    const nr = coord.r + d.r;
    const nc = coord.c + d.c;
    if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
      const id = componentMap[nr][nc];
      if (id > 0) seen.add(id);
    }
  }
  return seen.size;
}

/**
 * Evaluates tactical pocket attack (choking enemy escape funnels) and defense (escaping narrow traps).
 */
function evaluateFunnelTactics(
  grid: CellState[][],
  coord: Coord,
  player: Player,
  opponent: Player,
  oppDist: number[][],
  playerDist: number[][]
): number {
  const size = grid.length;
  let bonus = 0;

  // 1. Offensive Choke: Is `coord` closing a narrow border-escape funnel of an enemy group?
  const myOppDist = oppDist[coord.r][coord.c];
  if (Number.isFinite(myOppDist) && myOppDist >= 3) {
    let deeperEnemyCount = 0;
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = coord.r + dr;
        const nc = coord.c + dc;
        if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
        if (
          isActiveSoldier(grid[nr][nc], opponent) &&
          Number.isFinite(oppDist[nr][nc]) &&
          oppDist[nr][nc] > myOppDist
        ) {
          deeperEnemyCount += 1;
        }
      }
    }
    if (deeperEnemyCount > 0) {
      // Count how many alternative low-distance bypass exits exist orthogonally from here
      let bypassExits = 0;
      for (const d of DIRS_4) {
        const nr = coord.r + d.r;
        const nc = coord.c + d.c;
        if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
          if (oppDist[nr][nc] < myOppDist && isValidPlacement(grid[nr][nc])) {
            bypassExits += 1;
          }
        }
      }
      const funnelWeight = bypassExits <= 1 ? 48 : 22;
      bonus += Math.min(4, deeperEnemyCount) * funnelWeight;
    }
  }

  // 2. Defensive Breakout: Does `coord` sit on the escape mouth of an endangered friendly group?
  const mySelfDist = playerDist[coord.r][coord.c];
  if (Number.isFinite(mySelfDist) && mySelfDist >= 3) {
    let trappedAllies = 0;
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = coord.r + dr;
        const nc = coord.c + dc;
        if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
        if (
          isActiveSoldier(grid[nr][nc], player) &&
          Number.isFinite(playerDist[nr][nc]) &&
          playerDist[nr][nc] > mySelfDist
        ) {
          trappedAllies += 1;
        }
      }
    }
    if (trappedAllies > 0) {
      // Stepping out toward smaller distance saves trapped friendly soldiers
      let escapesOutward = 0;
      for (const d of DIRS_4) {
        const nr = coord.r + d.r;
        const nc = coord.c + d.c;
        if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
          if (playerDist[nr][nc] < mySelfDist && isValidPlacement(grid[nr][nc])) {
            escapesOutward += 1;
          }
        }
      }
      if (escapesOutward >= 1) {
        bonus += Math.min(4, trappedAllies) * (escapesOutward === 1 ? 44 : 20);
      }
    }
  }

  return bonus;
}

function enemyPressureScore(
  grid: CellState[][],
  coord: Coord,
  opponent: Player,
  aiReachable: boolean[][]
): number {
  const size = grid.length;
  let score = 0;

  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = coord.r + dr;
      const nc = coord.c + dc;
      if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
      if (!isActiveSoldier(grid[nr][nc], opponent)) continue;

      const chebyshev = Math.max(Math.abs(dr), Math.abs(dc));
      const manhattan = Math.abs(dr) + Math.abs(dc);
      if (chebyshev === 1) {
        score += manhattan === 2 ? 16 : 11;
      } else if (chebyshev === 2) {
        score += 5;
      }
    }
  }

  if (!aiReachable[coord.r][coord.c]) {
    score += 8;
  }

  return score;
}

interface ScoredCandidate {
  coord: Coord;
  score: number;
  immediateGain: number;
  blockValue: number;
  funnelScore: number;
}

function getCandidatePool(grid: CellState[][], radius = 2): Coord[] {
  const validMoves = getValidMoves(grid);
  if (validMoves.length === 0) return [];
  if (validMoves.length <= 81) return validMoves;

  const size = grid.length;
  const candidates: Coord[] = [];
  for (const coord of validMoves) {
    let nearAny = false;
    for (let dr = -radius; dr <= radius && !nearAny; dr++) {
      for (let dc = -radius; dc <= radius && !nearAny; dc++) {
        const nr = coord.r + dr;
        const nc = coord.c + dc;
        if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
          if (grid[nr][nc].soldier !== null) nearAny = true;
        }
      }
    }
    if (nearAny) candidates.push(coord);
  }
  return candidates.length > 0 ? candidates : validMoves;
}

/**
 * Fast local focus pool around active anchor coordinates + fallback neighbors.
 */
function buildLocalFocusPool(
  grid: CellState[][],
  anchors: Coord[],
  radius: number,
  extraCoords: Coord[] = []
): Coord[] {
  const size = grid.length;
  const seen = new Set<number>();
  const out: Coord[] = [];

  const tryPush = (r: number, c: number) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    const key = r * size + c;
    if (seen.has(key)) return;
    if (!isValidPlacement(grid[r][c])) return;
    seen.add(key);
    out.push({ r, c });
  };

  for (const a of anchors) {
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        tryPush(a.r + dr, a.c + dc);
      }
    }
  }
  for (const e of extraCoords) {
    tryPush(e.r, e.c);
  }
  return out;
}

function scoreCandidates(
  grid: CellState[][],
  player: Player,
  jitter = 1.2,
  customPool?: Coord[],
  useFunnelAnalysis = true
): ScoredCandidate[] {
  const size = grid.length;
  const opponent = opponentOf(player);
  const evalPool = customPool ?? getCandidatePool(grid);
  if (evalPool.length === 0) return [];

  const friendlyComponents = buildFriendlyComponentMap(grid, player);
  const playerReachable = findBorderReachable(grid, player);
  const oppDist = useFunnelAnalysis ? buildBorderDistanceMap(grid, player) : null;
  const selfDist = useFunnelAnalysis ? buildBorderDistanceMap(grid, opponent) : null;

  const oppThreatMap = new Map<string, number>();
  for (const coord of evalPool) {
    if (count8Neighbors(grid, coord, opponent) >= 2) {
      const cap = simulateCaptureCounts(grid, opponent, coord);
      if (cap.capturedCount > 0 || cap.liberatedCount > 0) {
        const threat =
          cap.capturedCount * 1150 + cap.liberatedCount * 1020 + cap.lockedCount * 10;
        oppThreatMap.set(`${coord.r},${coord.c}`, threat);
      }
    }
  }

  const scored: ScoredCandidate[] = [];

  for (const coord of evalPool) {
    let score = 0;
    let immediateGain = 0;
    const friendly8 = count8Neighbors(grid, coord, player);
    const friendly4 = count4Neighbors(grid, coord, player);
    const friendlyDiag = countDiagNeighbors(grid, coord, player);
    const opp8 = count8Neighbors(grid, coord, opponent);

    // Priority 1: Immediate capture
    if (friendly8 >= 2) {
      const capture = simulateCaptureCounts(grid, player, coord);
      if (capture.capturedCount > 0 || capture.liberatedCount > 0) {
        immediateGain = capture.capturedCount + capture.liberatedCount;
        score +=
          capture.capturedCount * 1350 +
          capture.liberatedCount * 1200 +
          capture.lockedCount * 12;
      }
    }

    // Priority 2: Block opponent's immediate capture threat
    const blockValue = oppThreatMap.get(`${coord.r},${coord.c}`) ?? 0;
    score += blockValue;

    // Suicide / trap avoidance
    score -= evaluateTrapPenalty(grid, coord, player, opponent);

    // 1-move counter-capture vulnerability check
    if (opp8 >= 2 && score < 850) {
      const afterGrid = cloneGrid(grid);
      afterGrid[coord.r][coord.c].soldier = player;
      for (const d of DIRS_8) {
        const er = coord.r + d.r;
        const ec = coord.c + d.c;
        if (er < 0 || er >= size || ec < 0 || ec >= size) continue;
        const eCell = afterGrid[er][ec];
        if (!isValidPlacement(eCell)) continue;
        if (count8Neighbors(afterGrid, { r: er, c: ec }, opponent) >= 2) {
          const oppCap = simulateCaptureCounts(afterGrid, opponent, { r: er, c: ec });
          if (oppCap.capturedCount > 0) {
            score -= oppCap.capturedCount * 380;
            break;
          }
        }
      }
    }

    // Priority 3: Build diagonal encirclement mesh & penalize wasteful orthogonal blobs
    if (friendlyDiag >= 1 && opp8 >= 1) {
      score += 24 + Math.min(friendlyDiag, 2) * 8;
    } else if (friendly8 === 1) {
      score += 20;
    } else if (friendly8 === 2) {
      score += 24;
    } else if (friendly8 >= 3) {
      score += 10;
    }

    if (friendly4 >= 2 && immediateGain === 0 && blockValue === 0) {
      score -= 16 * (friendly4 - 1);
    }

    const bridged = countBridgedFriendlyComponents(grid, coord, friendlyComponents);
    if (bridged >= 2) {
      score += (bridged - 1) * 42;
    }

    let funnelScore = 0;
    if (oppDist && selfDist) {
      funnelScore = evaluateFunnelTactics(grid, coord, player, opponent, oppDist, selfDist);
      score += funnelScore;
    }

    score += enemyPressureScore(grid, coord, opponent, playerReachable);
    score += centerProximity(coord, size) * 14;
    if (jitter > 0) score += Math.random() * jitter;

    scored.push({ coord, score, immediateGain, blockValue, funnelScore });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored;
}

/**
 * Counts 1-move capture threats `player` has on `grid`, plus max points threatened & cells.
 */
function scanImmediateThreats(
  grid: CellState[][],
  player: Player,
  focusPool?: Coord[]
): { threatCount: number; maxGain: number; threatCells: Coord[] } {
  const pool = focusPool ?? getCandidatePool(grid);
  let threatCount = 0;
  let maxGain = 0;
  const threatCells: Coord[] = [];

  for (const c of pool) {
    if (!isValidPlacement(grid[c.r][c.c])) continue;
    if (count8Neighbors(grid, c, player) < 2) continue;
    const sim = simulateCaptureCounts(grid, player, c);
    const gain = sim.capturedCount + sim.liberatedCount;
    if (gain > 0) {
      threatCount += 1;
      threatCells.push(c);
      if (gain > maxGain) maxGain = gain;
    }
  }
  return { threatCount, maxGain, threatCells };
}

/**
 * Tactical AI:
 * 1. Immediately completes a capture if available.
 * 2. Blocks any move where the opponent could complete a capture on their next turn.
 * 3. Extends 8-way friendly chains while avoiding traps.
 */
function pickTacticalMove(state: GameState): Coord | null {
  if (!hasAnySoldier(state.grid)) {
    const mid = Math.floor(state.size / 2);
    return { r: mid, c: mid };
  }

  const ranked = scoreCandidates(state.grid, state.activePlayer, 1.2, undefined, false);
  if (ranked.length === 0) return null;

  if (state.consecutivePasses >= 1 && ranked[0].score < -100) {
    return null;
  }
  return ranked[0].coord;
}

/**
 * Selects top diverse strategic candidates (preserving top threats, breakouts, and chokes).
 */
function buildDiverseBeam(ranked: ScoredCandidate[], baseWidth: number): ScoredCandidate[] {
  if (ranked.length <= baseWidth) return ranked;
  const picked = ranked.slice(0, baseWidth);
  const seen = new Set(picked.map((p) => `${p.coord.r},${p.coord.c}`));

  // Ensure highest funnel choke/breakout and highest block candidates aren't missed
  const funnelExtras = ranked
    .filter((c) => c.funnelScore >= 40 && !seen.has(`${c.coord.r},${c.coord.c}`))
    .sort((a, b) => b.funnelScore - a.funnelScore)
    .slice(0, 3);
  const blockExtras = ranked
    .filter((c) => c.blockValue > 0 && !seen.has(`${c.coord.r},${c.coord.c}`))
    .sort((a, b) => b.blockValue - a.blockValue)
    .slice(0, 2);

  for (const extra of [...blockExtras, ...funnelExtras]) {
    const k = `${extra.coord.r},${extra.coord.c}`;
    if (!seen.has(k)) {
      seen.add(k);
      picked.push(extra);
    }
  }

  return picked;
}

/**
 * Advanced AI (Major):
 * Extends heuristic scoring with local 2-move fork creation, counter-capture defense,
 * and funnel/choke evaluation across a wide candidate beam.
 */
function pickAdvancedMove(state: GameState): Coord | null {
  if (!hasAnySoldier(state.grid)) {
    const mid = Math.floor(state.size / 2);
    return { r: mid, c: mid };
  }

  const aiPlayer = state.activePlayer;
  const opponent = opponentOf(aiPlayer);
  const ranked = scoreCandidates(state.grid, aiPlayer, 0.15, undefined, true);
  if (ranked.length === 0) return null;

  const rootOppThreats = scanImmediateThreats(state.grid, opponent);
  const rootAiThreats = scanImmediateThreats(state.grid, aiPlayer);
  const baseThreatCoords = [...rootOppThreats.threatCells, ...rootAiThreats.threatCells];

  const candidates = buildDiverseBeam(ranked, state.size >= 25 ? 16 : 20);
  let bestCoord = candidates[0].coord;
  let bestScore = -Infinity;

  for (const cand of candidates) {
    const simGrid = cloneGrid(state.grid);
    simGrid[cand.coord.r][cand.coord.c].soldier = aiPlayer;
    const { capture } = resolveCaptures(simGrid, aiPlayer, [], state.moveCount + 1, 0);

    let advScore = cand.score;
    const localPool = buildLocalFocusPool(simGrid, [cand.coord], 5, baseThreatCoords);

    // 1. Check opponent's strongest immediate reply
    const oppThreats = scanImmediateThreats(simGrid, opponent, localPool);
    if (oppThreats.maxGain > 0) {
      advScore -= oppThreats.maxGain * 1050;
      if (oppThreats.threatCount >= 2) {
        advScore -= 420;
      }
    }

    // 2. Check if this move creates a 2-move fork / double threat for AI
    const aiThreats = scanImmediateThreats(simGrid, aiPlayer, localPool);
    if (aiThreats.threatCount >= 2) {
      advScore += 680 + aiThreats.maxGain * 260;
    } else if (aiThreats.threatCount === 1) {
      advScore += 140 + aiThreats.maxGain * 55;
    }

    // 3. Liberty choking pressure around adjacent enemy soldiers
    let chokeBonus = 0;
    for (const d of DIRS_8) {
      const nr = cand.coord.r + d.r;
      const nc = cand.coord.c + d.c;
      if (nr < 0 || nr >= state.size || nc < 0 || nc >= state.size) continue;
      if (!isActiveSoldier(simGrid[nr][nc], opponent)) continue;
      let liberties = 0;
      for (const d4 of DIRS_4) {
        const lr = nr + d4.r;
        const lc = nc + d4.c;
        if (lr >= 0 && lr < state.size && lc >= 0 && lc < state.size) {
          if (isValidPlacement(simGrid[lr][lc])) liberties += 1;
        }
      }
      if (liberties <= 1) chokeBonus += 120;
      else if (liberties === 2) chokeBonus += 50;
    }

    advScore += chokeBonus + capture.lockedCount * 8;

    if (advScore > bestScore) {
      bestScore = advScore;
      bestCoord = cand.coord;
    }
  }

  if (state.consecutivePasses >= 1 && bestScore < -100) {
    return null;
  }

  return bestCoord;
}

/**
 * Counts how many active friendly soldiers sit dangerously tight (<= 1 or <= 2 empty 4-neighbors).
 */
function computeTacticalLibertyBalance(
  grid: CellState[][],
  aiPlayer: Player,
  opponent: Player
): number {
  const size = grid.length;
  let balance = 0;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const cell = grid[r][c];
      if (cell.soldier === null || cell.capturedBy !== null) continue;
      let liberties = 0;
      for (const d of DIRS_4) {
        const nr = r + d.r;
        const nc = c + d.c;
        if (nr >= 0 && nr < size && nc >= 0 && nc < size && isValidPlacement(grid[nr][nc])) {
          liberties += 1;
        }
      }
      if (cell.soldier === opponent) {
        if (liberties === 1) balance += 75;
        else if (liberties === 2) balance += 22;
      } else if (cell.soldier === aiPlayer) {
        if (liberties === 1) balance -= 70;
        else if (liberties === 2) balance -= 18;
      }
    }
  }

  return balance;
}

/**
 * Evaluates a leaf board position after (AI move -> Opponent reply), incorporating
 * fast localized 3rd-ply capture quiescence & liberty balance.
 */
function evaluateLeafBoardFast(
  grid: CellState[][],
  aiPlayer: Player,
  opponent: Player,
  focusPool: Coord[]
): number {
  const { scores, activeCounts } = computeCounts(grid);
  const scoreDiff = scores[aiPlayer] - scores[opponent];
  const activeDiff = activeCounts[aiPlayer] - activeCounts[opponent];

  const aiThreats = scanImmediateThreats(grid, aiPlayer, focusPool);
  const oppThreats = scanImmediateThreats(grid, opponent, focusPool);

  // At leaf it is AI's turn: AI can immediately capture its strongest 1-move threat,
  // unless Opponent holds >= 2 simultaneous forks or higher counter-threat!
  const aiCashIn = aiThreats.maxGain * 620 + (aiThreats.threatCount >= 2 ? 360 : 0);
  const oppForkRisk =
    oppThreats.maxGain * (oppThreats.threatCount >= 2 ? 680 : 210);
  const libertyBalance = computeTacticalLibertyBalance(grid, aiPlayer, opponent);

  return (
    scoreDiff * 1600 +
    activeDiff * 65 +
    aiCashIn -
    oppForkRisk +
    libertyBalance
  );
}

/**
 * Insane AI (Warlord):
 * Deep, fast alpha-beta 2-ply lookahead with localized 3rd-ply tactical cash-in,
 * funnel choking, diagonal wall netting, and escape breakout selection.
 */
function pickInsaneMove(state: GameState): Coord | null {
  if (!hasAnySoldier(state.grid)) {
    const mid = Math.floor(state.size / 2);
    return { r: mid, c: mid };
  }

  const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const timeBudgetMs = 190;
  const aiPlayer = state.activePlayer;
  const opponent = opponentOf(aiPlayer);

  const rankedAI = scoreCandidates(state.grid, aiPlayer, 0.02, undefined, true);
  if (rankedAI.length === 0) return null;

  // Root tactical context shared across fast inner plies
  const rootOppRanked = scoreCandidates(state.grid, opponent, 0, undefined, false);
  const rootOppTopCoords = rootOppRanked.slice(0, 8).map((c) => c.coord);
  const rootAiThreats = scanImmediateThreats(state.grid, aiPlayer);
  const rootOppThreats = scanImmediateThreats(state.grid, opponent);
  const globalHotspots = [
    ...rootOppTopCoords,
    ...rootAiThreats.threatCells,
    ...rootOppThreats.threatCells,
  ];

  const aiCandidates = buildDiverseBeam(rankedAI, state.size >= 25 ? 11 : 14);
  const oppBeamWidth = state.size >= 25 ? 6 : 7;

  let bestCoord = aiCandidates[0].coord;
  let bestMinimaxScore = -Infinity;

  for (let i = 0; i < aiCandidates.length; i++) {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (i >= 6 && nowMs - startMs > timeBudgetMs) break;

    const cand = aiCandidates[i];
    const gridAfterAI = cloneGrid(state.grid);
    gridAfterAI[cand.coord.r][cand.coord.c].soldier = aiPlayer;
    resolveCaptures(gridAfterAI, aiPlayer, [], state.moveCount + 1, 0);

    // Focused candidate pool for Opponent's sharpest replies around action + hotspots
    const oppFocusPool = buildLocalFocusPool(gridAfterAI, [cand.coord], 4, globalHotspots);
    const rankedOpp = scoreCandidates(gridAfterAI, opponent, 0, oppFocusPool, false);

    if (rankedOpp.length === 0) {
      const terminalVal = evaluateLeafBoardFast(gridAfterAI, aiPlayer, opponent, oppFocusPool);
      if (terminalVal > bestMinimaxScore) {
        bestMinimaxScore = terminalVal;
        bestCoord = cand.coord;
      }
      continue;
    }

    let worstCaseForAI = Infinity;
    const oppLimit = Math.min(oppBeamWidth, rankedOpp.length);

    for (let j = 0; j < oppLimit; j++) {
      const oppMove = rankedOpp[j];
      const gridAfterOpp = cloneGrid(gridAfterAI);
      gridAfterOpp[oppMove.coord.r][oppMove.coord.c].soldier = opponent;
      resolveCaptures(gridAfterOpp, opponent, [], state.moveCount + 2, 0);

      const leafFocusPool = buildLocalFocusPool(
        gridAfterOpp,
        [cand.coord, oppMove.coord],
        4,
        globalHotspots
      );
      const leafScore = evaluateLeafBoardFast(gridAfterOpp, aiPlayer, opponent, leafFocusPool);

      if (leafScore < worstCaseForAI) {
        worstCaseForAI = leafScore;
      }
      // Alpha-beta cutoff
      if (worstCaseForAI <= bestMinimaxScore) {
        break;
      }
    }

    // Small strategic tie-breaker preserving funnel/wall heuristics
    const finalScore = worstCaseForAI + cand.score * 0.04;
    if (finalScore > bestMinimaxScore) {
      bestMinimaxScore = finalScore;
      bestCoord = cand.coord;
    }
  }

  if (state.consecutivePasses >= 1 && bestMinimaxScore < -150) {
    return null;
  }

  return bestCoord;
}

export function computeAIMove(state: GameState): Coord | null {
  if (state.gameOver) return null;
  if (state.mode === 'easy') {
    return pickEasyMove(state);
  }
  if (state.mode === 'advanced') {
    return pickAdvancedMove(state);
  }
  if (state.mode === 'insane') {
    return pickInsaneMove(state);
  }
  return pickTacticalMove(state);
}
