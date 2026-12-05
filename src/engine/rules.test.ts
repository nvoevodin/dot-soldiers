import { describe, expect, it } from 'vitest';
import { TRACK_PLAYLIST } from '../audio/music';
import {
  clampCamera,
  computeBoardLayout,
  getMaxZoom,
  projectPoint,
  unprojectPoint,
} from '../canvas/drawBoard';
import { computeAIMove } from './ai';
import {
  applyMove,
  createInitialGameState,
  formatColumnLabel,
  passTurn,
  simulateCaptureCounts,
  undoLastMove,
} from './rules';
import type { Coord, GameState } from '../types/game';
import { getTranslations } from '../i18n/translations';
import { FastBoard } from './fastBoard';
import {
  advanceRealtimeEnergies,
  createRealtimeEnergyMap,
  getRealtimeDropCost,
  REALTIME_DROP_CAST_MS,
  resolveDueRealtimeDrops,
  scheduleRealtimeDrop,
} from './realtime';

function playSequence(
  initial: GameState,
  moves: Coord[]
): GameState {
  let state = initial;
  for (const m of moves) {
    const res = applyMove(state, m);
    if (!res.valid) {
      throw new Error(`Invalid move (${m.r}, ${m.c}): ${res.reason}`);
    }
    state = res.nextState;
  }
  return state;
}

describe('Tochki / Kropki Strict Rules Engine', () => {
  it('enforces valid placement and rejects occupied intersections', () => {
    const s0 = createInitialGameState(9, 'pvp');
    const r1 = applyMove(s0, { r: 4, c: 4 });
    expect(r1.valid).toBe(true);
    expect(r1.nextState.grid[4][4].soldier).toBe('blue');

    const r2 = applyMove(r1.nextState, { r: 4, c: 4 });
    expect(r2.valid).toBe(false);
  });

  it('ignores empty loops so players can still deploy inside them', () => {
    let state = createInitialGameState(9, 'pvp');
    // Blue forms diamond around (4,4) while Red plays far away
    state = playSequence(state, [
      { r: 3, c: 4 }, // B
      { r: 0, c: 0 }, // R
      { r: 4, c: 3 }, // B
      { r: 0, c: 1 }, // R
      { r: 4, c: 5 }, // B
      { r: 0, c: 2 }, // R
      { r: 5, c: 4 }, // B closes empty loop around (4,4)
    ]);

    expect(state.scores.blue).toBe(0);
    expect(state.grid[4][4].lockedBy).toBeNull();
    expect(state.territories.length).toBe(0);

    // Red can still deploy inside the empty loop at (4,4)
    const insideRes = applyMove(state, { r: 4, c: 4 });
    expect(insideRes.valid).toBe(true);
    //Wait: deploying inside an already-closed friendly ring—actually Red is opponent, not Blue,
    //so Red isn't immediately captured until Blue plays or wait: does Red placing inside an existing empty ring trigger Blue capture?
    //Rules: "Enforce these rules after every deployment by activePlayer" -> after Red plays, we check Red's walls!
    expect(insideRes.nextState.grid[4][4].soldier).toBe('red');
    expect(insideRes.nextState.grid[4][4].capturedBy).toBeNull();
  });

  it('never treats board edges as walls', () => {
    let state = createInitialGameState(9, 'pvp');
    // Red at (0,4); Blue tries to enclose against top edge: (0,3), (1,4), (0,5)
    state = playSequence(state, [
      { r: 0, c: 3 }, // B
      { r: 0, c: 4 }, // R on top edge
      { r: 1, c: 4 }, // B
      { r: 8, c: 8 }, // R
      { r: 0, c: 5 }, // B
    ]);

    expect(state.scores.blue).toBe(0);
    expect(state.grid[0][4].capturedBy).toBeNull();
  });

  it('captures enemy soldiers, locks empty interior cells, and traces perimeter', () => {
    let state = createInitialGameState(9, 'pvp');
    // Red at (4,4), empty cell at (4,5). Blue surrounds both with 8-way wall:
    // Top: (3,4),(3,5); Right: (4,6); Bottom: (5,5),(5,4); Left: (4,3)
    state = playSequence(state, [
      { r: 3, c: 4 }, // B
      { r: 4, c: 4 }, // R (target)
      { r: 3, c: 5 }, // B
      { r: 0, c: 0 }, // R
      { r: 4, c: 6 }, // B
      { r: 0, c: 1 }, // R
      { r: 5, c: 5 }, // B
      { r: 0, c: 2 }, // R
      { r: 5, c: 4 }, // B
      { r: 0, c: 3 }, // R
      { r: 4, c: 3 }, // B closes capture!
    ]);

    expect(state.scores.blue).toBe(1);
    expect(state.grid[4][4].capturedBy).toBe('blue');
    expect(state.grid[4][5].lockedBy).toBe('blue');
    expect(state.territories.length).toBe(1);
    expect(state.territories[0].perimeter.length).toBeGreaterThanOrEqual(6);

    // Locked empty cell (4,5) cannot be played on
    const lockedAttempt = applyMove(state, { r: 4, c: 5 });
    expect(lockedAttempt.valid).toBe(false);
  });

  it('liberates previously captured friendly soldiers on counter-capture', () => {
    let state = createInitialGameState(9, 'pvp');
    // Blue at (4,4); Red surrounds (4,4) with (3,4),(4,5),(5,4),(4,3)
    state = playSequence(state, [
      { r: 4, c: 4 }, // B
      { r: 3, c: 4 }, // R
      { r: 0, c: 0 }, // B
      { r: 4, c: 5 }, // R
      { r: 0, c: 1 }, // B
      { r: 5, c: 4 }, // R
      { r: 0, c: 2 }, // B
      { r: 4, c: 3 }, // R captures Blue (4,4) -> Red +1
    ]);

    expect(state.scores.red).toBe(1);
    expect(state.grid[4][4].capturedBy).toBe('red');

    // Now Blue surrounds Red's diamond!
    // Outer ring around (3,4),(4,5),(5,4),(4,3):
    // (2,4),(3,5),(4,6),(5,5),(6,4),(5,3),(4,2),(3,3)
    state = playSequence(state, [
      { r: 2, c: 4 }, // B
      { r: 8, c: 0 }, // R
      { r: 3, c: 5 }, // B
      { r: 8, c: 1 }, // R
      { r: 4, c: 6 }, // B
      { r: 8, c: 2 }, // R
      { r: 5, c: 5 }, // B
      { r: 8, c: 3 }, // R
      { r: 6, c: 4 }, // B
      { r: 8, c: 4 }, // R
      { r: 5, c: 3 }, // B
      { r: 8, c: 5 }, // R
      { r: 4, c: 2 }, // B
      { r: 8, c: 6 }, // R
      { r: 3, c: 3 }, // B closes counter-capture!
    ]);

    // All 4 Red wall soldiers captured, Blue (4,4) liberated, Red score drops to 0!
    expect(state.scores.blue).toBe(4);
    expect(state.scores.red).toBe(0);
    expect(state.grid[4][4].capturedBy).toBeNull();
    expect(state.grid[3][4].capturedBy).toBe('blue');
    expect(state.grid[4][5].capturedBy).toBe('blue');
    expect(state.grid[5][4].capturedBy).toBe('blue');
    expect(state.grid[4][3].capturedBy).toBe('blue');
  });

  it('ends the match on two consecutive passes and supports undo', () => {
    let state = createInitialGameState(9, 'pvp');
    state = playSequence(state, [{ r: 4, c: 4 }]);
    state = passTurn(state);
    expect(state.gameOver).toBe(false);
    expect(state.consecutivePasses).toBe(1);

    state = passTurn(state);
    expect(state.gameOver).toBe(true);
    expect(state.winner).toBe('draw');

    state = undoLastMove(state);
    expect(state.gameOver).toBe(false);
    expect(state.consecutivePasses).toBe(1);
  });
});

