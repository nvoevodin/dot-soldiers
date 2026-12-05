import {
  ALL_PLAYERS,
  type AIDifficulty,
  type BoardSize,
  type CaptureResolution,
  type CellState,
  type Coord,
  type GameMode,
  type GameSnapshot,
  type GameState,
  type MatchLaunchOptions,
  type MoveResult,
  type Player,
  type TerritoryPolygon,
} from '../types/game';

export const DIRS_4: readonly Coord[] = [
  { r: -1, c: 0 },
  { r: 0, c: 1 },
  { r: 1, c: 0 },
  { r: 0, c: -1 },
];

export const DIRS_8: readonly Coord[] = [
  { r: -1, c: -1 },
  { r: -1, c: 0 },
  { r: -1, c: 1 },
  { r: 0, c: -1 },
  { r: 0, c: 1 },
  { r: 1, c: -1 },
  { r: 1, c: 0 },
  { r: 1, c: 1 },
];

export function opponentOf(player: Player): Player {
  return player === 'blue' ? 'red' : 'blue';
}

export function createZeroPlayerRecord(): Record<Player, number> {
  return {
    blue: 0,
    red: 0,
    green: 0,
    amber: 0,
    violet: 0,
    cyan: 0,
  };
}

export function isActiveSoldier(cell: CellState, player?: Player): boolean {
  if (cell.soldier === null || cell.capturedBy !== null) return false;
  return player ? cell.soldier === player : true;
}

export function isValidPlacement(cell: CellState): boolean {
  return cell.soldier === null && cell.lockedBy === null;
}

export function formatColumnLabel(col: number): string {
  if (col < 26) return String.fromCharCode(65 + col);
  const first = Math.floor(col / 26) - 1;
  const second = col % 26;
  return `${String.fromCharCode(65 + first)}${String.fromCharCode(65 + second)}`;
}

export function formatCoordLabel(coord: Coord): string {
  return `${formatColumnLabel(coord.c)}${coord.r + 1}`;
}

export function createEmptyGrid(size: BoardSize): CellState[][] {
  return Array.from({ length: size }, () =>
    Array.from({ length: size }, () => ({
      soldier: null,
      capturedBy: null,
      lockedBy: null,
    }))
  );
}

export function cloneGrid(grid: CellState[][]): CellState[][] {
  return grid.map((row) =>
    row.map((cell) => ({
      soldier: cell.soldier,
      capturedBy: cell.capturedBy,
      lockedBy: cell.lockedBy,
    }))
  );
}

export function computeCounts(grid: CellState[][]): {
  scores: Record<Player, number>;
  activeCounts: Record<Player, number>;
} {
  const scores = createZeroPlayerRecord();
  const activeCounts = createZeroPlayerRecord();

  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      const cell = grid[r][c];
      if (cell.capturedBy !== null) {
        scores[cell.capturedBy] += 1;
      } else if (cell.soldier !== null) {
        activeCounts[cell.soldier] += 1;
      }
    }
  }

  return { scores, activeCounts };
}

/**
 * Seeds symmetric diagonal vanguard pairs around the center for Battle Royale / Real-Time modes
 * so every faction starts equidistant from center and neighbors.
 */
function seedSymmetricalVanguards(
  grid: CellState[][],
  size: BoardSize,
  factions: Player[]
): void {
  const mid = (size - 1) / 2;
  const radius = Math.max(2.5, Math.min(size * 0.28, size / 2 - 3));
  const used = new Set<string>();

  factions.forEach((player, idx) => {
    const angle = -Math.PI / 2 + (idx * Math.PI * 2) / factions.length;
    const rawR = Math.round(mid + Math.sin(angle) * radius);
    const rawC = Math.round(mid + Math.cos(angle) * radius);
    const anchorR = Math.max(2, Math.min(size - 3, rawR));
    const anchorC = Math.max(2, Math.min(size - 3, rawC));

    const dr = anchorR < mid ? 1 : -1;
    const dc = anchorC < mid ? 1 : -1;

    const p1 = { r: anchorR, c: anchorC };
    const p2 = {
      r: Math.max(1, Math.min(size - 2, anchorR + dr)),
      c: Math.max(1, Math.min(size - 2, anchorC + dc)),
    };

    for (const pt of [p1, p2]) {
      const key = `${pt.r},${pt.c}`;
      if (!used.has(key) && isValidPlacement(grid[pt.r][pt.c])) {
        used.add(key);
        grid[pt.r][pt.c].soldier = player;
      }
    }
  });
}

