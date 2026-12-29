'use client';

import { useEffect, useRef } from 'react';
import { Headphones, LayoutGrid, LogOut, Trash2, X } from 'lucide-react';
import { GAME_INFO, type StoreGameId } from './GamesStore';

/** Oyuncunun oyundaki yeri. Her oyun kendi masasını buna çevirir; düğmeler oyunu bilmez. */
export interface Desk {
  /** Masada oturuyor, yalnızca izliyor ya da bir masada değil. */
  at: 'seat' | 'watch' | null;
  /** Masayı kuran: yalnızca o dağıtabilir. */
  host: boolean;
  /** Şimdi kalkmanın sonucu; el sürmüyorsa boştur ve sorulmadan kalkılır. */
  leaveNote: string;
  /** Dağıtmanın sonucu; masada tek başına bekleniyorsa boştur. */
  endNote: string;
  leave: () => Promise<void>;
  dissolve: () => Promise<void>;
}

export type DeskStep = 'stand' | 'quit' | 'end';

/**
 * Her oyunda aynı köşede, aynı sırayla duran düğmeler: mağaza, oda, kalk, kapat.
 * İlk ikisinde oyun arkada sürer; son ikisinde koltuk bırakılır. Masayı kurana bir de "dağıt" eklenir.
 */
export function GameDock({ game, desk, busy, onStore, onRoom, onStep }: {
  game: StoreGameId; desk: Desk; busy: boolean;
  onStore: () => void; onRoom: () => void; onStep: (step: DeskStep) => void;
}) {
  return (
    <div className={`gx-box ${desk.host ? 'host' : ''}`}>
      <nav className="gx-dock" aria-label="Oyun düğmeleri">
        <i className="gx-dock-art" aria-hidden>{GAME_INFO[game].art}</i>
        <button type="button" className="gx-dock-btn" onClick={onStore} data-tip="Mağaza: oyun arkada sürer">
          <LayoutGrid size={18} strokeWidth={2.3} /><span>Mağaza</span>
        </button>
        <button type="button" className="gx-dock-btn" onClick={onRoom} data-tip="Odaya dön: oyun arkada sürer">
          <Headphones size={18} strokeWidth={2.3} /><span>Odaya dön</span>
        </button>
        <button type="button" className="gx-dock-btn" disabled={busy || !desk.at} onClick={() => onStep('stand')}
          data-tip={desk.at === 'watch' ? 'İzlemeyi bırak' : 'Masadan kalk'}>
          <LogOut size={18} strokeWidth={2.3} /><span>Masadan kalk</span>
        </button>
        <button type="button" className="gx-dock-btn" disabled={busy} onClick={() => onStep('quit')} data-tip="Oyunu kapat: masadan kalk, odaya dön">
          <X size={18} strokeWidth={2.6} /><span>Oyunu kapat</span>
        </button>
        {desk.host && (
          <button type="button" className="gx-dock-btn end" disabled={busy} onClick={() => onStep('end')} data-tip="Masayı dağıt: oyun herkes için biter">
            <Trash2 size={18} strokeWidth={2.3} /><span>Masayı dağıt</span>
          </button>
        )}
      </nav>
    </div>
  );
}

const TITLE: Record<DeskStep, string> = { stand: 'Masadan kalk', quit: 'Oyunu kapat', end: 'Masayı dağıt' };

/** Oyun sürerken kalkmadan ya da masayı dağıtmadan önceki tek onay penceresi. */
export function DeskAsk({ step, note, onYes, onNo }: { step: DeskStep; note: string; onYes: () => void; onNo: () => void }) {
  const no = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    no.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onNo(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onNo]);
  return (
    <div className="gx-ask" onClick={onNo}>
      <section role="alertdialog" aria-modal="true" aria-labelledby="gx-ask-t" aria-describedby="gx-ask-p" onClick={(e) => e.stopPropagation()}>
        <h2 id="gx-ask-t">{TITLE[step]}</h2>
        <p id="gx-ask-p">{note}</p>
        <div>
          <button ref={no} type="button" onClick={onNo}>Vazgeç</button>
          <button type="button" className="yes" onClick={onYes}>{TITLE[step]}</button>
        </div>
      </section>
    </div>
  );
}
