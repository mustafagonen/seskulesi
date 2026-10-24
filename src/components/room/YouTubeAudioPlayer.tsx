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
}

/**
 * Resmi YouTube IFrame Player. Ses, odadaki her istemcide yerel çalar;
 * konum Firestore'daki startedAt ile hizalanır.
 */
export function YouTubeAudioPlayer({ state, roomId, unlocked, muted, volume, onEnded }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const endedForRef = useRef<string>('');
  const onEndedRef = useRef(onEnded);
  const stateRef = useRef(state);
  const mutedRef = useRef(muted);
  const volumeRef = useRef(volume);
  onEndedRef.current = onEnded;
  stateRef.current = state;
  mutedRef.current = muted;
  volumeRef.current = volume;

  const videoId = state.current?.videoId ?? null;
  const version = state.version;
  const paused = state.paused;

  useEffect(() => {
    if (!unlocked || !videoId || !hostRef.current) return;
    let cancelled = false;

    loadYouTubeApi().then((YT) => {
      if (cancelled || !hostRef.current || playerRef.current) return;
      playerRef.current = new YT.Player(hostRef.current, {
        width: '100%',
        height: '100%',
        videoId,
        playerVars: {
          autoplay: 1,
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
            const p = playerRef.current;
            if (!p || cancelled) return;
            const start = elapsedSeconds(stateRef.current);
            try {
              p.setVolume(volumeRef.current);
              p.seekTo(start, true);
              if (stateRef.current.paused) {
                p.pauseVideo();
              } else {
                // Önce sessiz başlat (tarayıcı autoplay politikası), sonra aç.
                p.mute();
                p.playVideo();
                window.setTimeout(() => {
                  if (mutedRef.current) return;
                  try { p.unMute(); p.setVolume(volumeRef.current); } catch { /* boş */ }
                }, 250);
              }
            } catch { /* boş */ }
          },
          onStateChange: (e: { data: number }) => {
            const cur = stateRef.current.current;
            if (e.data !== YT.PlayerState.ENDED || !cur) return;
            const key = `${cur.videoId}:${stateRef.current.version}`;
            if (endedForRef.current === key) return;
            endedForRef.current = key;
            onEndedRef.current(cur.videoId, stateRef.current.version);
          },
          onError: () => {
            const cur = stateRef.current.current;
            if (!cur) return;
            const key = `err:${cur.videoId}:${stateRef.current.version}`;
            if (endedForRef.current === key) return;
            endedForRef.current = key;
            onEndedRef.current(cur.videoId, stateRef.current.version);
          },
        },
      });
    }).catch((err) => console.error('[music] YouTube API:', err));

    return () => { cancelled = true; };
    // player bir kez kurulur; parça değişimi aşağıdaki effect'te
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unlocked, roomId]);

  useEffect(() => {
    const p = playerRef.current;
    if (!p || !videoId) return;
    const start = elapsedSeconds(state);
    try {
      p.loadVideoById({ videoId, startSeconds: Math.floor(start) });
      if (paused) p.pauseVideo();
    } catch { /* player henüz hazır değil */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId, version]);

  useEffect(() => {
    const p = playerRef.current;
    if (!p) return;
    try {
      if (paused) p.pauseVideo();
      else p.playVideo();
    } catch { /* boş */ }
  }, [paused]);

  useEffect(() => {
    const p = playerRef.current;
    if (!p) return;
    try {
      p.setVolume(Math.max(0, Math.min(100, volume)));
      if (muted) p.mute();
      else p.unMute();
    } catch { /* boş */ }
  }, [muted, volume]);

  useEffect(() => {
    if (!unlocked || paused || !videoId) return;
    const tick = () => {
      const p = playerRef.current;
      if (!p) return;
      try {
        const expected = elapsedSeconds(state);
        const actual = p.getCurrentTime();
        if (Number.isFinite(actual) && Math.abs(actual - expected) > 2.2) {
          p.seekTo(expected, true);
        }
      } catch { /* boş */ }
    };
    const id = window.setInterval(tick, 2500);
    return () => window.clearInterval(id);
  }, [unlocked, paused, videoId, version, state]);

  useEffect(() => {
    return () => {
      try { playerRef.current?.destroy(); } catch { /* boş */ }
      playerRef.current = null;
    };
  }, [roomId]);

  return <div ref={hostRef} className="music-yt-host" aria-hidden tabIndex={-1} />;
}
