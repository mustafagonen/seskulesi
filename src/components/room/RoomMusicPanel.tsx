'use client';

import React, { useEffect, useState } from 'react';
import { SkipForward, Square, Pause, Play, Volume2, VolumeX, Trash2, Crown } from 'lucide-react';
import { useMusic } from '@/providers/MusicProvider';
import { YouTubeAudioPlayer } from '@/components/room/YouTubeAudioPlayer';
import { elapsedSeconds, type MusicTrack } from '@/lib/music/types';

function fmt(sec: number): string {
  if (!sec || sec < 0) return '0:00';
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

function TrackThumb({ track }: { track: MusicTrack }) {
  return (
    <span className="music-pl-thumb">
      {track.thumbnail ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={track.thumbnail} alt="" />
      ) : null}
    </span>
  );
}

export function RoomMusicPanel() {
  const {
    roomId, state, sendCommand, unlocked, unlock,
    localVolume, setLocalVolume, localMuted, setLocalMuted, canMuteAll,
    playerMuted, playerVolume, onTrackEnded, serverNow,
  } = useMusic();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!state.current || state.paused) return;
    const id = window.setInterval(() => setTick(t => t + 1), 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.current?.videoId, state.paused, state.version]);

  if (!state.current && state.queue.length === 0) return null;

  const pos = elapsedSeconds(state, serverNow());
  void tick;
  const dur = state.current?.durationSec || 0;
  const pct = dur > 0 ? Math.min(100, (pos / dur) * 100) : 0;
  const roomMuted = state.mutedForAll;

  return (
    <section className="music-desk" aria-label="Oda müziği">
      {roomMuted && (
        <p className="music-room-banner">Oda müziği herkes için kapalı{state.mutedForAllBy ? ` · ${state.mutedForAllBy}` : ''}</p>
      )}

      <div className="music-desk-row">
        {state.current && roomId && (
          <div className="music-now">
            <div className={`music-now-stage ${unlocked && !state.paused && !roomMuted ? 'is-live' : ''}`}>
              {unlocked && (
                <YouTubeAudioPlayer
                  state={state}
                  roomId={roomId}
                  unlocked={unlocked}
                  muted={playerMuted}
                  volume={playerVolume}
                  onEnded={onTrackEnded}
                  serverNow={serverNow}
                />
              )}
              {state.current.thumbnail && (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="music-now-poster" src={state.current.thumbnail} alt="" />
              )}
              <div className="music-now-glow" aria-hidden />
              <div className="music-now-eq" aria-hidden>
                <i /><i /><i /><i /><i />
              </div>
              {!unlocked && (
                <button type="button" className="music-now-play" onClick={unlock}>
                  <Play size={18} fill="currentColor" />
                  <span>Dinle</span>
                </button>
              )}
            </div>

            <div className="music-now-body">
              <span className="music-now-live">
                <i />
                {roomMuted ? 'Oda sessiz' : state.paused ? 'Duraklatıldı' : 'Çalıyor'}
              </span>
              <h3 className="music-now-title">{state.current.title}</h3>
              <p className="music-now-meta">
                {state.current.channel || 'YouTube'}
                {state.current.requestedByName ? `  ·  ${state.current.requestedByName}` : ''}
              </p>

              <div className="music-now-bar" aria-hidden>
                <b style={{ width: `${pct}%` }} />
              </div>
              <div className="music-now-times">
                <span>{fmt(pos)}</span>
                <span>{state.current.durationText || fmt(dur)}</span>
              </div>

              <div className="music-now-tools">
                <button type="button" className="music-icon transport" onClick={() => sendCommand(state.paused ? '!resume' : '!pause')} title={state.paused ? 'Devam' : 'Duraklat'}>
                  {state.paused ? <Play size={17} fill="currentColor" /> : <Pause size={17} fill="currentColor" />}
                </button>
                <button type="button" className="music-icon" onClick={() => sendCommand('!skip')} title="Geç">
                  <SkipForward size={15} />
                </button>
                <button type="button" className="music-icon" onClick={() => sendCommand('!stop')} title="Durdur">
                  <Square size={13} />
                </button>
                <span className="music-vol">
                  <button
                    type="button"
                    className={`music-icon ${localMuted ? 'danger' : ''}`}
                    onClick={() => setLocalMuted(!localMuted)}
                    title="Yalnızca senin için"
                  >
                    {localMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={localMuted ? 0 : localVolume}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setLocalVolume(v);
                      if (v > 0 && localMuted) setLocalMuted(false);
                    }}
                    aria-label="Müzik sesi (yalnızca sen)"
                  />
                </span>
                {canMuteAll && (
                  <button
                    type="button"
                    className={`music-icon ${roomMuted ? 'danger' : ''}`}
                    onClick={() => sendCommand(roomMuted ? '!unmuteall' : '!muteall')}
                    title={roomMuted ? 'Herkes için aç' : 'Herkes için kapat'}
                  >
                    <Crown size={14} />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        <aside className="music-pl">
          <header className="music-pl-head">
            <span>Sırada</span>
            <em>{state.queue.length}</em>
          </header>
          <ol className="music-pl-list">
            {state.queue.length === 0 && (
              <li className="music-pl-empty">Liste boş</li>
            )}
            {state.queue.map((t, i) => (
              <li key={`${t.videoId}-${i}-${t.requestedById}`} className="music-pl-item">
                <span className="music-pl-idx">{i + 1}</span>
                <TrackThumb track={t} />
                <span className="music-pl-text">
                  <b>{t.title}</b>
                  <i>{t.requestedByName || t.channel}</i>
                </span>
                <em className="music-pl-dur">{t.durationText}</em>
                <button type="button" className="music-pl-rm" title="Çıkar" onClick={() => sendCommand(`!remove ${i + 1}`)}>
                  <Trash2 size={12} />
                </button>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </section>
  );
}
