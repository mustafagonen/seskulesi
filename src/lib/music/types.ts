export const MUSIC_BOT_ID = 'system:music';
export const MUSIC_BOT_NAME = 'Müzik';
export const MAX_QUEUE = 50;
export const MAX_SEARCH_RESULTS = 8;
export const MAX_PLAYLIST_TRACKS = 50;
export const MUSIC_STATE_COLLECTION = 'music';
export const MUSIC_STATE_DOC = 'state';

export interface MusicTrack {
  videoId: string;
  title: string;
  channel: string;
  thumbnail: string;
  durationSec: number;
  durationText: string;
  requestedById: string;
  requestedByName: string;
}

export interface MusicSearchHit {
  videoId: string;
  title: string;
  channel: string;
  thumbnail: string;
  durationSec: number;
  durationText: string;
}

export interface MusicState {
  current: MusicTrack | null;
  queue: MusicTrack[];
  paused: boolean;
  pausedAtSec: number;
  startedAt: number | null;
  version: number;
  /** Süper komutanın oda geneli sessizliği — her istemciyi bağlar. */
  mutedForAll: boolean;
  mutedForAllBy: string | null;
  lastSearch: {
    userId: string;
    query: string;
    results: MusicSearchHit[];
    at: number;
  } | null;
}

export function emptyMusicState(): MusicState {
  return {
    current: null,
    queue: [],
    paused: false,
    pausedAtSec: 0,
    startedAt: null,
    version: 0,
    mutedForAll: false,
    mutedForAllBy: null,
    lastSearch: null,
  };
}

/** `now` sunucu saati olmalı. İstemci kendi Date.now() değerini verirse saat kayması kadar kayar. */
export function elapsedSeconds(state: MusicState, now = Date.now()): number {
  if (!state.current) return 0;
  if (state.paused) return Math.max(0, state.pausedAtSec);
  if (!state.startedAt) return 0;
  return Math.max(0, (now - state.startedAt) / 1000);
}

export type MusicCommand =
  | { kind: 'play'; query: string }
  | { kind: 'playIndex'; index: number }
  | { kind: 'search'; query: string }
  | { kind: 'skip' }
  | { kind: 'stop' }
  | { kind: 'pause' }
  | { kind: 'resume' }
  | { kind: 'queue' }
  | { kind: 'np' }
  | { kind: 'remove'; index: number }
  | { kind: 'muteall' }
  | { kind: 'unmuteall' }
  | { kind: 'random'; mood: string | null }
  | { kind: 'help' }
  | { kind: 'unknown'; raw: string };

export interface MusicCommandResult {
  ok: boolean;
  reply: string;
  error?: string;
  state?: MusicState;
}
