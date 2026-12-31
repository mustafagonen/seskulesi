'use client';

import { useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { ChevronLeft } from 'lucide-react';
import type { useOkeyPlusGame } from '@/hooks/useOkeyPlusGame';
import { HAND_CHOICES } from '@/lib/games/okeyplus/engine';
import type { Tile } from '@/lib/games/okeyplus/tiles';
import type { OkeyPlusState } from '@/lib/games/okeyplus/types';
import { Bulbs, CasinoLoader, Dealer } from './cards/Casino';
import { ClearGames } from './ClearGames';
import { OkeyTable } from './okeyplus/OkeyTable';
import { OkeyTile } from './okeyplus/OkeyTile';
import { initials } from '@/lib/initials';

/** Giriş ekranındaki süs taşları. */
const SHOW_TILES: Tile[] = [
  { id: 'h1', fake: false, color: 'red', n: 11 },
  { id: 'h2', fake: false, color: 'blue', n: 12 },
  { id: 'h3', fake: false, color: 'black', n: 13 },
];

function HandsPick({ hands, onHands }: { hands: number; onHands: (n: number) => void }) {
  return (
    <div className="bk-rounds" role="radiogroup" aria-label="El sayısı">
      <small>El sayısı</small>
      <div>
        {HAND_CHOICES.map((n) => (
          <button key={n} type="button" role="radio" aria-checked={hands === n} className={hands === n ? 'on' : ''} onClick={() => onHands(n)}>{n}</button>
        ))}
      </div>
    </div>
  );
}

function phaseText(s: OkeyPlusState) {
  if (s.phase === 'lobby') return 'Oyuncu bekliyor';
  return s.phase === 'playing' ? `${s.handNo}/${s.handLimit}. el oynanıyor` : `${s.handNo}. el bitti`;
}

export function OkeyPlusGameLayer({
  game,
  open,
  onLeave,
  onDissolve,
  canClear = false,
  onClear,
}: {
  game: ReturnType<typeof useOkeyPlusGame>;
  open: boolean;
  onLeave: () => void;
  onDissolve: () => void;
  canClear?: boolean;
  onClear?: () => Promise<void>;
}) {
  const { data: session } = useSession();
  const userId = session?.user?.id || session?.user?.email || '';
  const userName = session?.user?.nickname || session?.user?.name || 'Oyuncu';
  const { tables, table, tableId, selectTable, dispatch, createTable, handStale } = game;
  const resume = useRef(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [hands, setHands] = useState(11);
  const runBusy = async (label: string, job: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(label);
    try { await job(); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Masa yanıt vermedi.'); }
    finally { setBusy(null); }
  };

  // Odaya dönüldüğünde aktif masayı otomatik seç
  useEffect(() => {
    if (!open) { resume.current = true; return; }
    if (!resume.current || !userId) return;
    const mine = tables.find((t) => t.state.seats.some((s) => s.type === 'human' && s.userId === userId));
    const playing = tables.find((t) => t.state.phase === 'playing' && t.state.seats.some((s) => s.type === 'human' && s.userId === userId));
    const seat = playing || mine;
    if (!seat) return;
    selectTable(seat.id);
    resume.current = false;
  }, [open, selectTable, tables, userId]);

  // Hamleler sırayla gider: hızlı iki tıklama (aç → at) birbirini ezmez, her biri bir öncekinin sonucunu görür.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const [pending, setPending] = useState(0);
  const act = (action: Parameters<typeof dispatch>[0]) => {
    setPending((n) => n + 1);
    const run = queue.current.then(async () => {
      try { await dispatch(action); }
      catch (e) {
        const m = e instanceof Error ? e.message : 'Masa güncellenemedi.';
        if (!/El bitmedi|Sıra sende değil/.test(m)) toast.error(m);
      } finally {
        setPending((n) => Math.max(0, n - 1));
      }
    });
    queue.current = run;
    return run;
  };

  const quick = () => runBusy('Taşlar dağıtılıyor', async () => {
    await createTable();
    await dispatch({ type: 'begin', fillBots: true, hands });
  });
  const myTable = tables.find((t) => t.state.seats.some((s) => s.type === 'human' && s.userId === userId));

  return (
    <div className={`op-layer bk-layer ok-layer ${open ? '' : 'is-hidden'}`}>
      {!table ? (
        <>
          <header className="bk-head">
            <h1>101 <em>Kule</em></h1>
            <span className="bk-head-sub">Seri · Çift · İşleme</span>
          </header>
          <div className="bk-home">
            <section className="bk-hero ok-hero">
              <Bulbs />
              <div className="bk-hero-dealer" aria-hidden>
                <Dealer game="okey" sizes="340px" />
                <div className="cs-props ok-hero-tiles">{SHOW_TILES.map((t) => <OkeyTile key={t.id} tile={t} indicator={null} decorative />)}</div>
              </div>
              <span className="bk-kicker">VIP okey salonu</span>
              <h2>Taşlar karıldı, ıstakan seni bekliyor</h2>
              <p>101 sayıyı tamamla, elini aç, taşlarını işle. Boş koltuklara bot oturur; odadan gelen biri istediği botun yerine geçer.</p>
              <HandsPick hands={hands} onHands={setHands} />
              <p className="bk-note">Elde kalan sayılar ve cezalar artı yazılır. {hands} el sonunda en düşük toplam kazanır.</p>
              <div className="bk-actions">
                {myTable ? (
                  <button type="button" className="bk-cta" onClick={() => selectTable(myTable.id)}>Masama dön</button>
                ) : (
                  <>
                    <button type="button" className="bk-cta" disabled={!!busy} onClick={quick}>Botlarla hemen başla</button>
                    <button type="button" className="bk-cta ghost" disabled={!!busy} onClick={() => runBusy('Masa kuruluyor', createTable)}>Arkadaşlarla masa kur</button>
                  </>
                )}
              </div>
            </section>

            <section className="bk-list-card">
              <h2>Odadaki masalar</h2>
              {tables.length === 0 && <p className="bk-empty">Henüz masa yok. İlk masayı sen kur.</p>}
              <ul className="bk-list">
                {tables.map(({ id, state: s }) => {
                  const mine = s.seats.some((x) => x.userId === userId);
                  const host = s.seats.find((x) => x.userId === s.hostId);
                  const openSeat = s.seats.some((x) => x.type === 'open');
                  const botSeat = !mine && !myTable && s.phase !== 'lobby' ? s.seats.findIndex((x) => x.type === 'bot') : -1;
                  return (
                    <li key={id} className={mine ? 'mine' : ''}>
                      <div className="bk-list-info">
                        <b>{host?.name ?? 'Masa'} masası</b>
                        <small>{phaseText(s)}</small>
                        <div className="bk-list-seats">
                          {s.seats.map((x) => <span key={x.seat} className={x.type} title={x.type === 'open' ? 'Boş koltuk' : x.name}>{x.type === 'open' ? '·' : initials(x.name)}</span>)}
                        </div>
                      </div>
                      <div className="bk-list-btns">
                        {botSeat >= 0 && (
                          <button
                            type="button"
                            className="bk-cta small"
                            disabled={!!busy}
                            title={`${s.seats[botSeat].name} yerine otur`}
                            onClick={() => runBusy('Koltuğa oturuluyor', async () => {
                              selectTable(id);
                              resume.current = false;
                              await dispatch({ type: 'sit', name: userName, seat: botSeat });
                            })}
                          >
                            Bot yerine otur
                          </button>
                        )}
                        <button
                          type="button"
                          className={`bk-cta small ${botSeat >= 0 ? 'ghost' : ''}`}
                          disabled={!!busy}
                          onClick={async () => {
                            selectTable(id);
                            resume.current = false;
                            if (!mine && s.phase === 'lobby' && openSeat) await act({ type: 'join', name: userName });
                          }}
                        >
                          {mine ? 'Devam et' : s.phase === 'lobby' && openSeat ? 'Katıl' : 'İzle'}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {canClear && onClear && <ClearGames disabled={!!busy} empty={tables.length === 0} onClear={() => void runBusy('Masalar dağıtılıyor', onClear)} />}
            </section>
          </div>
        </>
      ) : table.phase === 'lobby' ? (
        <Lobby
          s={table}
          userId={userId}
          hands={hands}
          busy={!!busy}
          onHands={setHands}
          onStart={(fillBots) => runBusy('Taşlar dağıtılıyor', () => act({ type: 'begin', fillBots, hands }))}
          onSit={() => runBusy('Masaya oturuluyor', () => act({ type: 'join', name: userName }))}
          onBack={() => selectTable(null)}
          onLeave={onLeave}
          onDissolve={onDissolve}
        />
      ) : (
        <OkeyTable
          key={tableId ?? ''}
          state={table}
          userId={userId}
          userName={userName}
          active={open}
          onBack={() => selectTable(null)}
          onLeave={onLeave}
          onAction={act}
          busy={pending > 0}
          stale={handStale}
        />
      )}
      {busy && <CasinoLoader game="okey" text={`${busy}…`} />}
    </div>
  );
}

function Lobby({ s, userId, hands, busy, onHands, onStart, onSit, onBack, onLeave, onDissolve }: {
  s: OkeyPlusState; userId: string; hands: number; busy: boolean;
  onHands: (n: number) => void; onStart: (fillBots: boolean) => void; onSit: () => void; onBack: () => void; onLeave: () => void; onDissolve: () => void;
}) {
  const host = s.hostId === userId;
  const seated = s.seats.some((x) => x.userId === userId);
  const empty = s.seats.filter((x) => x.type === 'open').length;
  return (
    <>
      <header className="bk-top cs-lobby-top">
        <button type="button" className="bk-iconbtn" onClick={onBack} aria-label="Masalara dön"><ChevronLeft size={18} /> <span>Masalar</span></button>
        <div className="bk-top-mid"><span className="bk-pill">Masa hazırlanıyor</span></div>
      </header>
      <div className="bk-home solo">
        <section className="bk-hero ok-hero">
          <Bulbs />
          <div className="bk-hero-dealer" aria-hidden><Dealer game="okey" sizes="340px" /></div>
          <span className="bk-kicker">101 Kule</span>
          <h2>{host ? 'Masan hazır' : 'Masada bekleniyor'}</h2>
          <p>{empty ? `${empty} koltuk boş. Odadakiler “Katıl” diyerek oturabilir.` : 'Masa doldu, oyun başlayabilir.'}</p>
          <ul className="cs-seats">
            {s.seats.map((x) => (
              <li key={x.seat} className={x.type}>
                <i aria-hidden>{x.type === 'open' ? '+' : initials(x.name)}</i>
                <b>{x.type === 'open' ? 'Boş koltuk' : x.name}</b>
                <small>{x.type === 'open' ? 'Bekleniyor' : x.userId === s.hostId ? 'Masayı kuran' : x.userId === userId ? 'Sen' : 'Hazır'}</small>
              </li>
            ))}
          </ul>
          {host ? (
            <>
              <HandsPick hands={hands} onHands={onHands} />
              <div className="bk-actions">
                <button type="button" className="bk-cta" disabled={busy} onClick={() => onStart(empty > 0)}>{empty ? 'Boşlara bot koy ve başla' : 'Oyunu başlat'}</button>
                <button type="button" className="bk-cta ghost" disabled={busy} onClick={onDissolve}>Masayı dağıt</button>
              </div>
            </>
          ) : (
            <>
              <p className="bk-note">Oyunu masayı kuran başlatır.</p>
              <div className="bk-actions">
                {!seated && empty > 0 && <button type="button" className="bk-cta" disabled={busy} onClick={onSit}>Masaya otur</button>}
                <button type="button" className="bk-cta ghost" disabled={busy} onClick={onLeave}>{seated ? 'Masadan kalk' : 'Listeye dön'}</button>
              </div>
            </>
          )}
        </section>
      </div>
    </>
  );
}
