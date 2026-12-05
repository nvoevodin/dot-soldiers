export type Player = 'blue' | 'red' | 'green' | 'amber' | 'violet' | 'cyan';

export const ALL_PLAYERS: readonly Player[] = [
  'blue',
  'red',
  'green',
  'amber',
  'violet',
  'cyan',
];

export type GameMode =
  | 'easy'
  | 'tactical'
  | 'advanced'
  | 'insane'
  | 'pvp'
  | 'royale'
  | 'realtime';

export type AIDifficulty = 'easy' | 'tactical' | 'advanced' | 'insane';

export type BoardSize = 9 | 13 | 19 | 25 | 31 | 39;

export type BoardView = '2d' | '3d';

export type BoardEra = 'modern' | 'classic';

export type Language = 'en' | 'ru';

export interface Coord {
  r: number;
  c: number;
}

export interface CellState {
  soldier: Player | null;
  capturedBy: Player | null;
  lockedBy: Player | 'storm' | null;
}

export interface TerritoryPolygon {
  id: string;
  owner: Player;
  /** Interior intersections sealed by this territory */
  cells: Coord[];
  /** Ordered boundary wall coordinates for rendering the shaded polygon */
  perimeter: Coord[];
  createdAtMove: number;
  createdAtTime: number;
  capturedCount: number;
  liberatedCount: number;
}

export interface DeploymentEffect {
  coord: Coord;
  player: Player;
  startedAt: number;
  isCapture: boolean;
}

export interface PendingDrop {
  id: string;
  player: Player;
  coord: Coord;
  placedAtMs: number;
  landsAtMs: number;
}

export interface RealTimePlayerEnergy {
  charges: number;
  regenProgress: number; // 0..1 towards next charge
}

export interface GameSnapshot {
  grid: CellState[][];
  activePlayer: Player;
  factions: Player[];
  eliminatedPlayers: Player[];
  stormRing: number;
  moveCount: number;
  consecutivePasses: number;
  gameOver: boolean;
  winner: Player | 'draw' | null;
  lastMove: Coord | null;
  territories: TerritoryPolygon[];
  scores: Record<Player, number>;
  activeCounts: Record<Player, number>;
}

export interface GameState extends GameSnapshot {
  size: BoardSize;
  mode: GameMode;
  demoMode: boolean;
  aiDifficulty: AIDifficulty;
  history: GameSnapshot[];
}

export interface CaptureResolution {
  capturedCount: number;
  liberatedCount: number;
  lockedCount: number;
  newTerritories: TerritoryPolygon[];
  removedTerritoryIds: string[];
}

export interface MoveResult {
  valid: boolean;
  reason?: string;
  nextState: GameState;
  capture: CaptureResolution;
}

export interface MatchLaunchOptions {
  size: BoardSize;
  mode: GameMode;
  playerCount?: number; // 2..6 for royale / realtime
  demoMode?: boolean;
  aiDifficulty?: AIDifficulty;
}