export function getRoyaleStormStatus(
  size: BoardSize,
  factionsCount: number,
  moveCount: number,
  stormRing: number
): {
  canShrinkMore: boolean;
  warningActive: boolean;
  movesUntilShrink: number;
} {
  const maxStormRing = Math.max(0, Math.floor((size - 7) / 2));
  if (stormRing >= maxStormRing) {
    return { canShrinkMore: false, warningActive: false, movesUntilShrink: 0 };
  }
  const intervalMoves = Math.max(8, factionsCount * 3);
  const firstShrinkAt = Math.max(intervalMoves, factionsCount * 4);
  const nextShrinkMove = firstShrinkAt + stormRing * intervalMoves;
  const movesUntilShrink = Math.max(0, nextShrinkMove - moveCount);
  const warningActive = movesUntilShrink > 0 && movesUntilShrink <= Math.max(3, factionsCount);
  return {
    canShrinkMore: true,
    warningActive,
    movesUntilShrink,
  };
}

export function createInitialGameState(
  size: BoardSize,
  mode: GameMode,
  options: Partial<Omit<MatchLaunchOptions, 'size' | 'mode'>> = {}
): GameState {
  const grid = createEmptyGrid(size);
  const defaultCount = mode === 'royale' ? 4 : mode === 'realtime' ? 4 : 2;
  const clampedCount = Math.max(
    mode === 'royale' ? 3 : 2,
    Math.min(6, options.playerCount ?? defaultCount)
  );
  const factions: Player[] =
    mode === 'royale' || mode === 'realtime'
      ? [...ALL_PLAYERS.slice(0, clampedCount)]
      : ['blue', 'red'];

  if (mode === 'royale' || mode === 'realtime') {
    seedSymmetricalVanguards(grid, size, factions);
  }

  const { scores, activeCounts } = computeCounts(grid);
  const aiDifficulty: AIDifficulty =
    options.aiDifficulty ??
    (mode === 'easy' || mode === 'tactical' || mode === 'advanced' || mode === 'insane'
      ? mode
      : 'insane');

  return {
    size,
    mode,
    demoMode: Boolean(options.demoMode),
    aiDifficulty,
    grid,
    activePlayer: factions[0],
    factions,
    eliminatedPlayers: [],
    stormRing: 0,
    moveCount: 0,
    consecutivePasses: 0,
    gameOver: false,
    winner: null,
    lastMove: null,
    territories: [],
    scores,
    activeCounts,
    history: [],
  };
}

function makeSnapshot(state: GameSnapshot): GameSnapshot {
  return {
    grid: cloneGrid(state.grid),
    activePlayer: state.activePlayer,
    factions: [...state.factions],
    eliminatedPlayers: [...state.eliminatedPlayers],
    stormRing: state.stormRing,
    moveCount: state.moveCount,
    consecutivePasses: state.consecutivePasses,
    gameOver: state.gameOver,
    winner: state.winner,
    lastMove: state.lastMove ? { ...state.lastMove } : null,
    territories: state.territories.map((t) => ({
      ...t,
      cells: t.cells.map((p) => ({ ...p })),
      perimeter: t.perimeter.map((p) => ({ ...p })),
    })),
    scores: { ...state.scores },
    activeCounts: { ...state.activeCounts },
  };
}

