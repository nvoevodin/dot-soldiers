export type Player = 'blue' | 'red';

export type GameMode = 'easy' | 'tactical' | 'advanced' | 'insane' | 'pvp';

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
  lockedBy: Player | null;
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

export interface GameSnapshot {
  grid: CellState[][];
  activePlayer: Player;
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
