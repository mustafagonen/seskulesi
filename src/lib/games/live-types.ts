/** Canlı masa akışının sunucu ve istemcide ortak tipleri. */
export type LiveGame = 'okeyplus' | 'kule101' | 'linkup' | 'blackjack' | 'batak' | 'poker';
export const LIVE_GAMES: LiveGame[] = ['okeyplus', 'kule101', 'linkup', 'blackjack', 'batak', 'poker'];

/** Oyuncuların göreceği masa belgesi: eller kapalıdır, `payload` JSON metnidir. */
export type LiveDoc = Record<string, unknown> & { payload: string };

/** Tek bir masanın değişikliği. `doc: null` masanın kalktığını bildirir. */
export interface LivePacket {
  game: LiveGame;
  tableId: string;
  /** Masa başına hep artan damga (yaklaşık sunucu saati, ms). Geç gelen eski paketi eler. */
  rev: number;
  doc: LiveDoc | null;
}

export interface LiveMessage {
  roomId: string;
  at: number;
  /** Boşsa içerik pakete sığmamıştır; istemci listeyi yeniden ister. */
  packets: LivePacket[];
}

export const LIVE_TOPIC = 'games';
