import type { BoardEra, BoardSize, BoardView, GameMode, Language } from '../types/game';

export interface UrlMatchConfig {
  board: BoardSize;
  mode: GameMode;
  view: BoardView;
  era: BoardEra;
  lang: Language;
}

const VALID_BOARDS: readonly BoardSize[] = [9, 13, 19, 25, 31, 39];
const VALID_MODES: readonly GameMode[] = [
  'easy',
  'tactical',
  'advanced',
  'insane',
  'pvp',
  'royale',
  'realtime',
];
const VALID_VIEWS: readonly BoardView[] = ['2d', '3d'];
const VALID_ERAS: readonly BoardEra[] = ['modern', 'classic'];
const VALID_LANGS: readonly Language[] = ['en', 'ru'];

export function parseUrlConfig(search = window.location.search): UrlMatchConfig {
  const params = new URLSearchParams(search);
  const rawBoard = Number(params.get('board'));
  const rawMode = params.get('mode') as GameMode | null;
  const rawView = params.get('view') as BoardView | null;
  const rawEra = params.get('era') as BoardEra | null;
  const rawLang = params.get('lang') as Language | null;

  const board: BoardSize = VALID_BOARDS.includes(rawBoard as BoardSize)
    ? (rawBoard as BoardSize)
    : 25;
  const mode: GameMode =
    rawMode && VALID_MODES.includes(rawMode) ? rawMode : 'tactical';
  const view: BoardView =
    rawView && VALID_VIEWS.includes(rawView) ? rawView : '3d';
  const era: BoardEra =
    rawEra && VALID_ERAS.includes(rawEra) ? rawEra : 'modern';

  let savedLang: Language | null = null;
  try {
    const stored = window.localStorage.getItem('dot-soldiers-lang');
    if (stored === 'en' || stored === 'ru') savedLang = stored;
  } catch {
    // Ignore storage access errors
  }

  const lang: Language =
    rawLang && VALID_LANGS.includes(rawLang) ? rawLang : (savedLang ?? 'en');

  return { board, mode, view, era, lang };
}

export function syncUrlConfig(
  board: BoardSize,
  mode: GameMode,
  view: BoardView,
  era: BoardEra,
  lang: Language = 'en'
): string {
  const url = new URL(window.location.href);
  url.searchParams.set('board', String(board));
  url.searchParams.set('mode', mode);
  if (view === '2d') {
    url.searchParams.set('view', '2d');
  } else {
    url.searchParams.delete('view');
  }
  if (era === 'classic') {
    url.searchParams.set('era', 'classic');
  } else {
    url.searchParams.delete('era');
  }
  if (lang === 'ru') {
    url.searchParams.set('lang', 'ru');
  } else {
    url.searchParams.delete('lang');
  }
  try {
    window.localStorage.setItem('dot-soldiers-lang', lang);
  } catch {
    // Ignore storage access errors
  }
  window.history.replaceState({}, '', url.toString());
  return url.toString();
}
