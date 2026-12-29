'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { isBroke } from '@/lib/games/blackjack/engine';
import type { BJState, BustBoard as Board, BustRow } from '@/lib/games/blackjack/types';

/** Kayıt sunucuda tamamlanıp önbelleğin eskimesi için kısa bekleme. */
const REFRESH_MS = 1_300;

/** İflas tablosunu açılışta ve masada biri battığında okur. Okunamazsa eldeki hali kalır. */
export function useBustBoard(state: BJState, now: () => number): Board | null {
  const [board, setBoard] = useState<Board | null>(null);
  const load = useCallback(async (since: number) => {
    try {
      const res = await fetch(`/api/games/blackjack?since=${Math.round(since)}`, { cache: 'no-store' });
      const data = (await res.json()) as { board?: Board };
      if (res.ok && data.board) setBoard(data.board);
    } catch { /* tablo bir sonraki iflasta yeniden denenir */ }
  }, []);
  useEffect(() => {
    const id = window.setTimeout(() => void load(0), 0);
    return () => window.clearTimeout(id);
  }, [load]);
  const event = state.seats.some((s) => isBroke(state, s)) ? `${state.seed}:${state.round}` : '';
  useEffect(() => {
    if (!event) return;
    const id = window.setTimeout(() => void load(now()), REFRESH_MS);
    return () => window.clearTimeout(id);
  }, [event, load, now]);
  return board;
}

function when(at: number) {
  const d = new Date(at);
  return d.toDateString() === new Date().toDateString()
    ? `bugün ${d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`
    : d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' });
}

function Row({ row, no, full }: { row: BustRow; no: number; full?: boolean }) {
  return (
    <li className={row.me ? 'me' : ''}>
      <i>{no}</i>
      <span>{row.name}{row.me && full ? ' (sen)' : ''}{full && <small>Son iflas: {when(row.at)}</small>}</span>
      <b>{row.count}{full ? ' kez' : ''}</b>
    </li>
  );
}

/** Kim kaç kez battı: köşede ilk üç, tıklayınca bütün liste. */
export function BustBoard({ board }: { board: Board | null }) {
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);
  if (!board) return null;
  return (
    <>
      <button type="button" className="bj-bust" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <span className="bj-bust-head">İflas edenler <b>{board.total}</b></span>
        {board.rows.length > 0
          ? <ol>{board.rows.slice(0, 3).map((r, i) => <Row key={i} row={r} no={i + 1} />)}</ol>
          : <span className="bj-bust-none">Henüz batan yok.</span>}
      </button>
      {open && (
        <div className="bj-bust-veil" onClick={() => setOpen(false)}>
          <section className="bj-bust-pop" role="dialog" aria-modal="true" aria-label="İflas edenler" onClick={(e) => e.stopPropagation()}>
            <header>
              <h3>İflas edenler</h3>
              <button ref={closeRef} type="button" className="bj-icon" onClick={() => setOpen(false)} aria-label="Kapat"><X size={17} /></button>
            </header>
            <p>{board.rows.length > 0 ? <><b>{board.rows.length}</b> oyuncu toplam <b>{board.total}</b> kez battı.</> : 'Henüz batan yok. İlk iflas burada görünecek.'}</p>
            {board.rows.length > 0 && <ol>{board.rows.map((r, i) => <Row key={i} row={r} no={i + 1} full />)}</ol>}
          </section>
        </div>
      )}
    </>
  );
}
