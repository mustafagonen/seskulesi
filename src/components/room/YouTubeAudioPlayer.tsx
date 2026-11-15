'use client';

import React, { useEffect, useRef } from 'react';
import type { MusicState } from '@/lib/music/types';
import { elapsedSeconds } from '@/lib/music/types';

interface YTPlayer {
  loadVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getPlayerState: () => number;
  setVolume: (vol: number) => void;
  mute: () => void;
  unMute: () => void;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (el: HTMLElement | string, opts: Record<string, unknown>) => YTPlayer;
  PlayerState: { ENDED: number; PLAYING: number; PAUSED: number; BUFFERING: number };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiReady: Promise<YTNamespace> | null = null;

function loadYouTubeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined') return Promise.reject(new Error('window yok'));
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!apiReady) {
    apiReady = new Promise((resolve, reject) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prev?.();
        if (window.YT) resolve(window.YT);
        else reject(new Error('YouTube IFrame API yüklenemedi'));
      };
      if (!document.querySelector('script[data-yt-iframe]')) {
        const s = document.createElement('script');
        s.src = 'https://www.youtube.com/iframe_api';
        s.async = true;
        s.dataset.ytIframe = '1';
        s.onerror = () => reject(new Error('YouTube IFrame API script hatası'));
        document.head.appendChild(s);
      }
    });
  }
  return apiReady;
}

interface Props {
  state: MusicState;
  roomId: string;
  unlocked: boolean;
  muted: boolean;
  volume: number;
  onEnded: (videoId: string, version: number) => void;
  serverNow: () => number;
}

const HARD_DRIFT = 0.5;

/**
 * Ortak konum: startedAt / pausedAtSec sunucu saatine göredir.
 * İstemci kendi saatiyle değil, ölçülen sunucu saatiyle hizalanır.
 * Duraklatma ve devam aynı saniyeye oturtulur. Buffer sırasında seek yapılmaz.
 */
