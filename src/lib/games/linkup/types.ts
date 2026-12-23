export type LinkupMode = 'classic' | 'career' | 'country' | 'reverse';
export type BotLevel = 1 | 2 | 3;

export interface LinkupSeat {
  type: 'human' | 'bot' | 'open';
  userId: string;
  name: string;
}

export type Question =
  | { kind: 'classic'; a: string; b: string }
  | { kind: 'career'; pid: string; path: string[]; shown: number; nextAt: number }
  | { kind: 'country'; club: string; country: string }
  | {
      kind: 'reverse'; pid: string; need: number; found: { club: string; by: number }[];
      /** Gösterim için (oyuncu veri seti tarayıcıda yok). */
      name?: string; country?: string; total?: number;
    };

export interface BotPlan {
  /** Botun hamleyi yapacağı zaman (ms). */
  at: number;
  /** Doğru cevap mı verecek yoksa hata mı yapacak. */
  correct: boolean;
}

export interface RoundResult {
  winner: number | null;
  /** Kazanan ya da süre dolunca gösterilen örnek cevaplar. */
  answers: string[];
  by: string;
}

export interface LinkupState {
  version: number;
  phase: 'lobby' | 'playing' | 'roundEnd' | 'finished';
  mode: LinkupMode;
  level: BotLevel;
  hostId: string;
  seats: [LinkupSeat, LinkupSeat];
  score: [number, number];
  round: number;
  q: Question | null;
  roundStartedAt: number;
  deadline: number;
  nextAt: number;
  lockUntil: [number, number];
  wrong: [number, number];
  plan: BotPlan | null;
  result: RoundResult | null;
  winner: number | null;
  used: string[];
  lastText: string;
}

export type LinkupAction =
  | { type: 'join'; name: string }
  | { type: 'sit'; name: string; seat: number }
  | { type: 'leave'; userId: string }
  | { type: 'begin'; mode: LinkupMode; vsBot: boolean; level: BotLevel }
  | { type: 'answer'; id: string }
  | { type: 'hurry' }
  | { type: 'rematch' };
