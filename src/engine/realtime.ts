import { applyMove, createZeroPlayerRecord, isActiveSoldier, isValidPlacement } from './rules';
import type {
  CellState,
  Coord,
  GameState,
  MoveResult,
  PendingDrop,
  Player,
  RealTimePlayerEnergy,
} from '../types/game';

export const REALTIME_MAX_CHARGES = 5;
export const REALTIME_INITIAL_CHARGES = 3;
export const REALTIME_REGEN_MS = 1400;
export const REALTIME_DROP_CAST_MS = 650;
export const REALTIME_MATCH_SECONDS = 120;

export type RealtimeEnergyMap = Record<Player, RealTimePlayerEnergy>;

export function createRealtimeEnergyMap(
  initialCharges = REALTIME_INITIAL_CHARGES
): RealtimeEnergyMap {
  return {
    blue: { charges: initialCharges, regenProgress: 0 },
    red: { charges: initialCharges, regenProgress: 0 },
    green: { charges: initialCharges, regenProgress: 0 },
    amber: { charges: initialCharges, regenProgress: 0 },
    violet: { charges: initialCharges, regenProgress: 0 },
    cyan: { charges: initialCharges, regenProgress: 0 },
  };
}

export function advanceRealtimeEnergies(
  current: RealtimeEnergyMap,
  factions: readonly Player[],
  dtMs: number,
  speedMult = 1
): RealtimeEnergyMap {
  if (dtMs <= 0) return current;
  const gain = (dtMs * speedMult) / REALTIME_REGEN_MS;
  let changed = false;
  const next = { ...current };

  for (const p of factions) {
    const cur = current[p];
    if (cur.charges >= REALTIME_MAX_CHARGES) {
      if (cur.regenProgress !== 0) {
        next[p] = { charges: REALTIME_MAX_CHARGES, regenProgress: 0 };
        changed = true;
      }
      continue;
    }
    let totalProg = cur.regenProgress + gain;
    let added = Math.floor(totalProg);
    let remProg = totalProg - added;
    let nextCharges = Math.min(REALTIME_MAX_CHARGES, cur.charges + added);
    if (nextCharges >= REALTIME_MAX_CHARGES) {
      nextCharges = REALTIME_MAX_CHARGES;
      remProg = 0;
    }
    if (nextCharges !== cur.charges || Math.abs(remProg - cur.regenProgress) > 0.001) {
      next[p] = { charges: nextCharges, regenProgress: remProg };
      changed = true;
    }
  }

  return changed ? next : current;
}

/**
 * Computes deployment cost in Real-Time Free-For-All:
 * - 1 Charge when reinforcing near existing active soldiers (Chebyshev distance <= 3) or when army has 0 active units.
 * - 2 Charges for long-range across-map ambushes (curbs teleport spam while keeping flanking open).
 */
export function getRealtimeDropCost(
  grid: CellState[][],
  player: Player,
  coord: Coord
): number {
  const size = grid.length;
  let hasAnyFriendly = false;
  const rMin = Math.max(0, coord.r - 3);
  const rMax = Math.min(size - 1, coord.r + 3);
  const cMin = Math.max(0, coord.c - 3);
  const cMax = Math.min(size - 1, coord.c + 3);

  for (let nr = rMin; nr <= rMax; nr++) {
    for (let nc = cMin; nc <= cMax; nc++) {
      if (isActiveSoldier(grid[nr][nc], player)) {
        return 1;
      }
    }
  }

  for (let r = 0; r < size && !hasAnyFriendly; r++) {
    for (let c = 0; c < size; c++) {
      if (isActiveSoldier(grid[r][c], player)) {
        hasAnyFriendly = true;
        break;
      }
    }
  }

  return hasAnyFriendly ? 2 : 1;
}