/**
 * 4-directional BFS starting from every outer-edge intersection that does NOT
 * hold an active `activePlayer` soldier. Unreached cells are enclosed.
 */
export function findBorderReachable(grid: CellState[][], activePlayer: Player): boolean[][] {
  const size = grid.length;
  const visited: boolean[][] = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false)
  );
  const queue: Coord[] = [];

  const tryEnqueue = (r: number, c: number) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    if (visited[r][c]) return;
    if (isActiveSoldier(grid[r][c], activePlayer)) return;
    visited[r][c] = true;
    queue.push({ r, c });
  };

  for (let i = 0; i < size; i++) {
    tryEnqueue(0, i);
    tryEnqueue(size - 1, i);
    tryEnqueue(i, 0);
    tryEnqueue(i, size - 1);
  }

  let head = 0;
  while (head < queue.length) {
    const { r, c } = queue[head++];
    for (const d of DIRS_4) {
      tryEnqueue(r + d.r, c + d.c);
    }
  }

  return visited;
}

/**
 * Traces the outer boundary wall coordinates of a 4-connected interior pocket `cells`
 * using directed grid-edge contour walking (right-hand rule around the filled hull).
 */
export function tracePerimeterChain(size: number, cells: Coord[]): Coord[] {
  if (cells.length === 0) return [];

  const inPocket = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  for (const { r, c } of cells) {
    inPocket[r][c] = true;
  }

  const outside = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const queue: Coord[] = [];
  const tryEnqueueOutside = (r: number, c: number) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    if (outside[r][c] || inPocket[r][c]) return;
    outside[r][c] = true;
    queue.push({ r, c });
  };

  for (let i = 0; i < size; i++) {
    tryEnqueueOutside(0, i);
    tryEnqueueOutside(size - 1, i);
    tryEnqueueOutside(i, 0);
    tryEnqueueOutside(i, size - 1);
  }
  let head = 0;
  while (head < queue.length) {
    const { r, c } = queue[head++];
    for (const d of DIRS_4) {
      tryEnqueueOutside(r + d.r, c + d.c);
    }
  }

  const inHull = (r: number, c: number): boolean =>
    r >= 0 && r < size && c >= 0 && c < size && !outside[r][c];

  let startR = size;
  let startC = size;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (inHull(r, c)) {
        startR = r;
        startC = c;
        break;
      }
    }
    if (startR < size) break;
  }
  if (startR === size) return [];

  const stepDr = [0, 1, 0, -1];
  const stepDc = [1, 0, -1, 0];

  const rightCell = (vr: number, vc: number, dir: number): Coord => {
    switch (dir) {
      case 0:
        return { r: vr, c: vc };
      case 1:
        return { r: vr, c: vc - 1 };
      case 2:
        return { r: vr - 1, c: vc - 1 };
      default:
        return { r: vr - 1, c: vc };
    }
  };

  const leftCell = (vr: number, vc: number, dir: number): Coord => {
    switch (dir) {
      case 0:
        return { r: vr - 1, c: vc };
      case 1:
        return { r: vr, c: vc };
      case 2:
        return { r: vr, c: vc - 1 };
      default:
        return { r: vr - 1, c: vc - 1 };
    }
  };

  let vr = startR;
  let vc = startC;
  let dir = 0;
  const rawPerimeter: Coord[] = [];
  const maxSteps = size * size * 4 + 16;

  for (let step = 0; step < maxSteps; step++) {
    const wall = leftCell(vr, vc, dir);
    if (wall.r >= 0 && wall.r < size && wall.c >= 0 && wall.c < size) {
      const prev = rawPerimeter[rawPerimeter.length - 1];
      if (!prev || prev.r !== wall.r || prev.c !== wall.c) {
        rawPerimeter.push(wall);
      }
    }

    vr += stepDr[dir];
    vc += stepDc[dir];

    const dL = (dir + 3) % 4;
    const dR = (dir + 1) % 4;
    const rcL = rightCell(vr, vc, dL);
    const rcS = rightCell(vr, vc, dir);

    if (inHull(rcL.r, rcL.c)) {
      dir = dL;
    } else if (!inHull(rcS.r, rcS.c)) {
      dir = dR;
    }

    if (vr === startR && vc === startC && dir === 0) {
      break;
    }
  }

  if (rawPerimeter.length > 1) {
    const first = rawPerimeter[0];
    const last = rawPerimeter[rawPerimeter.length - 1];
    if (first.r === last.r && first.c === last.c) {
      rawPerimeter.pop();
    }
  }

  return rawPerimeter;
}

