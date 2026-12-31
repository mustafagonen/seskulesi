/** Kart: c = suit * 13 + rank. suit: 0 ♠, 1 ♥, 2 ♦, 3 ♣. rank: 0 = 2 … 12 = As. Gizli kart: -1. */
export type Suit = 0 | 1 | 2 | 3;
export type BatakMode = 'single' | 'team';
export type Phase = 'lobby' | 'bidding' | 'trump' | 'playing' | 'trickEnd' | 'handEnd' | 'finished';

export interface BatakSeat {
  type: 'human' | 'bot' | 'open';
  userId: string;
  name: string;
  /** Üst üste süre aşımı. 2 olunca oyuncu "oto" moduna geçer: koltuğu onda kalır, kısa sürede yerine oynanır. */
  idle: number;
  auto?: boolean;
}

export interface Contract {
  seat: number;
  bid: number;
  trump: Suit | null;
}

export interface HandLog {
  round: number;
  bidder: number;
  bid: number;
  trump: Suit;
  tricks: number[];
  made: boolean;
  delta: number[];
}

export interface BatakState {
  gameId: 'batak';
  version: number;
  updatedAt: number;
  mode: BatakMode;
  phase: Phase;
  hostId: string;
  seats: BatakSeat[];
  /** Herkese açık görünümde başkalarının kartları -1'dir. */
  hands: number[][];
  dealId: number;
  dealer: number;
  round: number;
  totalRounds: number;
  /** null: henüz söylemedi, 0: pas (pas geçen bir daha söyleyemez). İhale, tek kişi kalana kadar döner. */
  bids: (number | null)[];
  bidTurn: number;
  high: { seat: number; bid: number } | null;
  contract: Contract | null;
  trick: { seat: number; card: number }[];
  leader: number;
  turn: number;
  trickNo: number;
  tricksWon: number[];
  /** Koz bir önceki elde oynandı mı (tekli oyunda kozla çıkılabilir). */
  broken: boolean;
  lastTrick: { cards: { seat: number; card: number }[]; winner: number } | null;
  /** Bu elde kapanan eller, sırayla (kazananın önünde kapalı deste olarak durur). */
  history: { cards: { seat: number; card: number }[]; winner: number }[];
  played: number[];
  score: number[];
  log: HandLog[];
  deadline: number;
  botAt: number;
  nextAt: number;
  winners: number[];
  lastText: string;
}

export type BatakAction =
  | { type: 'join'; name: string }
  | { type: 'sit'; name: string; seat?: number }
  | { type: 'leave'; userId: string }
  | { type: 'begin'; mode: BatakMode; rounds: number; fillBots: boolean }
  | { type: 'bid'; amount: number }
  | { type: 'trump'; suit: Suit }
  | { type: 'play'; card: number }
  | { type: 'rematch' }
  | { type: 'resume' }
  | { type: 'hurry' };
