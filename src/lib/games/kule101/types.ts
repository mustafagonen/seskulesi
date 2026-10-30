import type { Tile } from './tiles';

export type OpenMode = 'series' | 'pairs' | null;

export interface Meld {
  id: string;
  type: 'run' | 'set' | 'pair';
  tiles: Tile[];
}

export interface SeatPlayer {
  seat: number;
  type: 'human' | 'bot' | 'open';
  userId: string;
  name: string;
}

export interface Kule101State {
  phase: 'lobby' | 'playing' | 'finished';
  hostId: string;
  seats: SeatPlayer[];
  dealer: number;
  turn: number;
  mustDiscard: boolean;
  drewFromDiscard: boolean;
  indicator: Tile | null;
  pile: Tile[];
  discard: Tile[];
  hands: Tile[][];
  opened: boolean[];
  openMode: OpenMode[];
  table: Meld[][];
  totals: number[];
  handNo: number;
  turnDeadline: number;
  lastDrawnId: string | null;
  lastText: string;
  version: number;
}

export type Kule101Action =
  | { type: 'start' }
  | { type: 'drawPile' }
  | { type: 'takeDiscard' }
  | { type: 'discard'; tileId: string }
  | { type: 'open'; groups: Tile[][] }
  | { type: 'attach'; meldOwner: number; meldId: string; tileId: string; edge?: 'left' | 'right' }
  | { type: 'autoAttach' }
  | { type: 'nextHand' }
  | { type: 'sit'; name: string }
  | { type: 'join'; name: string }
  | { type: 'begin'; fillBots: boolean }
  | { type: 'vacate' }
  | { type: 'endMatch' }
  | { type: 'hurry' }
  | { type: 'leave'; userId: string };
