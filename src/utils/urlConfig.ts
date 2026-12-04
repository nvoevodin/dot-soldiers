import type { BoardSize, BoardView, GameMode } from '../types/game';

export interface UrlMatchConfig {
  board: BoardSize;
  mode: GameMode;
  view: BoardView;
}

const VALID_BOARDS: readonly BoardSize[] = [9, 13, 19, 25, 31, 39];
const VALID_MODES: readonly GameMode[] = ['easy', 'tactical', 'advanced', 'insane', 'pvp'];
const VALID_VIEWS: readonly BoardView[] = ['2d', '3d'];

export function parseUrlConfig(search = window.location.search): UrlMatchConfig {
  const params = new URLSearchParams(search);
  const rawBoard = Number(params.get('board'));
  const rawMode = params.get('mode') as GameMode | null;
  const rawView = params.get('view') as BoardView | null;

  const board: BoardSize = VALID_BOARDS.includes(rawBoard as BoardSize)
    ? (rawBoard as BoardSize)
    : 13;
  const mode: GameMode =
    rawMode && VALID_MODES.includes(rawMode) ? rawMode : 'tactical';
  const view: BoardView =
    rawView && VALID_VIEWS.includes(rawView) ? rawView : '2d';

  return { board, mode, view };
}

export function syncUrlConfig(board: BoardSize, mode: GameMode, view: BoardView): string {
  const url = new URL(window.location.href);
  url.searchParams.set('board', String(board));
  url.searchParams.set('mode', mode);
  if (view === '3d') {
    url.searchParams.set('view', '3d');
  } else {
    url.searchParams.delete('view');
  }
  window.history.replaceState({}, '', url.toString());
  return url.toString();
}
