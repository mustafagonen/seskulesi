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
  /** İnsan oyuncu üst üste süreyi kaçırınca bot onun yerine oynar; kendisi bir hamle yapınca geri alır. */
  auto?: boolean;
}

export interface HandResult {
  winner: number | null;
  /** Bitiren okey attıysa ya da çiftle açıp bitirdiyse 2, değilse 1. */
  mult: number;
  add: number[];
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
  /** discard[i] taşını atan koltuk (eski kayıtlarda olmayabilir). */
  discardBy: number[];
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
  /** Her koltuğun üst üste kaçırdığı süre sayısı. */
  missed: number[];
  /** Son bitmiş elin sonucu (puan tablosu için). */
  result: HandResult | null;
}

export type Kule101Action =
  | { type: 'start' }
  | { type: 'drawPile' }
  | { type: 'takeDiscard' }
  | { type: 'discard'; tileId: string }
  | { type: 'open'; groups: Tile[][] }
  | { type: 'meld'; groups: Tile[][] }
  | { type: 'attach'; meldOwner: number; meldId: string; tileId: string; edge?: 'left' | 'right' }
  | { type: 'swap'; meldOwner: number; meldId: string; tileId: string }
  | { type: 'returnDiscard' }
  | { type: 'autoAttach' }
  | { type: 'nextHand' }
  | { type: 'sit'; name: string }
  | { type: 'join'; name: string }
  | { type: 'begin'; fillBots: boolean }
  | { type: 'vacate' }
  | { type: 'endMatch' }
  | { type: 'reset' }
  | { type: 'hurry' }
  | { type: 'leave'; userId: string };