/**
 * Evaluates and applies capture/counter-capture resolution on `grid` after `activePlayer`
 * places a soldier. Works across both 2-player duels and 3–6 player modes.
 */
export function resolveCaptures(
  grid: CellState[][],
  activePlayer: Player,
  territories: TerritoryPolygon[],
  moveNumber: number,
  nowMs: number
): {
  capture: CaptureResolution;
  nextTerritories: TerritoryPolygon[];
} {
  const size = grid.length;
  const reachable = findBorderReachable(grid, activePlayer);

  const visitedInterior = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const capturedCellSet = new Set<string>();
  const newTerritories: TerritoryPolygon[] = [];

  let capturedCount = 0;
  let liberatedCount = 0;
  let lockedCount = 0;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (reachable[r][c] || visitedInterior[r][c]) continue;
      if (isActiveSoldier(grid[r][c], activePlayer)) continue;

      const pocket: Coord[] = [];
      const queue: Coord[] = [{ r, c }];
      visitedInterior[r][c] = true;
      let hasActiveOpponent = false;

      let head = 0;
      while (head < queue.length) {
        const cur = queue[head++];
        pocket.push(cur);
        const curCell = grid[cur.r][cur.c];
        if (curCell.soldier !== null && curCell.soldier !== activePlayer && curCell.capturedBy === null) {
          hasActiveOpponent = true;
        }

        for (const d of DIRS_4) {
          const nr = cur.r + d.r;
          const nc = cur.c + d.c;
          if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
          if (reachable[nr][nc] || visitedInterior[nr][nc]) continue;
          if (isActiveSoldier(grid[nr][nc], activePlayer)) continue;
          visitedInterior[nr][nc] = true;
          queue.push({ r: nr, c: nc });
        }
      }

      if (!hasActiveOpponent) {
        continue;
      }

      let pocketCaptured = 0;
      let pocketLiberated = 0;
      for (const p of pocket) {
        capturedCellSet.add(`${p.r},${p.c}`);
        const cell = grid[p.r][p.c];
        if (cell.soldier !== null && cell.soldier !== activePlayer && cell.capturedBy === null) {
          cell.capturedBy = activePlayer;
          pocketCaptured += 1;
          capturedCount += 1;
        } else if (cell.soldier === activePlayer && cell.capturedBy !== null) {
          cell.capturedBy = null;
          pocketLiberated += 1;
          liberatedCount += 1;
        } else if (cell.soldier === null && cell.lockedBy !== 'storm') {
          if (cell.lockedBy !== activePlayer) {
            lockedCount += 1;
          }
          cell.lockedBy = activePlayer;
        }
      }

      const perimeter = tracePerimeterChain(size, pocket);
      newTerritories.push({
        id: `${activePlayer}-${moveNumber}-${r}-${c}`,
        owner: activePlayer,
        cells: pocket,
        perimeter,
        createdAtMove: moveNumber,
        createdAtTime: nowMs,
        capturedCount: pocketCaptured,
        liberatedCount: pocketLiberated,
      });
    }
  }

  const removedTerritoryIds: string[] = [];
  const remainingTerritories = territories.filter((t) => {
    if (t.owner === activePlayer) return true;
    const engulfed = t.cells.some((p) => capturedCellSet.has(`${p.r},${p.c}`));
    if (engulfed) {
      removedTerritoryIds.push(t.id);
      return false;
    }
    return true;
  });

  return {
    capture: {
      capturedCount,
      liberatedCount,
      lockedCount,
      newTerritories,
      removedTerritoryIds,
    },
    nextTerritories: [...remainingTerritories, ...newTerritories],
  };
}

