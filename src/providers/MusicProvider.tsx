'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { useSession } from 'next-auth/react';
import { db } from '@/lib/firebase';
import { useVoiceGlobal } from '@/providers/VoiceProvider';
import { isSuper } from '@/lib/roles';
import { emptyMusicState, MUSIC_STATE_COLLECTION, MUSIC_STATE_DOC, type MusicState } from '@/lib/music/types';

const LS_VOL = 'seskulesi.music.volume';
const LS_MUTE = 'seskulesi.music.muted';

function readLocalVolume(): number {
  if (typeof window === 'undefined') return 80;
  const n = Number(window.localStorage.getItem(LS_VOL));
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 80;
}

function readLocalMuted(): boolean {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(LS_MUTE) === '1';
}

interface MusicContextValue {
  roomId: string | null;
  state: MusicState;
  unlocked: boolean;
  unlock: () => void;
  localVolume: number;
  setLocalVolume: (v: number) => void;
  localMuted: boolean;
  setLocalMuted: (v: boolean) => void;
  canMuteAll: boolean;
  playerMuted: boolean;
  playerVolume: number;
  onTrackEnded: (videoId: string, version: number) => void;
  sendCommand: (text: string) => Promise<{ ok: boolean; error?: string }>;
}

const MusicContext = createContext<MusicContextValue>({
  roomId: null,
  state: emptyMusicState(),
  unlocked: false,
  unlock: () => {},
  localVolume: 80,
  setLocalVolume: () => {},
  localMuted: false,
  setLocalMuted: () => {},
  canMuteAll: false,
  playerMuted: false,
  playerVolume: 80,
  onTrackEnded: () => {},
  sendCommand: async () => ({ ok: false }),
});

export function MusicProvider({ children }: { children: React.ReactNode }) {
  const { activeRoomId, isDeafened } = useVoiceGlobal();
  const { data: session } = useSession();
  const [state, setState] = useState<MusicState>(emptyMusicState());
  const [unlocked, setUnlocked] = useState(false);
  const [localVolume, setLocalVolumeState] = useState(readLocalVolume);
  const [localMuted, setLocalMutedState] = useState(readLocalMuted);

  useEffect(() => {
    if (!activeRoomId || !db) {
      const t = setTimeout(() => setState(emptyMusicState()), 0);
      return () => clearTimeout(t);
    }
    const ref = doc(db, 'rooms', activeRoomId, MUSIC_STATE_COLLECTION, MUSIC_STATE_DOC);
    return onSnapshot(ref, (snap) => {
      if (!snap.exists()) {
        setState(emptyMusicState());
        return;
      }
      const d = snap.data();
      setState({
        current: d.current ?? null,
        queue: Array.isArray(d.queue) ? d.queue : [],
        paused: !!d.paused,
        pausedAtSec: Number(d.pausedAtSec) || 0,
        startedAt: typeof d.startedAt === 'number' ? d.startedAt : null,
        version: Number(d.version) || 0,
        mutedForAll: !!d.mutedForAll,
        mutedForAllBy: typeof d.mutedForAllBy === 'string' ? d.mutedForAllBy : null,
        lastSearch: d.lastSearch ?? null,
      });
    }, () => setState(emptyMusicState()));
  }, [activeRoomId]);

  const unlock = useCallback(() => setUnlocked(true), []);

  const setLocalVolume = useCallback((v: number) => {
    const next = Math.min(100, Math.max(0, Math.round(v)));
    setLocalVolumeState(next);
    try { window.localStorage.setItem(LS_VOL, String(next)); } catch { /* boş */ }
  }, []);

  const setLocalMuted = useCallback((v: boolean) => {
    setLocalMutedState(v);
    try { window.localStorage.setItem(LS_MUTE, v ? '1' : '0'); } catch { /* boş */ }
  }, []);

  const sendCommand = useCallback(async (text: string) => {
    if (!activeRoomId) return { ok: false, error: 'Oda yok.' };
    setUnlocked(true);
    const res = await fetch('/api/music/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomId: activeRoomId, text, action: 'command' }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: json.error || json.reply || 'Komut başarısız.' };
    return { ok: true };
  }, [activeRoomId]);

  const onEnded = useCallback((videoId: string, version: number) => {
    if (!activeRoomId) return;
    fetch('/api/music/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomId: activeRoomId, action: 'advance', videoId, version }),
    }).catch(() => {});
  }, [activeRoomId]);

  const canMuteAll = isSuper(session?.user?.email);
  const playerMuted = localMuted || isDeafened || state.mutedForAll;
  const playerVolume = playerMuted ? 0 : localVolume;

  const value = useMemo<MusicContextValue>(() => ({
    roomId: activeRoomId,
    state,
    unlocked,
    unlock,
    localVolume,
    setLocalVolume,
    localMuted,
    setLocalMuted,
    canMuteAll,
    playerMuted,
    playerVolume,
    onTrackEnded: onEnded,
    sendCommand,
  }), [activeRoomId, state, unlocked, unlock, localVolume, setLocalVolume, localMuted, setLocalMuted, canMuteAll, playerMuted, playerVolume, onEnded, sendCommand]);

  return (
    <MusicContext.Provider value={value}>
      {children}
    </MusicContext.Provider>
  );
}

export const useMusic = () => useContext(MusicContext);
