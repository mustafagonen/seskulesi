'use client';

import { Gem, UserRound } from 'lucide-react';
import { useGameLook } from '@/lib/game-look';
import Tooltip from '@/components/ui/Tooltip';

/** Üst şeridin en sağı: evli modunda oyunlardaki kurpiyerler erkek görünür. Yalnızca seçeni etkiler. */
export function GameLookSwitch() {
  const { uid, married, setMarried } = useGameLook();
  if (!uid) return null;
  return (
    <Tooltip content={married ? 'Evli modu: oyunlarda kurpiyerler erkek' : 'Bekar modu: oyunlarda kurpiyerler kadın'} position="bottom" style={{ flexShrink: 0, marginLeft: 'auto' }}>
      <div className="look-switch" role="group" aria-label="Oyun modu">
        <button type="button" className={married ? '' : 'on'} aria-pressed={!married} onClick={() => setMarried(false)}>
          <UserRound size={14} /><span>Bekar</span>
        </button>
        <button type="button" className={married ? 'on' : ''} aria-pressed={married} onClick={() => setMarried(true)}>
          <Gem size={14} /><span>Evli</span>
        </button>
      </div>
    </Tooltip>
  );
}