export function determineWinner(
  scores: Record<Player, number>,
  factions: readonly Player[] = ['blue', 'red'],
  eliminatedPlayers: readonly Player[] = []
): Player | 'draw' {
  const elimSet = new Set(eliminatedPlayers);
  let bestScore = -1;
  let leaders: Player[] = [];

  for (const p of factions) {
    // Non-eliminated survivor bonus tiebreaker is handled only if scores tie
    const sc = scores[p] ?? 0;
    if (sc > bestScore) {
      bestScore = sc;
      leaders = [p];
    } else if (sc === bestScore) {
      leaders.push(p);
    }
  }

  if (leaders.length === 1) return leaders[0];
  const aliveLeaders = leaders.filter((p) => !elimSet.has(p));
  if (aliveLeaders.length === 1) return aliveLeaders[0];
  return 'draw';
}

export function hasAnyValidMove(grid: CellState[][]): boolean {
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      if (isValidPlacement(grid[r][c])) return true;
    }
  }
  return false;
}

export function getValidMoves(grid: CellState[][]): Coord[] {
  const moves: Coord[] = [];
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      if (isValidPlacement(grid[r][c])) {
        moves.push({ r, c });
      }
    }
  }
  return moves;
}

/**
 * Lightweight, allocation-minimal capture simulator for AI lookahead on large grids.
 */
export function simulateCaptureCounts(
  grid: CellState[][],
  activePlayer: Player,
  move: Coord,
  extraFriendlyMove?: Coord
): { capturedCount: number; liberatedCount: number; lockedCount: number } {
  const size = grid.length;
  const total = size * size;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);

  const isWall = (r: number, c: number): boolean => {
    if (r === move.r && c === move.c) return true;
    if (extraFriendlyMove && r === extraFriendlyMove.r && c === extraFriendlyMove.c) return true;
    return isActiveSoldier(grid[r][c], activePlayer);
  };

  let head = 0;
  let tail = 0;
  const tryEnqueueBorder = (r: number, c: number) => {
    const idx = r * size + c;
    if (visited[idx] !== 0 || isWall(r, c)) return;
    visited[idx] = 1;
    queue[tail++] = idx;
  };

  for (let i = 0; i < size; i++) {
    tryEnqueueBorder(0, i);
    tryEnqueueBorder(size - 1, i);
    tryEnqueueBorder(i, 0);
    tryEnqueueBorder(i, size - 1);
  }

  while (head < tail) {
    const idx = queue[head++];
    const r = Math.floor(idx / size);
    const c = idx % size;
    if (r > 0) tryEnqueueBorder(r - 1, c);
    if (r + 1 < size) tryEnqueueBorder(r + 1, c);
    if (c > 0) tryEnqueueBorder(r, c - 1);
    if (c + 1 < size) tryEnqueueBorder(r, c + 1);
  }

  let capturedCount = 0;
  let liberatedCount = 0;
  let lockedCount = 0;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const startIdx = r * size + c;
      if (visited[startIdx] !== 0 || isWall(r, c)) continue;

      let pHead = 0;
      let pTail = 0;
      visited[startIdx] = 2;
      queue[pTail++] = startIdx;

      let hasActiveOpponent = false;
      let pCap = 0;
      let pLib = 0;
      let pLock = 0;

      while (pHead < pTail) {
        const idx = queue[pHead++];
        const pr = Math.floor(idx / size);
        const pc = idx % size;
        const cell = grid[pr][pc];

        if (cell.soldier !== null && cell.soldier !== activePlayer && cell.capturedBy === null) {
          hasActiveOpponent = true;
          pCap += 1;
        } else if (cell.soldier === activePlayer && cell.capturedBy !== null) {
          pLib += 1;
        } else if (cell.soldier === null && cell.lockedBy !== activePlayer && cell.lockedBy !== 'storm') {
          pLock += 1;
        }

        const tryNeighbor = (nr: number, nc: number) => {
          const nIdx = nr * size + nc;
          if (visited[nIdx] !== 0 || isWall(nr, nc)) return;
          visited[nIdx] = 2;
          queue[pTail++] = nIdx;
        };
        if (pr > 0) tryNeighbor(pr - 1, pc);
        if (pr + 1 < size) tryNeighbor(pr + 1, pc);
        if (pc > 0) tryNeighbor(pr, pc - 1);
        if (pc + 1 < size) tryNeighbor(pr, pc + 1);
      }

      if (hasActiveOpponent) {
        capturedCount += pCap;
        liberatedCount += pLib;
        lockedCount += pLock;
      }
    }
  }

  return { capturedCount, liberatedCount, lockedCount };
}

