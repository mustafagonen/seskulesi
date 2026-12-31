'use client';

import { useState } from 'react';

/** Odadaki bütün oyun masalarını kapatma düğmesi ve onayı (yalnız yetkiliye görünür). */
export function ClearGames({ disabled, empty, onClear }: { disabled: boolean; empty: boolean; onClear: () => void }) {
  const [ask, setAsk] = useState(false);
  return (
    <div className="cs-clear">
      <button type="button" className="bk-cta ghost small" disabled={disabled || empty} title={empty ? 'Kapatılacak masa yok' : undefined} onClick={() => setAsk(true)}>
        Açık oyunları kapat
      </button>
      {ask && (
        <div className="gx-ask" onClick={() => setAsk(false)}>
          <section role="alertdialog" aria-modal="true" aria-labelledby="cs-clear-t" onClick={(e) => e.stopPropagation()}>
            <h2 id="cs-clear-t">Açık oyunları kapat</h2>
            <p>Bu odadaki bütün oyun masaları silinir: 101, LinkUp, Blackjack, Batak ve Poker. Devam edilsin mi?</p>
            <div>
              <button type="button" autoFocus onClick={() => setAsk(false)}>Vazgeç</button>
              <button type="button" className="yes" onClick={() => { setAsk(false); onClear(); }}>Hepsini kapat</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
