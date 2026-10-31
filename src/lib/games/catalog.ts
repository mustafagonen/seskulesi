export type GameId = 'kule101';

export interface GameInfo {
  id: GameId;
  name: string;
  short: string;
  seats: number;
  fillBots: boolean;
}

export const GAMES: GameInfo[] = [
  {
    id: 'kule101',
    name: '101Kule',
    short: '101Kule masası',
    seats: 4,
    fillBots: true,
  },
];

export function gameById(id: string) {
  return GAMES.find((g) => g.id === id) || null;
}