function getNextTurnPlayer(
  current: Player,
  factions: readonly Player[],
  eliminated: readonly Player[]
): Player {
  const elimSet = new Set(eliminated);
  const startIdx = factions.indexOf(current);
  for (let offset = 1; offset <= factions.length; offset++) {
    const cand = factions[(Math.max(0, startIdx) + offset) % factions.length];
    if (!elimSet.has(cand)) return cand;
  }
  return current;
}

function applyStormRingShrink(grid: CellState[][], nextRing: number): void {
  const size = grid.length;
  const innerMin = nextRing - 1;
  const innerMax = size - nextRing;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (r <= innerMin || r >= innerMax || c <= innerMin || c >= innerMax) {
        const cell = grid[r][c];
        if (cell.soldier !== null && cell.capturedBy === null) {
          // Vaporize exposed outer soldiers outside the safe zone
          cell.soldier = null;
          cell.lockedBy = 'storm';
        } else if (cell.soldier === null) {
          cell.lockedBy = 'storm';
        }
      }
    }
  }
}

export function applyMove(
  state: GameState,
  coord: Coord,
  nowMs = Date.now(),
  playerOverride?: Player
): MoveResult {
  if (state.gameOver) {
    return {
      valid: false,
      reason: 'Match is already over.',
      nextState: state,
      capture: {
        capturedCount: 0,
        liberatedCount: 0,
        lockedCount: 0,
        newTerritories: [],
        removedTerritoryIds: [],
      },
    };
  }

  const { r, c } = coord;
  if (r < 0 || r >= state.size || c < 0 || c >= state.size) {
    return {
      valid: false,
      reason: 'Out of bounds.',
      nextState: state,
      capture: {
        capturedCount: 0,
        liberatedCount: 0,
        lockedCount: 0,
        newTerritories: [],
        removedTerritoryIds: [],
      },
    };
  }

  const targetCell = state.grid[r][c];
  if (!isValidPlacement(targetCell)) {
    return {
      valid: false,
      reason:
        targetCell.soldier !== null
          ? 'Intersection occupied.'
          : 'Intersection sealed or inside storm zone.',
      nextState: state,
      capture: {
        capturedCount: 0,
        liberatedCount: 0,
        lockedCount: 0,
        newTerritories: [],
        removedTerritoryIds: [],
      },
    };
  }

  const snapshot = makeSnapshot(state);
  const nextGrid = cloneGrid(state.grid);
  const activePlayer = playerOverride ?? state.activePlayer;
  const nextMoveCount = state.moveCount + 1;

  nextGrid[r][c].soldier = activePlayer;
  nextGrid[r][c].capturedBy = null;

  const { capture, nextTerritories } = resolveCaptures(
    nextGrid,
    activePlayer,
    state.territories,
    nextMoveCount,
    nowMs
  );

  // Shrink Battle Royale Storm Zone when due
  let nextStormRing = state.stormRing;
  if (state.mode === 'royale') {
    const stormCheck = getRoyaleStormStatus(
      state.size,
      state.factions.length,
      nextMoveCount,
      state.stormRing
    );
    if (stormCheck.canShrinkMore && stormCheck.movesUntilShrink === 0) {
      nextStormRing = state.stormRing + 1;
      applyStormRingShrink(nextGrid, nextStormRing);
    }
  }

  const { scores, activeCounts } = computeCounts(nextGrid);

  // Update elimination list in Battle Royale after initial placement round
  let nextEliminated = [...state.eliminatedPlayers];
  if (state.mode === 'royale' && nextMoveCount >= state.factions.length * 2) {
    for (const p of state.factions) {
      if (!nextEliminated.includes(p) && activeCounts[p] === 0) {
        nextEliminated.push(p);
      }
    }
  }

  const remainingAlive = state.factions.filter((p) => !nextEliminated.includes(p));
  const boardFull = !hasAnyValidMove(nextGrid);
  const royaleLastStanding =
    state.mode === 'royale' && remainingAlive.length <= 1;
  const gameOver = boardFull || royaleLastStanding;
  const winner = gameOver
    ? determineWinner(scores, state.factions, nextEliminated)
    : null;

  return {
    valid: true,
    capture,
    nextState: {
      size: state.size,
      mode: state.mode,
      demoMode: state.demoMode,
      aiDifficulty: state.aiDifficulty,
      grid: nextGrid,
      activePlayer:
        state.mode === 'realtime'
          ? state.activePlayer
          : getNextTurnPlayer(activePlayer, state.factions, nextEliminated),
      factions: state.factions,
      eliminatedPlayers: nextEliminated,
      stormRing: nextStormRing,
      moveCount: nextMoveCount,
      consecutivePasses: 0,
      gameOver,
      winner,
      lastMove: { r, c },
      territories: nextTerritories,
      scores,
      activeCounts,
      history: state.mode === 'realtime' ? [] : [...state.history, snapshot],
    },
  };
}

