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
    // Pick from top few candidates for natural Easy-level variety
    const poolSize = Math.min(3, adjacentMoves.length);
    return adjacentMoves[Math.floor(Math.random() * poolSize)].coord;
  }

  // Fallback: nearest center
  validMoves.sort((a, b) => centerProximity(b, size) - centerProximity(a, size));
  return validMoves[0];
}

/**
 * Checks if a coordinate is trapped inside a small enclosed or near-closed enemy pocket
 * (single-cell or tiny suicide trap with no path to border through non-enemy cells).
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

  // Quick check: if surrounded on 3 or 4 orthogonal sides by active opponent soldiers
  if (opp4 >= 4) return 450;

  // 4-way BFS from `coord` avoiding active opponent soldiers (capped at 14 steps)
  const visited = new Set<string>();
  const queue: Coord[] = [coord];
  visited.add(`${coord.r},${coord.c}`);
  let reachedBorder = false;
  let friendlyAlliesInside = 0;

  let head = 0;
  while (head < queue.length && visited.size < 16) {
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
      if (isActiveSoldier(cell, opponent)) continue;
      if (cell.lockedBy === opponent) continue;
      if (isActiveSoldier(cell, aiPlayer)) friendlyAlliesInside += 1;
      visited.add(key);
      queue.push({ r: nr, c: nc });
    }
  }

  if (!reachedBorder && visited.size <= 4 && friendlyAlliesInside === 0) {
    return 420;
  }
  if (!reachedBorder && visited.size <= 7 && opp4 >= 2) {
    return 240;
  }
  if (opp4 === 3 && opp8 >= 5) {
    return 180;
  }
  return 0;
}

/**
 * Counts how many distinct 8-connected friendly components are adjacent to `coord`.
 * Bridging 2+ components is key to closing loops.
 */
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

/**
 * Computes a local enemy-chokepoint bonus: moves near active enemy clusters that sit
 * along the perimeter of the opponent's 4-way escape paths score higher.
 */
function enemyPressureScore(
  grid: CellState[][],
  coord: Coord,
  opponent: Player,
  aiReachable: boolean[][]
): number {
  const size = grid.length;
  let score = 0;

  // Reward diagonal/knight-distance encirclement around enemy soldiers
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
        // Diagonal (manhattan 2) is slightly stronger for building 8-way enclosing walls
        score += manhattan === 2 ? 14 : 11;
      } else if (chebyshev === 2) {
        score += 4;
      }
    }
  }

  // Extra reward if this cell is on the border of an enemy-occupied zone
  if (!aiReachable[coord.r][coord.c]) {
    score += 6;
  }

  return score;
}

interface ScoredCandidate {
  coord: Coord;
  score: number;
  immediateGain: number;
}

