'use client';

import React from 'react';
import { useMusic } from '@/providers/MusicProvider';
import { MUSIC_HINT_COMMANDS, MUSIC_HINT_IDLE, MUSIC_HINT_SUPER } from '@/lib/music/parse-command';

export function MusicCommandHint() {
  const { state, canMuteAll } = useMusic();
  const playing = Boolean(state.current);

  return (
    <aside
      className={`music-cmd-hint ${playing ? 'is-on' : 'is-idle'}`}
      aria-hidden
    >
      {playing ? (
        <ul className="music-cmd-hint-list">
          {MUSIC_HINT_COMMANDS.map((line) => (
            <li key={line}>{line}</li>
          ))}
          {canMuteAll && <li>{MUSIC_HINT_SUPER}</li>}
        </ul>
      ) : (
        <p className="music-cmd-hint-idle">{MUSIC_HINT_IDLE}</p>
      )}
    </aside>
  );
}