export function scheduleRealtimeDrop(params: {
  state: GameState;
  energies: RealtimeEnergyMap;
  pendingDrops: PendingDrop[];
  player: Player;
  coord: Coord;
  nowMs: number;
  speedMult?: number;
}): {
  accepted: boolean;
  reason?: string;
  cost: number;
  energies: RealtimeEnergyMap;
  pendingDrops: PendingDrop[];
} {
  const { state, energies, pendingDrops, player, coord, nowMs, speedMult = 1 } = params;
  if (state.gameOver) {
    return { accepted: false, reason: 'Match over', cost: 0, energies, pendingDrops };
  }

  const { r, c } = coord;
  if (r < 0 || r >= state.size || c < 0 || c >= state.size) {
    return { accepted: false, reason: 'Out of bounds', cost: 0, energies, pendingDrops };
  }
  if (!isValidPlacement(state.grid[r][c])) {
    return { accepted: false, reason: 'Blocked square', cost: 0, energies, pendingDrops };
  }

  const alreadyQueued = pendingDrops.some(
    (d) => d.player === player && d.coord.r === r && d.coord.c === c
  );
  if (alreadyQueued) {
    return { accepted: false, reason: 'Drop already in flight', cost: 0, energies, pendingDrops };
  }

  const cost = getRealtimeDropCost(state.grid, player, coord);
  const playerEnergy = energies[player];
  if (playerEnergy.charges < cost) {
    return { accepted: false, reason: 'Insufficient charges', cost, energies, pendingDrops };
  }

  const castMs = Math.round(REALTIME_DROP_CAST_MS / Math.max(0.5, speedMult));
  const drop: PendingDrop = {
    id: `${player}-${nowMs}-${r}-${c}-${Math.random().toString(36).slice(2, 6)}`,
    player,
    coord,
    placedAtMs: nowMs,
    landsAtMs: nowMs + castMs,
  };

  const nextEnergies: RealtimeEnergyMap = {
    ...energies,
    [player]: {
      charges: playerEnergy.charges - cost,
      regenProgress: playerEnergy.regenProgress,
    },
  };

  return {
    accepted: true,
    cost,
    energies: nextEnergies,
    pendingDrops: [...pendingDrops, drop],
  };
}

export function resolveDueRealtimeDrops(params: {
  state: GameState;
  energies: RealtimeEnergyMap;
  pendingDrops: PendingDrop[];
  nowMs: number;
}): {
  nextState: GameState;
  nextEnergies: RealtimeEnergyMap;
  remainingDrops: PendingDrop[];
  landed: { player: Player; coord: Coord; result: MoveResult }[];
} {
  const { state, energies, pendingDrops, nowMs } = params;
  const due: PendingDrop[] = [];
  const remaining: PendingDrop[] = [];

  for (const drop of pendingDrops) {
    if (drop.landsAtMs <= nowMs) due.push(drop);
    else remaining.push(drop);
  }

  if (due.length === 0) {
    return { nextState: state, nextEnergies: energies, remainingDrops: pendingDrops, landed: [] };
  }

  due.sort((a, b) => a.placedAtMs - b.placedAtMs);

  let curState = state;
  let curEnergies = { ...energies };
  const landed: { player: Player; coord: Coord; result: MoveResult }[] = [];

  for (const drop of due) {
    if (curState.gameOver) break;
    const res = applyMove(curState, drop.coord, drop.landsAtMs, drop.player);
    if (res.valid) {
      curState = res.nextState;
      landed.push({ player: drop.player, coord: drop.coord, result: res });
    } else {
      // Tie collision: refund 1 charge cleanly if another player's drop landed first
      const cur = curEnergies[drop.player];
      curEnergies = {
        ...curEnergies,
        [drop.player]: {
          charges: Math.min(REALTIME_MAX_CHARGES, cur.charges + 1),
          regenProgress: cur.regenProgress,
        },
      };
    }
  }

  // Also check elimination counts across realtime if a player reached 0 active soldiers & 0 charges? No, keep clock-driven!
  return {
    nextState: curState,
    nextEnergies: curEnergies,
    remainingDrops: remaining,
    landed,
  };
}

export { createZeroPlayerRecord };
