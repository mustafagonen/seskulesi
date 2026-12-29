/** Kart: 0..51 → rank = c % 13 (0 = As … 12 = K), suit = floor(c / 13). */
export interface BJCard {
  c: number;
  /** Animasyon gecikmesi (ms): dağıtım sırası, açılış, krupiyenin çekişleri. */
  o: number;
  /** 1 ise kapalı kart sonradan açıldı (çevirme animasyonu). */
  f?: 1;
}

export type HandResult = 'blackjack' | 'win' | 'push' | 'lose' | 'bust';

export interface BJHand {
  cards: BJCard[];
  bet: number;
  doubled: boolean;
  done: boolean;
  /** Bölünmüş elden geldi (21 blackjack sayılmaz). */
  split: boolean;
  result?: HandResult;
  /** Bu eldeki bahis için kasadan geri dönen toplam fiş. */
  payout?: number;
}

export interface BJSeat {
  userId: string;
  name: string;
  chips: number;
  /** Bu tur için masaya konan bahis (eller dağıtılana kadar). */
  bet: number;
  ready: boolean;
  lastBet: number;
  hands: BJHand[];
  /** null: karar bekliyor, 0: almadı, >0: sigorta bahsi. */
  insurance: number | null;
  /** Son turdaki net kazanç/kayıp. */
  delta: number;
  /** Üst üste pasif geçilen tur (2+ → masadan kalkar). */
  idle: number;
  leaving?: boolean;
}

export type Phase = 'betting' | 'insurance' | 'playing' | 'dealer' | 'payout';

export interface BJState {
  gameId: 'blackjack';
  version: number;
  updatedAt: number;
  phase: Phase;
  /** Masayı kuran: ilk oturan. Kalkınca yetki masadaki bir oyuncuya geçer. */
  hostId: string;
  seats: (BJSeat | null)[];
  dealer: { cards: BJCard[]; hole: boolean; holePos: number };
  /** Deste tohumu; sıra yalnızca sunucudaki gizli anahtarla çözülür. */
  seed: string;
  pos: number;
  round: number;
  shuffled: boolean;
  deadline: number;
  turn: { seat: number; hand: number } | null;
  /** Dağıtım animasyonunun biteceği an. */
  startAt: number;
  dealerAt: number;
  settleAt: number;
  nextAt: number;
  /** Bu geçişte masadan ayrılanlar (sunucu cüzdana yazıp temizler). */
  out: { userId: string; chips: number }[];
  /** Bu geçişte fişi tükenenler (sunucu iflas tablosuna işleyip temizler). */
  broke: { userId: string; name: string }[];
}

/** İflas tablosunun bir satırı. */
export interface BustRow { name: string; count: number; /** Son iflas. */ at: number; me: boolean }
export interface BustBoard { total: number; rows: BustRow[] }

export type BJAction =
  | { type: 'sit'; seat: number; name: string; chips: number }
  | { type: 'leave'; userId: string }
  | { type: 'bet'; amount: number }
  | { type: 'ready' }
  | { type: 'rebuy'; chips: number }
  | { type: 'insurance'; take: boolean }
  | { type: 'hit' }
  | { type: 'stand' }
  | { type: 'double' }
  | { type: 'split' }
  | { type: 'hurry' };

export interface BJCtx {
  deck: (seed: string) => number[];
  newSeed: () => string;
}
