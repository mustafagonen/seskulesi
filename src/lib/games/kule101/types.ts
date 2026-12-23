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
  /** El katsayısı: normal 1, okeyle / çiftle / elden bitiş 2, ikisi birden 4. */
  mult: number;
  /** Bu elde yazboza işlenen puan (cezalar dahil). */
  add: number[];
  /** Katlanmayan +101 cezaları: işlek taş ve bitirmeden atılan okey. */
  fines: number[];
  /** Cezaların sebepleri, koltuk başına. */
  notes?: string[][];
  okeyOut?: boolean;
  elden?: boolean;
  pairsOut?: boolean;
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
  /** Açılış puanı. Seride sayı, çiftte çift adedi. Açmamışsa 0. */
  openPoints: number[];
  table: Meld[][];
  totals: number[];
  /** Eski kayıt. Artık el sayısı `handLimit` ile belirlenir. */
  limit: number;
  /** Seçilen el sayısı. Bu kadar el bitince sıralama yapılır. */
  handLimit: number;
  /** Her yeni dağıtımda artar; ıstaka bu değere göre yeniden dizilir. */
  dealId: number;
  /** Bitmiş ellerin yazboz satırları. Her satır dört oyuncunun o el puanı. */
  sheet: number[][];
  /** Bu elde yazılmış, el sonunda eklenecek +101 cezaları. */
  penalties: number[];
  /** Bu eldeki cezaların kısa sebepleri, koltuk başına. */
  penaltyNotes: string[][];
  /** Bu turda eli açtıysa true. Elden bitişi ayırmak için. */
  freshOpen: boolean[];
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
  | { type: 'sit'; name: string; seat?: number }
  | { type: 'join'; name: string }
  | { type: 'begin'; fillBots: boolean; hands?: number }
  | { type: 'vacate' }
  | { type: 'endMatch' }
  | { type: 'reset' }
  | { type: 'hurry' }
  | { type: 'leave'; userId: string };
