'use client';

import React from 'react';
import { Volume2 } from 'lucide-react';

export function MusicUnlockBar({ onUnlock, title }: { onUnlock: () => void; title?: string }) {
  return (
    <button type="button" className="music-unlock" onClick={onUnlock}>
      <Volume2 size={16} />
      <span>
        Odadaki müziği aç
        {title ? <em> · {title}</em> : null}
      </span>
    </button>
  );
}
