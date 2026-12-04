import type {
  BoardSize,
  CaptureResolution,
  CellState,
  Coord,
  GameMode,
  GameSnapshot,
  GameState,
  MoveResult,
  Player,
  TerritoryPolygon,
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
  const scores: Record<Player, number> = { blue: 0, red: 0 };
  const activeCounts: Record<Player, number> = { blue: 0, red: 0 };

  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      const cell = grid[r][c];
      if (cell.capturedBy === 'blue') scores.blue += 1;
      else if (cell.capturedBy === 'red') scores.red += 1;
      else if (cell.soldier === 'blue') activeCounts.blue += 1;
      else if (cell.soldier === 'red') activeCounts.red += 1;
    }
  }

  return { scores, activeCounts };
}

export function createInitialGameState(size: BoardSize, mode: GameMode): GameState {
  const grid = createEmptyGrid(size);
  return {
    size,
    mode,
    grid,
    activePlayer: 'blue',
    moveCount: 0,
    consecutivePasses: 0,
    gameOver: false,
    winner: null,
    lastMove: null,
    territories: [],
    scores: { blue: 0, red: 0 },
    activeCounts: { blue: 0, red: 0 },
    history: [],
  };
}

function makeSnapshot(state: GameSnapshot): GameSnapshot {
  return {
    grid: cloneGrid(state.grid),
    activePlayer: state.activePlayer,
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

  // Fill any internal islands completely surrounded by `inPocket` via border BFS avoiding `inPocket`.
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

  // Hull H = !outside. Find top-leftmost cell of H.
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

  // Directions: 0=East, 1=South, 2=West, 3=North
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
  let dir = 0; // East along top edge of (startR, startC)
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
    } else if (inHull(rcS.r, rcS.c)) {
      // keep dir
    } else {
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
 * places a soldier. Groups unreached non-active-friendly cells into 4-connected pockets so
 * empty loops are ignored while valid captures lock, score, liberate, and record polygons.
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
  const opponent = opponentOf(activePlayer);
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

      // 4-connected pocket of unreached non-active-friendly cells
      const pocket: Coord[] = [];
      const queue: Coord[] = [{ r, c }];
      visitedInterior[r][c] = true;
      let hasActiveOpponent = false;

      let head = 0;
      while (head < queue.length) {
        const cur = queue[head++];
        pocket.push(cur);
        const curCell = grid[cur.r][cur.c];
        if (isActiveSoldier(curCell, opponent)) {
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

      // Empty Loop: Do nothing—do not shade or lock the region; both players may still deploy inside it.
      if (!hasActiveOpponent) {
        continue;
      }

      // Valid Capture
      let pocketCaptured = 0;
      let pocketLiberated = 0;
      for (const p of pocket) {
        capturedCellSet.add(`${p.r},${p.c}`);
        const cell = grid[p.r][p.c];
        if (cell.soldier === opponent && cell.capturedBy === null) {
          cell.capturedBy = activePlayer;
          pocketCaptured += 1;
          capturedCount += 1;
        } else if (cell.soldier === activePlayer && cell.capturedBy === opponent) {
          cell.capturedBy = null;
          pocketLiberated += 1;
          liberatedCount += 1;
        } else if (cell.soldier === null) {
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

  // Any opponent territory whose interior is completely engulfed by this capture is superseded.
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

export function determineWinner(scores: Record<Player, number>): Player | 'draw' {
  if (scores.blue > scores.red) return 'blue';
  if (scores.red > scores.blue) return 'red';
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
 * Evaluates placing `activePlayer` at `move` (plus optional `extraMove` for 2-ply checks)
 * without cloning CellState objects or tracing perimeter polygons.
 */
export function simulateCaptureCounts(
  grid: CellState[][],
  activePlayer: Player,
  move: Coord,
  extraFriendlyMove?: Coord
): { capturedCount: number; liberatedCount: number; lockedCount: number } {
  const size = grid.length;
  const total = size * size;
  const opponent = opponentOf(activePlayer);
  // 0 = unvisited, 1 = reachable from border, 2 = visited interior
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

        if (isActiveSoldier(cell, opponent)) {
          hasActiveOpponent = true;
          pCap += 1;
        } else if (cell.soldier === activePlayer && cell.capturedBy === opponent) {
          pLib += 1;
        } else if (cell.soldier === null && cell.lockedBy !== activePlayer) {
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

export function applyMove(state: GameState, coord: Coord, nowMs = Date.now()): MoveResult {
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
      reason: targetCell.soldier !== null ? 'Intersection occupied.' : 'Intersection sealed by capture.',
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
  const activePlayer = state.activePlayer;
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

  const { scores, activeCounts } = computeCounts(nextGrid);
  const boardFull = !hasAnyValidMove(nextGrid);
  const gameOver = boardFull;
  const winner = gameOver ? determineWinner(scores) : null;

  return {
    valid: true,
    capture,
    nextState: {
      size: state.size,
      mode: state.mode,
      grid: nextGrid,
      activePlayer: opponentOf(activePlayer),
      moveCount: nextMoveCount,
      consecutivePasses: 0,
      gameOver,
      winner,
      lastMove: { r, c },
      territories: nextTerritories,
      scores,
      activeCounts,
      history: [...state.history, snapshot],
    },
  };
}

export function passTurn(state: GameState): GameState {
  if (state.gameOver) return state;

  const snapshot = makeSnapshot(state);
  const nextPasses = state.consecutivePasses + 1;
  const gameOver = nextPasses >= 2;
  const winner = gameOver ? determineWinner(state.scores) : null;

  return {
    ...state,
    activePlayer: opponentOf(state.activePlayer),
    moveCount: state.moveCount + 1,
    consecutivePasses: nextPasses,
    gameOver,
    winner,
    history: [...state.history, snapshot],
  };
}

export function undoLastMove(state: GameState): GameState {
  if (state.history.length === 0) return state;

  // In vs AI modes, undo back to the human ('blue') player's turn if possible
  let stepsToPop = 1;
  if (state.mode !== 'pvp' && state.history.length >= 2) {
    const prev = state.history[state.history.length - 1];
    if (prev.activePlayer === 'red') {
      stepsToPop = 2;
    }
  }

  const targetIndex = Math.max(0, state.history.length - stepsToPop);
  const restored = makeSnapshot(state.history[targetIndex]);

  return {
    size: state.size,
    mode: state.mode,
    ...restored,
    history: state.history.slice(0, targetIndex),
  };
}