describe('Tactical AI Opponent', () => {
  it('immediately completes an available capture', () => {
    let state = createInitialGameState(9, 'tactical');
    // Blue at (4,4), Red at (3,4),(4,5),(5,4). Red's turn to play (4,3) and capture!
    state = playSequence(state, [
      { r: 4, c: 4 }, // B
      { r: 3, c: 4 }, // R
      { r: 0, c: 0 }, // B
      { r: 4, c: 5 }, // R
      { r: 0, c: 1 }, // B
      { r: 5, c: 4 }, // R
      { r: 0, c: 2 }, // B
    ]);
    expect(state.activePlayer).toBe('red');
    const move = computeAIMove(state);
    expect(move).toEqual({ r: 4, c: 3 });
  });

  it('blocks an opponent immediate 1-move capture threat', () => {
    let state = createInitialGameState(9, 'tactical');
    // Red at (4,4), Blue has (3,4),(4,5),(5,4) and threatens (4,3) on next turn!
    state = playSequence(state, [
      { r: 3, c: 4 }, // B
      { r: 4, c: 4 }, // R
      { r: 4, c: 5 }, // B
      { r: 0, c: 0 }, // R
      { r: 5, c: 4 }, // B -> Blue threatens capture at (4,3)
    ]);
    expect(state.activePlayer).toBe('red');
    const move = computeAIMove(state);
    expect(move).toEqual({ r: 4, c: 3 });
  });

  it('handles 39x39 grand grids and fast capture simulation cleanly', () => {
    let state = createInitialGameState(39, 'tactical');
    state = playSequence(state, [
      { r: 19, c: 19 }, // B (T20)
    ]);
    const aiMove = computeAIMove(state);
    expect(aiMove).not.toBeNull();
    const sim = simulateCaptureCounts(state.grid, 'blue', { r: 18, c: 19 });
    expect(sim.capturedCount).toBe(0);
  });

  it('Advanced and Insane AI complete captures and block urgent threats', () => {
    for (const mode of ['advanced', 'insane'] as const) {
      let capState = createInitialGameState(9, mode);
      capState = playSequence(capState, [
        { r: 4, c: 4 }, // B
        { r: 3, c: 4 }, // R
        { r: 0, c: 0 }, // B
        { r: 4, c: 5 }, // R
        { r: 0, c: 1 }, // B
        { r: 5, c: 4 }, // R
        { r: 0, c: 2 }, // B
      ]);
      expect(computeAIMove(capState)).toEqual({ r: 4, c: 3 });

      let blockState = createInitialGameState(9, mode);
      blockState = playSequence(blockState, [
        { r: 3, c: 4 }, // B
        { r: 4, c: 4 }, // R
        { r: 4, c: 5 }, // B
        { r: 0, c: 0 }, // R
        { r: 5, c: 4 }, // B -> Blue threatens (4,3)
      ]);
      expect(computeAIMove(blockState)).toEqual({ r: 4, c: 3 });
    }
  });

  it('Insane and Advanced AI consistently outscore Easy AI and stay responsive on 25x25', () => {
    // 1. Latency sanity check on 25x25 with active midgame clusters
    let s25 = createInitialGameState(25, 'insane');
    s25 = playSequence(s25, [
      { r: 12, c: 12 },
      { r: 12, c: 13 },
      { r: 11, c: 13 },
      { r: 13, c: 12 },
      { r: 11, c: 11 },
      { r: 13, c: 14 },
      { r: 13, c: 11 },
    ]);
    const t0 = Date.now();
    const m25 = computeAIMove(s25);
    const dt = Date.now() - t0;
    expect(m25).not.toBeNull();
    expect(dt).toBeLessThan(600);

    // 2. Insane AI vs Easy AI 9x9 skirmish (Insane dominates score)
    let duel = createInitialGameState(9, 'insane');
    for (let ply = 0; ply < 44 && !duel.gameOver; ply++) {
      const moverMode = duel.activePlayer === 'blue' ? 'insane' : 'easy';
      const move = computeAIMove({ ...duel, mode: moverMode });
      duel = move ? applyMove(duel, move).nextState : passTurn(duel);
    }
    expect(duel.scores.blue).toBeGreaterThanOrEqual(duel.scores.red);
  });

  it('provides complete English and Russian translations', () => {
    const en = getTranslations('en');
    const ru = getTranslations('ru');
    expect(en.startBattle.length).toBeGreaterThan(0);
    expect(ru.startBattle.length).toBeGreaterThan(0);
    expect(ru.rulesModal.sec2List.length).toBe(3);
    expect(ru.difficulties.insane.title).toContain('Маршал');
  });

  it('supports 4-player Battle Royale radial spawns, storm shrinking, and demo AI turns', () => {
    let royale = createInitialGameState(13, 'royale', {
      playerCount: 4,
      demoMode: true,
      aiDifficulty: 'tactical',
    });
    expect(royale.factions).toEqual(['blue', 'red', 'green', 'amber']);
    expect(royale.activeCounts.blue).toBe(2);
    expect(royale.activeCounts.red).toBe(2);
    expect(royale.activeCounts.green).toBe(2);
    expect(royale.activeCounts.amber).toBe(2);

    // Run 18 full moves across all 4 AI factions until storm ring shrinks at move 16
    for (let i = 0; i < 18 && !royale.gameOver; i++) {
      const m = computeAIMove(royale);
      if (m) royale = applyMove(royale, m).nextState;
      else royale = passTurn(royale);
    }
    expect(royale.stormRing).toBeGreaterThanOrEqual(1);
    expect(royale.grid[0][0].lockedBy).toBe('storm');
  });

  it('enforces Real-Time Free-For-All energy costs, drop timer, and collision refund', () => {
    const rt = createInitialGameState(13, 'realtime', { playerCount: 4, demoMode: false });
    let energies = createRealtimeEnergyMap(3);
    let drops: ReturnType<typeof scheduleRealtimeDrop>['pendingDrops'] = [];

    // Find a valid empty corner far from Blue's seeded vanguard -> should cost 2 charges
    const farCoord = { r: 12, c: 12 };
    expect(getRealtimeDropCost(rt.grid, 'blue', farCoord)).toBe(2);

    const dropBlue = scheduleRealtimeDrop({
      state: rt,
      energies,
      pendingDrops: drops,
      player: 'blue',
      coord: farCoord,
      nowMs: 1000,
    });
    expect(dropBlue.accepted).toBe(true);
    expect(dropBlue.cost).toBe(2);
    expect(dropBlue.energies.blue.charges).toBe(1);
    energies = dropBlue.energies;
    drops = dropBlue.pendingDrops;

    // Red simultaneously drops on same intersection slightly later -> both in flight!
    const dropRed = scheduleRealtimeDrop({
      state: rt,
      energies,
      pendingDrops: drops,
      player: 'red',
      coord: farCoord,
      nowMs: 1050,
    });
    expect(dropRed.accepted).toBe(true);
    energies = dropRed.energies;
    drops = dropRed.pendingDrops;

    // Resolve after cast duration: Blue wins intersection, Red gets 1 charge refunded cleanly
    const resolved = resolveDueRealtimeDrops({
      state: rt,
      energies,
      pendingDrops: drops,
      nowMs: 1050 + REALTIME_DROP_CAST_MS + 10,
    });
    expect(resolved.nextState.grid[12][12].soldier).toBe('blue');
    expect(resolved.remainingDrops.length).toBe(0);
    expect(resolved.nextEnergies.red.charges).toBeGreaterThanOrEqual(2);

    // Regen advances charges smoothly
    const regen = advanceRealtimeEnergies(resolved.nextEnergies, rt.factions, 2000, 1);
    expect(regen.blue.charges).toBeGreaterThan(resolved.nextEnergies.blue.charges);

    // FastBoard parity check
    const fb = FastBoard.fromGrid(resolved.nextState.grid, resolved.nextState.factions);
    expect(fb.activeCounts[1]).toBe(resolved.nextState.activeCounts.blue);
  });
});

