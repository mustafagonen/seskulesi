'use client';

import { useEffect, useState } from 'react';
import { Music, Volume2, VolumeX } from 'lucide-react';
import { isMusicOn, isMuted, setMusicOn, setMuted, startMusic, stopMusic, unlockAudio } from '@/components/games/blackjack/sound';

/** Kart masalarının ses düğmeleri: biri bütün sesi, diğeri yalnızca fon müziğini kapatır. Müzik masa açıkken çalar. */
export function SoundButtons({ active, className }: { active: boolean; className: string }) {
  const [muted, setMutedState] = useState(() => isMuted());
  const [wanted, setWanted] = useState(() => isMusicOn());
  const music = wanted && !muted;

  useEffect(() => {
    if (!active || !music) return;
    // Tarayıcı ilk dokunuştan önce ses çalmaz; o zaman dokununca başlar.
    const on = () => startMusic();
    window.addEventListener('pointerdown', on, { once: true });
    startMusic();
    return () => { window.removeEventListener('pointerdown', on); stopMusic(); };
  }, [active, music]);

  const mute = (v: boolean) => { setMuted(v); setMutedState(v); if (!v) unlockAudio(); };
  const toggleMusic = () => {
    const next = !music;
    setMusicOn(next); setWanted(next);
    if (next && muted) mute(false);
  };
  return (
    <>
      <button type="button" className={`${className} cs-music ${music ? '' : 'off'}`} onClick={toggleMusic} aria-pressed={music} aria-label="Fon müziği" title={music ? 'Müziği kapat' : 'Müziği aç'}>
        <Music size={17} />
      </button>
      <button type="button" className={className} onClick={() => mute(!muted)} aria-label={muted ? 'Sesi aç' : 'Sesi kapat'} title={muted ? 'Sesi aç' : 'Sesi kapat'}>
        {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
      </button>
    </>
  );
}