export function YouTubeAudioPlayer({ state, roomId, unlocked, muted, volume, onEnded, serverNow }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const readyRef = useRef(false);
  const loadedKeyRef = useRef('');
  const endedForRef = useRef('');
  const endedAtRef = useRef(0);
  const earlyRef = useRef<{ key: string; at: number } | null>(null);
  const holdUntilRef = useRef(0);
  const lastSeekRef = useRef(0);
  const seekStrikesRef = useRef(0);
  const onEndedRef = useRef(onEnded);
  const stateRef = useRef(state);
  const mutedRef = useRef(muted);
  const volumeRef = useRef(volume);
  const serverNowRef = useRef(serverNow);
  onEndedRef.current = onEnded;
  stateRef.current = state;
  mutedRef.current = muted;
  volumeRef.current = volume;
  serverNowRef.current = serverNow;

  const videoId = state.current?.videoId ?? null;
  const version = state.version;
  const paused = state.paused;

  const canonicalAt = (s: MusicState): number => {
    const raw = s.paused ? s.pausedAtSec : elapsedSeconds(s, serverNowRef.current());
    const dur = s.current?.durationSec || 0;
    const at = Math.max(0, raw);
    if (dur > 1 && at > dur - 0.25) return dur - 0.25;
    return at;
  };

  const applyGain = (p: YTPlayer) => {
    try {
      p.setVolume(Math.max(0, Math.min(100, volumeRef.current)));
      if (mutedRef.current) p.mute();
      else p.unMute();
    } catch { /* boş */ }
  };

  const requestAdvance = () => {
    const cur = stateRef.current.current;
    if (!cur || stateRef.current.paused) return;
    const key = `${cur.videoId}:${stateRef.current.version}`;
    if (endedForRef.current === key && Date.now() - endedAtRef.current < 8000) return;
    endedForRef.current = key;
    endedAtRef.current = Date.now();
    onEndedRef.current(cur.videoId, stateRef.current.version);
  };

  const onLocalEnded = (p: YTPlayer) => {
    const s = stateRef.current;
    const cur = s.current;
    if (!cur || s.paused) return;
    const dur = cur.durationSec || 0;
    const at = elapsedSeconds(s, serverNowRef.current());
    const key = `${cur.videoId}:${s.version}`;
    if (dur > 0 && at < dur - 1.5) {
      const prev = earlyRef.current;
      if (prev && prev.key === key && Date.now() - prev.at > 1500 && Date.now() - prev.at < 10000) {
        requestAdvance();
        return;
      }
      if (!prev || prev.key !== key || Date.now() - prev.at >= 10000) {
        earlyRef.current = { key, at: Date.now() };
        try {
          p.seekTo(Math.max(0, at), true);
          p.playVideo();
          holdUntilRef.current = Date.now() + 1500;
        } catch { /* boş */ }
      }
      return;
    }
    requestAdvance();
  };

  const snapRef = useRef<() => void>(() => {});
  snapRef.current = () => {
    const p = playerRef.current;
    const s = stateRef.current;
    const cur = s.current;
    if (!p || !readyRef.current || !cur) return;
    const key = `${cur.videoId}:${s.version}`;
    const at = canonicalAt(s);
    try {
      if (loadedKeyRef.current !== key) {
        p.loadVideoById({ videoId: cur.videoId, startSeconds: at });
        loadedKeyRef.current = key;
        lastSeekRef.current = Date.now();
        seekStrikesRef.current = 0;
      } else {
        let actual = Number.NaN;
        try { actual = p.getCurrentTime(); } catch { /* boş */ }
        if (!Number.isFinite(actual) || Math.abs(actual - at) > 0.3) {
          p.seekTo(at, true);
          lastSeekRef.current = Date.now();
        }
      }
      if (s.paused) p.pauseVideo();
      else p.playVideo();
      holdUntilRef.current = Date.now() + 1500;
    } catch { /* player henüz hazır değil */ }
  };

  useEffect(() => {
    if (!unlocked || !hostRef.current) return;
    let cancelled = false;
    const mount = document.createElement('div');
    hostRef.current.appendChild(mount);

    loadYouTubeApi().then((YT) => {
      if (cancelled) return;
      const player = new YT.Player(mount, {
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay: 0,
          controls: 0,
          disablekb: 1,
          fs: 0,
          rel: 0,
          modestbranding: 1,
          iv_load_policy: 3,
          cc_load_policy: 0,
          playsinline: 1,
          origin: window.location.origin,
          enablejsapi: 1,
        },
        events: {
          onReady: () => {
            if (cancelled) return;
            playerRef.current = player;
            readyRef.current = true;
            try {
              player.mute();
              player.setVolume(0);
            } catch { /* boş */ }
            snapRef.current();
            window.setTimeout(() => {
              if (cancelled || mutedRef.current) return;
              applyGain(player);
            }, 250);
          },
          onStateChange: (e: { data: number }) => {
            if (cancelled) return;
            const live = stateRef.current;
            if (live.paused && e.data === YT.PlayerState.PLAYING) {
              try {
                const at = Math.max(0, live.pausedAtSec);
                const actual = player.getCurrentTime();
                if ((!Number.isFinite(actual) || Math.abs(actual - at) > 0.3) && Date.now() - lastSeekRef.current > 800) {
                  player.seekTo(at, true);
                  lastSeekRef.current = Date.now();
                }
                player.pauseVideo();
              } catch { /* boş */ }
              return;
            }
            if (e.data === YT.PlayerState.ENDED) onLocalEnded(player);
          },
          onError: () => {
            if (!cancelled) requestAdvance();
          },
        },
      });
    }).catch((err) => console.error('[music] YouTube API:', err));

    return () => {
      cancelled = true;
      readyRef.current = false;
      loadedKeyRef.current = '';
      try { playerRef.current?.destroy(); } catch { /* boş */ }
      playerRef.current = null;
      mount.remove();
    };
    // oynatıcı oda başına bir kez kurulur
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unlocked, roomId]);

  useEffect(() => {
    snapRef.current();
  }, [videoId, version, paused, state.pausedAtSec, state.startedAt]);

  useEffect(() => {
    const p = playerRef.current;
    if (!p || !readyRef.current) return;
    applyGain(p);
  }, [muted, volume]);

  useEffect(() => {
    if (!unlocked || paused || !videoId) return;
    const tick = () => {
      const p = playerRef.current;
      const s = stateRef.current;
      const cur = s.current;
      if (!p || !readyRef.current || !cur || s.paused) return;

      const dur = cur.durationSec || 0;
      const expected = elapsedSeconds(s, serverNowRef.current());
      if (dur > 0 && expected >= dur + 3) {
        requestAdvance();
        return;
      }
      if (Date.now() < holdUntilRef.current) return;

      let st = -1;
      let actual = Number.NaN;
      try {
        st = p.getPlayerState();
        actual = p.getCurrentTime();
      } catch { return; }

      if (st === 0) {
        onLocalEnded(p);
        return;
      }
      // Buffer veya henüz başlamamışken seek, parçayı yeniden tamponlatıp geriden duyurur.
      if (st !== 1 || !Number.isFinite(actual)) return;

      const drift = actual - expected;
      const abs = Math.abs(drift);
      if (abs > HARD_DRIFT) {
        const wait = seekStrikesRef.current >= 2 ? 12000 : 4500;
        if (Date.now() - lastSeekRef.current < wait) return;
        try {
          p.seekTo(canonicalAt(s), true);
          lastSeekRef.current = Date.now();
          seekStrikesRef.current += 1;
          holdUntilRef.current = Date.now() + 1500;
        } catch { /* boş */ }
        return;
      }
      seekStrikesRef.current = 0;
    };
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unlocked, paused, videoId, version]);

  return <div ref={hostRef} className="music-yt-host" aria-hidden tabIndex={-1} />;
}