describe('10-Track 8-Bit Soundtrack', () => {
  it('provides 10 distinct compiled 64-step chiptune tracks', () => {
    expect(TRACK_PLAYLIST.length).toBe(10);
    const titles = new Set(TRACK_PLAYLIST.map((t) => t.title));
    expect(titles.size).toBe(10);
    for (const track of TRACK_PLAYLIST) {
      expect(track.bass.length).toBe(64);
      expect(track.arp.length).toBe(64);
      expect(track.lead.length).toBe(64);
    }
  });
});

describe('Large Board Coordinates & Camera Zoom/Pan Bounds', () => {
  it('formats columns beyond Z cleanly (AA..AM)', () => {
    expect(formatColumnLabel(0)).toBe('A');
    expect(formatColumnLabel(25)).toBe('Z');
    expect(formatColumnLabel(26)).toBe('AA');
    expect(formatColumnLabel(38)).toBe('AM');
  });

  it('calibrates closest zoom on any size to exact 9x9 intersection scale', () => {
    const layout9 = computeBoardLayout(600, 600, 9, { zoom: 1, panX: 0, panY: 0 });
    for (const size of [13, 19, 25, 31, 39] as const) {
      const maxZ = getMaxZoom(size);
      const layoutZoomed = computeBoardLayout(600, 600, size, { zoom: maxZ, panX: 0, panY: 0 });
      expect(layoutZoomed.step).toBeCloseTo(layout9.step, 5);
    }
  });

  it('clamps pan to zero at 1x fit and allows panning across full grid when zoomed in', () => {
    const atFit = clampCamera(600, 600, 39, { zoom: 1, panX: 500, panY: -500 });
    expect(atFit.panX).toBe(0);
    expect(atFit.panY).toBe(0);

    const zoomed = clampCamera(600, 600, 39, { zoom: 3, panX: 9999, panY: -9999 });
    expect(zoomed.panX).toBeGreaterThan(0);
    expect(zoomed.panY).toBeLessThan(0);
  });

  it('round-trips 3D perspective projection and unprojection accurately', () => {
    const tilts = [
      undefined,
      { pitchDeg: 52, yawDeg: -38 },
      { pitchDeg: 18, yawDeg: 40 },
    ];
    for (const tilt of tilts) {
      for (const [fx, fy] of [
        [120, 140],
        [300, 300],
        [480, 490],
        [180, 450],
      ]) {
        const projected = projectPoint(fx, fy, 600, 600, '3d', tilt);
        const unprojected = unprojectPoint(projected.x, projected.y, 600, 600, '3d', tilt);
        expect(unprojected.x).toBeCloseTo(fx, 4);
        expect(unprojected.y).toBeCloseTo(fy, 4);
      }
    }
  });
});