function getCandidatePool(grid: CellState[][]): Coord[] {
  const validMoves = getValidMoves(grid);
  if (validMoves.length === 0) return [];
  if (validMoves.length <= 81) return validMoves;

  const size = grid.length;
  const candidates: Coord[] = [];
  for (const coord of validMoves) {
    let nearAny = false;
    for (let dr = -2; dr <= 2 && !nearAny; dr++) {
      for (let dc = -2; dc <= 2 && !nearAny; dc++) {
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

function scoreCandidates(
  grid: CellState[][],
  player: Player,
  jitter = 1.2
): ScoredCandidate[] {
  const size = grid.length;
  const opponent = opponentOf(player);
  const evalPool = getCandidatePool(grid);
  if (evalPool.length === 0) return [];

  const friendlyComponents = buildFriendlyComponentMap(grid, player);
  const playerReachable = findBorderReachable(grid, player);

  // Precompute opponent 1-move capture threats
  const oppThreatMap = new Map<string, number>();
  for (const coord of evalPool) {
    if (count8Neighbors(grid, coord, opponent) >= 2) {
      const cap = simulateCaptureCounts(grid, opponent, coord);
      if (cap.capturedCount > 0 || cap.liberatedCount > 0) {
        const threat = cap.capturedCount * 1000 + cap.liberatedCount * 900 + cap.lockedCount * 8;
        oppThreatMap.set(`${coord.r},${coord.c}`, threat);
      }
    }
  }

  const scored: ScoredCandidate[] = [];

  for (const coord of evalPool) {
    let score = 0;
    let immediateGain = 0;
    const friendly8 = count8Neighbors(grid, coord, player);
    const opp8 = count8Neighbors(grid, coord, opponent);

    // Priority 1: Immediate capture
    if (friendly8 >= 2) {
      const capture = simulateCaptureCounts(grid, player, coord);
      if (capture.capturedCount > 0 || capture.liberatedCount > 0) {
        immediateGain = capture.capturedCount + capture.liberatedCount;
        score += capture.capturedCount * 1200 + capture.liberatedCount * 1050 + capture.lockedCount * 10;
      }
    }

    // Priority 2: Block opponent's immediate capture threat
    const blockValue = oppThreatMap.get(`${coord.r},${coord.c}`) ?? 0;
    score += blockValue;

    // Suicide / trap avoidance
    score -= evaluateTrapPenalty(grid, coord, player, opponent);

    // 1-move counter-capture vulnerability check
    if (opp8 >= 2 && score < 800) {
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
            score -= oppCap.capturedCount * 320;
            break;
          }
        }
      }
    }

    // Priority 3: Extend 8-way friendly chains & surround enemy clusters
    if (friendly8 === 1) score += 22;
    else if (friendly8 === 2) score += 26;
    else if (friendly8 >= 3) score += 12;

    const bridged = countBridgedFriendlyComponents(grid, coord, friendlyComponents);
    if (bridged >= 2) {
      score += (bridged - 1) * 34;
    }

    score += enemyPressureScore(grid, coord, opponent, playerReachable);
    score += centerProximity(coord, size) * 14;
    if (jitter > 0) score += Math.random() * jitter;

    scored.push({ coord, score, immediateGain });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored;
}

/**
 * Counts how many 1-move capture threats `player` has on `grid`, plus max points threatened.
 */
function scanImmediateThreats(
  grid: CellState[][],
  player: Player,
  focusPool?: Coord[]
): { threatCount: number; maxGain: number } {
  const pool = focusPool ?? getCandidatePool(grid);
  let threatCount = 0;
  let maxGain = 0;

  for (const c of pool) {
    if (!isValidPlacement(grid[c.r][c.c])) continue;
    if (count8Neighbors(grid, c, player) < 2) continue;
    const sim = simulateCaptureCounts(grid, player, c);
    const gain = sim.capturedCount + sim.liberatedCount;
    if (gain > 0) {
      threatCount += 1;
      if (gain > maxGain) maxGain = gain;
    }
  }
  return { threatCount, maxGain };
}

/**
 * Tactical AI:
 * 1. Immediately completes a capture if available.
 * 2. Blocks any move where the opponent could complete a capture on their next turn.
 * 3. Extends 8-way friendly chains to surround enemy clusters while avoiding single-cell suicide traps.
 */
function pickTacticalMove(state: GameState): Coord | null {
  if (!hasAnySoldier(state.grid)) {
    const mid = Math.floor(state.size / 2);
    return { r: mid, c: mid };
  }

  const ranked = scoreCandidates(state.grid, state.activePlayer, 1.2);
  if (ranked.length === 0) return null;

  if (state.consecutivePasses >= 1 && ranked[0].score < -100) {
    return null;
  }
  return ranked[0].coord;
}

/**
 * Advanced AI:
 * Extends Tactical AI with 2-move fork creation, opponent counter-capture verification,
 * and enemy liberty-choking evaluation.
 */
function pickAdvancedMove(state: GameState): Coord | null {
  if (!hasAnySoldier(state.grid)) {
    const mid = Math.floor(state.size / 2);
    return { r: mid, c: mid };
  }

  const aiPlayer = state.activePlayer;
  const opponent = opponentOf(aiPlayer);
  const ranked = scoreCandidates(state.grid, aiPlayer, 0.5);
  if (ranked.length === 0) return null;

  const topCount = Math.min(state.size >= 25 ? 12 : 18, ranked.length);
  let bestCoord = ranked[0].coord;
  let bestScore = -Infinity;

  for (let i = 0; i < topCount; i++) {
    const cand = ranked[i];
    const simGrid = cloneGrid(state.grid);
    simGrid[cand.coord.r][cand.coord.c].soldier = aiPlayer;
    const { capture } = resolveCaptures(simGrid, aiPlayer, [], state.moveCount + 1, 0);

    let advScore = cand.score;

    // 1. Check opponent's strongest immediate reply against our new board state
    const oppThreats = scanImmediateThreats(simGrid, opponent);
    if (oppThreats.maxGain > 0) {
      advScore -= oppThreats.maxGain * 820;
      if (oppThreats.threatCount >= 2) {
        advScore -= 260;
      }
    }

    // 2. Check if this move creates a 2-move fork / double threat for AI
    const aiThreats = scanImmediateThreats(simGrid, aiPlayer);
    if (aiThreats.threatCount >= 2) {
      advScore += 480 + aiThreats.maxGain * 140;
    } else if (aiThreats.threatCount === 1) {
      advScore += 110 + aiThreats.maxGain * 40;
    }

    // 3. Liberty choking bonus: reward moves next to enemy soldiers with <= 2 empty 4-neighbors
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
      if (liberties <= 1) chokeBonus += 95;
      else if (liberties === 2) chokeBonus += 42;
    }
    advScore += chokeBonus + capture.lockedCount * 6;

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
 * Evaluates a leaf board position for `aiPlayer` after AI -> Human 2-ply lookahead.
 */
function evaluateLeafBoard(
  grid: CellState[][],
  aiPlayer: Player,
  opponent: Player
): number {
  const { scores, activeCounts } = computeCounts(grid);
  const scoreDiff = scores[aiPlayer] - scores[opponent];
  const activeDiff = activeCounts[aiPlayer] - activeCounts[opponent];

  const aiThreats = scanImmediateThreats(grid, aiPlayer);
  const oppThreats = scanImmediateThreats(grid, opponent);

  // Since it is AI's turn at this leaf, AI can cash in its best immediate capture next move,
  // while multiple remaining opponent threats represent dangerous forks.
  const aiNextCapValue = aiThreats.maxGain * 460 + (aiThreats.threatCount >= 2 ? 220 : 0);
  const oppDanger =
    oppThreats.maxGain * (oppThreats.threatCount >= 2 ? 520 : 180);

  let positional = 0;
  const size = grid.length;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (isActiveSoldier(grid[r][c], aiPlayer)) {
        positional += centerProximity({ r, c }, size) * 8;
        positional += count8Neighbors(grid, { r, c }, aiPlayer) * 4;
      }
    }
  }

  return scoreDiff * 1400 + activeDiff * 45 + aiNextCapValue - oppDanger + positional;
}

/**
 * Insane AI:
 * Beam-search 2-to-3 ply Minimax optimizing worst-case score differential, counter-captures,
 * liberation plays, and double-threat forks under a strict latency budget.
 */
function pickInsaneMove(state: GameState): Coord | null {
  if (!hasAnySoldier(state.grid)) {
    const mid = Math.floor(state.size / 2);
    return { r: mid, c: mid };
  }

  const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const timeBudgetMs = 80;
  const aiPlayer = state.activePlayer;
  const opponent = opponentOf(aiPlayer);

  const rankedAI = scoreCandidates(state.grid, aiPlayer, 0.2);
  if (rankedAI.length === 0) return null;

  const aiBeamWidth = Math.min(state.size >= 25 ? 8 : 12, rankedAI.length);
  const oppBeamWidth = state.size >= 25 ? 5 : 7;

  let bestCoord = rankedAI[0].coord;
  let bestMinimaxScore = -Infinity;

  for (let i = 0; i < aiBeamWidth; i++) {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (i >= 2 && nowMs - startMs > timeBudgetMs) break;

    const cand = rankedAI[i];
    const gridAfterAI = cloneGrid(state.grid);
    gridAfterAI[cand.coord.r][cand.coord.c].soldier = aiPlayer;
    resolveCaptures(gridAfterAI, aiPlayer, [], state.moveCount + 1, 0);

    const rankedOpp = scoreCandidates(gridAfterAI, opponent, 0);
    if (rankedOpp.length === 0) {
      const terminalVal = evaluateLeafBoard(gridAfterAI, aiPlayer, opponent);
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

      const leafScore = evaluateLeafBoard(gridAfterOpp, aiPlayer, opponent);
      if (leafScore < worstCaseForAI) {
        worstCaseForAI = leafScore;
      }
      // Alpha-beta cutoff: if human already has a reply worse than our best guaranteed move, stop searching this branch
      if (worstCaseForAI <= bestMinimaxScore) {
        break;
      }
    }

    // Small tie-breaker toward stronger immediate tactical heuristics
    const finalScore = worstCaseForAI + cand.score * 0.02;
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
