/**
 * No-Limit Texas Hold'em.
 * Kart: c = suit * 13 + rank. suit: 0 ♠, 1 ♥, 2 ♦, 3 ♣. rank: 0 = 2 … 12 = As. Gizli kart: -1.
 */
export type PokerMode = 'cash' | 'tournament';
export type Street = 'preflop' | 'flop' | 'turn' | 'river';
/**
 * lobby: oyuncu bekleniyor · betting: sıra bir oyuncuda · deal: bahis turu kapandı, sıradaki kartlar açılacak
 * (herkes all-in ise kartlar tek tek açılır) · handEnd: kazananlar belli, pot dağıtılıyor · finished: turnuva bitti.
 */
export type Phase = 'lobby' | 'betting' | 'deal' | 'handEnd' | 'finished';
export type MoveKind = 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'allin' | 'sb' | 'bb';

export interface PokerSeat {
  type: 'human' | 'bot' | 'open';
  userId: string;
  name: string;
  /** Üst üste süre aşımı. 2 olunca oyuncu "uzakta" sayılır: kısa sürede pas/fold yapılır. */
  idle: number;
  auto?: boolean;
  stack: number;
  /** Nakit oyunda masaya konan toplam fiş (alınan her yeni fiş eklenir). Kâr = stack - invested. */
  invested: number;
  /** Turnuvada elendi. */
  out?: boolean;
  /** Turnuva sıralaması (1 = şampiyon). */
  place?: number;
  /** Bot karakteri: 0 sıkı, 1 dengeli, 2 gevşek-agresif, 3 blöfçü. */
  style?: number;
}

export interface LastMove {
  kind: MoveKind;
  /** Bu hamleden sonra oyuncunun bu turdaki toplam bahsi. */
  to: number;
  at: number;
}

export interface PotShare {
  amount: number;
  /** Bu pota hak kazanan koltuklar. */
  eligible: number[];
  winners: number[];
  /** Kazanan elin adı (rakipsiz kazanılırsa boş). */
  hand: string;
  /** Kazanan beş kart (rakipsiz kazanılırsa boş). */
  best: number[];
}

export interface HandResult {
  pots: PotShare[];
  /** Bu eldeki net kazanç/kayıp (koltuk başına). */
  net: number[];
  /** Herkes fold etti, kartlar açılmadı. */
  uncontested: boolean;
  /** Showdown'da her oyuncunun el adı. */
  names: (string | null)[];
}

export interface HandLog {
  hand: number;
  board: number[];
  winners: number[];
  amount: number;
  name: string;
  net: number[];
}

export interface PokerState {
  gameId: 'poker';
  version: number;
  updatedAt: number;
  mode: PokerMode;
  phase: Phase;
  hostId: string;
  seats: PokerSeat[];
  /** Kapalı kartlar. Herkese açık görünümde başkalarınınki -1 (açılmadıysa). Elde olmayan ya da fold eden: []. */
  holes: number[][];
  /** Dağıtılmamış deste. Yalnızca gizli belgede durur. */
  deck: number[];
  board: number[];
  /** Yanan kart sayısı (görsel). */
  burned: number;
  dealId: number;
  handNo: number;
  button: number;
  sbSeat: number;
  bbSeat: number;
  sb: number;
  bb: number;
  level: number;
  street: Street;
  inHand: boolean[];
  folded: boolean[];
  allIn: boolean[];
  /** Bu bahis turundaki bahisler. */
  bets: number[];
  /** Bu elde ortaya konan toplam (bahisler dahil). */
  committed: number[];
  /** Önceki turlardan toplanan fişler. */
  pot: number;
  turn: number;
  currentBet: number;
  /** Son tam artırmanın büyüklüğü (en az büyük kör). */
  minRaise: number;
  lastAggressor: number;
  acted: boolean[];
  last: (LastMove | null)[];
  /** Kartları herkese açılmış koltuklar. */
  shown: boolean[];
  result: HandResult | null;
  log: HandLog[];
  buyIn: number;
  /** Turnuvada körler kaç elde bir yükselir. */
  levelHands: number;
  deadline: number;
  botAt: number;
  nextAt: number;
  lastText: string;
  /** Kısa süreli masa olayı (blöf gösterildi vb.). */
  flash: { text: string; seat: number; at: number } | null;
}

export type PokerAction =
  | { type: 'join'; name: string }
  | { type: 'sit'; name: string; seat?: number }
  | { type: 'leave'; userId: string }
  | { type: 'begin'; mode: PokerMode; size: number; fillBots: boolean }
  | { type: 'move'; kind: 'fold' | 'check' | 'call' | 'raise' | 'allin'; to?: number }
  | { type: 'show' }
  | { type: 'rematch' }
  | { type: 'resume' }
  | { type: 'hurry' };