export function passTurn(state: GameState): GameState {
  if (state.gameOver) return state;

  const snapshot = makeSnapshot(state);
  const nextPasses = state.consecutivePasses + 1;
  const aliveCount = Math.max(
    1,
    state.factions.length - state.eliminatedPlayers.length
  );
  const gameOver = nextPasses >= aliveCount;
  const winner = gameOver
    ? determineWinner(state.scores, state.factions, state.eliminatedPlayers)
    : null;

  return {
    ...state,
    activePlayer: getNextTurnPlayer(
      state.activePlayer,
      state.factions,
      state.eliminatedPlayers
    ),
    moveCount: state.moveCount + 1,
    consecutivePasses: nextPasses,
    gameOver,
    winner,
    history: [...state.history, snapshot],
  };
}

export function undoLastMove(state: GameState): GameState {
  if (state.history.length === 0) return state;

  let stepsToPop = 1;
  if (
    state.mode !== 'pvp' &&
    !state.demoMode &&
    state.history.length >= 2
  ) {
    // Undo back to the human ('blue') player's turn across AI turns
    for (let k = state.history.length - 1; k >= 0; k--) {
      if (state.history[k].activePlayer === 'blue') {
        stepsToPop = state.history.length - k;
        break;
      }
    }
  }

  const targetIndex = Math.max(0, state.history.length - stepsToPop);
  const restored = makeSnapshot(state.history[targetIndex]);

  return {
    size: state.size,
    mode: state.mode,
    demoMode: state.demoMode,
    aiDifficulty: state.aiDifficulty,
    ...restored,
    history: state.history.slice(0, targetIndex),
  };
}
