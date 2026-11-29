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

export interface OkeyPlusState {
  phase: 'lobby' | 'playing' | 'finished';
  hostId: string;
  seats: SeatPlayer[];
  /** Kartları dağıtacak oyuncunun oturma yeri (0-3) */
  dealer: number;
  /** Sırası olan oyuncunun oturma yeri (0-3) */
  turn: number;
  /** true = oyuncunun taş atması gerekiyor */
  mustDiscard: boolean;
  /** true = oyuncu atılan yığından taş aldı */
  drewFromDiscard: boolean;
  /** Gösterge taşı */
  indicator: Tile | null;
  /** Çekme yığını */
  pile: Tile[];
  /** Atma yığını (son atılan en üstte) */
  discard: Tile[];
  /** Her oyuncunun eli (4 element) */
  hands: Tile[][];
  /** Her oyuncunun açıp açmadığı */
  opened: boolean[];
  /** Her oyuncunun açılış modu */
  openMode: OpenMode[];
  /** Ortadaki perler (her oyuncu için ayrı dizi) */
  table: Meld[][];
  /** Her oyuncunun toplam puanı */
  totals: number[];
  /** Kaçıncı el (1-11) */
  handNo: number;
  /** Sıranın dolacağı timestamp */
  turnDeadline: number;
  /** En son çekilen taşın id'si (discard kuralı için) */
  lastDrawnId: string | null;
  /** Durum mesajı */
  lastText: string;
  /** State versiyonu (optimistic lock) */
  version: number;
}

export type OkeyPlusAction =
  | { type: 'join'; name: string }
  | { type: 'vacate' }
  | { type: 'begin'; fillBots: boolean }
  | { type: 'sit'; name: string }
  | { type: 'drawPile' }
  | { type: 'takeDiscard' }
  | { type: 'returnDiscard' }
  | { type: 'discard'; tileId: string }
  | { type: 'open'; groups: Tile[][] }
  | { type: 'attach'; meldOwner: number; meldId: string; tileId: string; edge?: 'left' | 'right' }
  | { type: 'autoAttach' }
  | { type: 'nextHand' }
  | { type: 'endMatch' }
  | { type: 'reset' }
  | { type: 'hurry' }
  | { type: 'leave'; userId: string };
