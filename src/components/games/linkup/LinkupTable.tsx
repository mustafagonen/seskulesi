'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CLUB_BY_CODE, norm, searchClubs } from '@/lib/games/linkup/data';
import { ROUND_MS, WIN_ROUNDS, MODE_NAMES, ROUND_END_MS } from '@/lib/games/linkup/meta';
import type { LinkupAction, LinkupMode, LinkupState } from '@/lib/games/linkup/types';
import { Crest } from './Crest';

const MODE_HELP: Record<LinkupMode, { title: string; text: string }> = {
  classic: { title: 'Klasik', text: 'İki kulüp gösterilir; ikisinde de oynamış bir futbolcuyu rakipten önce yaz.' },
  career: { title: 'Kariyer Yolu', text: 'Kulüpler sırayla açılır; kariyeri bu yolu izleyen futbolcuyu ilk bulan turu alır.' },
  country: { title: 'Takım + Ülke', text: 'Gösterilen ülkenin oyuncusu olup o kulüpte oynamış bir futbolcu bul.' },
  reverse: { title: 'Ters', text: 'Futbolcu gösterilir; oynadığı kulüplerden ilk 3 doğruyu bulan turu alır.' },
};

function useNow(now: () => number, active: boolean) {
  const [t, setT] = useState(() => now());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setT(now()), 150);
    return () => window.clearInterval(id);
  }, [active, now]);
  return t;
}

function Pips({ score }: { score: number }) {
  return (
    <span className="lu-pips" aria-label={`${score} tur`}>
      {Array.from({ length: WIN_ROUNDS }, (_, i) => <i key={i} className={i < score ? 'on' : ''} />)}
    </span>
  );
}

/* ── Soru alanı ── */
function QuestionView({ state }: { state: LinkupState }) {
  const q = state.q;
  if (!q) return null;
  if (q.kind === 'classic') {
    return (
      <div className="lu-q classic">
        <div className="lu-q-club"><Crest code={q.a} size="lg" /><span>{CLUB_BY_CODE.get(q.a)?.name}</span></div>
        <div className="lu-q-link" aria-hidden><i /><b>+</b><i /></div>
        <div className="lu-q-club"><Crest code={q.b} size="lg" /><span>{CLUB_BY_CODE.get(q.b)?.name}</span></div>
      </div>
    );
  }
  if (q.kind === 'country') {
    return (
      <div className="lu-q classic">
        <div className="lu-q-club"><Crest code={q.club} size="lg" /><span>{CLUB_BY_CODE.get(q.club)?.name}</span></div>
        <div className="lu-q-link" aria-hidden><i /><b>+</b><i /></div>
        <div className="lu-q-club"><span className="lu-country">{q.country}</span><span>Ülke</span></div>
      </div>
    );
  }
  if (q.kind === 'career') {
    return (
      <div className="lu-q career">
        <p className="lu-q-title">Bu kariyeri izleyen futbolcu kim?</p>
        <div className="lu-path">
          {q.path.map((code, i) => (
            <React.Fragment key={`${code}-${i}`}>
              {i > 0 && <span className="lu-path-arrow">›</span>}
              <div className={`lu-path-step ${i < q.shown ? 'open' : ''}`}>
                <Crest code={code} size="md" hidden={i >= q.shown} />
                <span>{i < q.shown ? CLUB_BY_CODE.get(code)?.name : 'Sıradaki kulüp'}</span>
              </div>
            </React.Fragment>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="lu-q reverse">
      <p className="lu-q-title">Bu futbolcunun oynadığı kulüpleri bul</p>
      <div className="lu-player-card"><b>{q.name ?? 'Futbolcu'}</b><span>{[q.country, q.total ? `listedeki ${q.total} kulüpte oynadı` : ''].filter(Boolean).join(' · ')}</span></div>
      <div className="lu-found">
        {q.found.map((f) => (
          <span key={f.club} className={`lu-found-chip s${f.by}`}>
            <Crest code={f.club} size="sm" />{CLUB_BY_CODE.get(f.club)?.name}
            <em>{state.seats[f.by].name}</em>
          </span>
        ))}
        {q.found.length === 0 && <span className="lu-found-empty">Henüz kulüp bulunmadı · her oyuncu {q.need} doğru bulmalı</span>}
      </div>
    </div>
  );
}

/* ── Cevap kutusu ── */
interface Suggestion { id: string; label: string; sub: string; code?: string }

/** Oyuncu araması sunucuda yapılır (veri seti ~30 bin oyuncu); sonuçlar önbelleğe alınır. */
const searchCache = new Map<string, Suggestion[]>();
function usePlayerSearch(text: string) {
  const q = norm(text);
  const [res, setRes] = useState<{ q: string; list: Suggestion[] }>({ q: '', list: [] });
  useEffect(() => {
    if (q.length < 2 || searchCache.has(q)) return;
    const ctl = new AbortController();
    const id = window.setTimeout(() => {
      fetch(`/api/games/linkup?q=${encodeURIComponent(q)}`, { signal: ctl.signal })
        .then((r) => (r.ok ? r.json() : { list: [] }))
        .then((d: { list?: Suggestion[] }) => {
          const list = Array.isArray(d.list) ? d.list : [];
          searchCache.set(q, list);
          if (searchCache.size > 400) searchCache.delete(searchCache.keys().next().value as string);
          setRes({ q, list });
        })
        .catch(() => {});
    }, 140);
    return () => { ctl.abort(); window.clearTimeout(id); };
  }, [q]);
  if (q.length < 2) return { list: [] as Suggestion[], done: false };
  const cached = searchCache.get(q);
  if (cached) return { list: cached, done: true };
  // Yeni sonuç gelene kadar bir önceki listeyi göster (titremesin).
  return { list: res.list, done: false };
}

function AnswerBox({
  mode,
  locked,
  disabled,
  onSubmit,
}: {
  mode: LinkupMode;
  locked: number;
  disabled: boolean;
  onSubmit: (id: string) => void;
}) {
  const [text, setText] = useState('');
  const [idx, setIdx] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  const found = usePlayerSearch(mode === 'reverse' ? '' : text);
  const list = useMemo<Suggestion[]>(() => {
    if (mode === 'reverse') {
      return searchClubs(text).map((c) => ({ id: c.code, label: c.name, sub: '', code: c.code }));
    }
    return found.list;
  }, [mode, text, found.list]);
  const empty = mode !== 'reverse' && found.done && !list.length && norm(text).length >= 3;
  /** Yazarken eski sonuçlar görünür; Enter yalnızca güncel listede seçer. */
  const ready = mode === 'reverse' || found.done;

  useEffect(() => { if (!disabled) ref.current?.focus(); }, [disabled]);

  const submit = (id: string) => {
    if (disabled || locked > 0) return;
    setIdx(0);
    onSubmit(id);
    setText('');
    ref.current?.focus();
  };

  return (
    <div className={`lu-answer ${locked > 0 ? 'is-locked' : ''}`}>
      {list.length > 0 && !disabled && (
        <ul className="lu-suggest" role="listbox">
          {list.map((item, i) => (
            <li key={item.id}>
              <button
                type="button"
                className={i === idx ? 'on' : ''}
                onMouseEnter={() => setIdx(i)}
                onMouseDown={(e) => { e.preventDefault(); submit(item.id); }}
              >
                {item.code && <Crest code={item.code} size="sm" />}
                <b>{item.label}</b>
                {item.sub && <small>{item.sub}</small>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {empty && !disabled && <div className="lu-suggest-empty">Bu isimde oyuncu bulunamadı. Soyadını ya da bilinen adını dene.</div>}
      <input
        ref={ref}
        className="lu-input"
        value={text}
        disabled={disabled}
        placeholder={mode === 'reverse' ? 'Kulüp adı yaz…' : 'Futbolcu adı yaz…'}
        onChange={(e) => { setText(e.target.value); setIdx(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(list.length - 1, i + 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); }
          else if (e.key === 'Enter' && ready && list[idx]) { e.preventDefault(); submit(list[idx].id); }
        }}
        autoComplete="off"
        spellCheck={false}
      />
      <button type="button" className="lu-send" disabled={disabled || locked > 0 || !ready || !list[idx]} onClick={() => list[idx] && submit(list[idx].id)}>
        {locked > 0 ? `${Math.ceil(locked / 1000)}sn` : 'Gönder'}
      </button>
    </div>
  );
}

/* ══════════════ Maç ekranı ══════════════ */
export function LinkupTable({
  state,
  userId,
  userName,
  now,
  onAction,
  onLeave,
}: {
  state: LinkupState;
  userId: string;
  userName: string;
  now: () => number;
  onAction: (a: LinkupAction) => Promise<unknown> | void;
  onLeave: () => void;
}) {
  const my = state.seats.findIndex((s) => s.type === 'human' && s.userId === userId);
  const seated = my >= 0;
  const opp = seated ? 1 - my : 1;
  const playing = state.phase === 'playing';
  const t = useNow(now, playing || state.phase === 'roundEnd');
  const total = ROUND_MS[state.mode];
  const left = Math.max(0, state.deadline - t);
  const pct = playing ? Math.min(100, (left / total) * 100) : 0;
  const lockLeft = seated ? Math.max(0, state.lockUntil[my] - t) : 0;
  const result = state.result;
  const sendAnswer = useCallback((id: string) => { void onAction({ type: 'answer', id }); }, [onAction]);
  const botSeat = state.seats.findIndex((s) => s.type === 'bot');

  const seatCard = (i: number) => (
    <div className={`lu-seat ${i === my ? 'me' : ''} ${state.lockUntil[i] > t ? 'is-locked' : ''}`}>
      <span className={`lu-avatar ${state.seats[i].type === 'bot' ? 'bot' : ''}`}>
        {state.seats[i].type === 'bot' ? '⚙' : state.seats[i].name.slice(0, 1).toUpperCase()}
      </span>
      <span className="lu-seat-name">{state.seats[i].name}</span>
      <Pips score={state.score[i]} />
      {!seated && state.seats[i].type === 'bot' && (
        <button type="button" className="lu-cta small" onClick={() => void onAction({ type: 'sit', name: userName, seat: i })}>
          Yerine geç
        </button>
      )}
      {state.lockUntil[i] > t && <em>Yanlış!</em>}
    </div>
  );

  return (
    <div className="lu-match">
      <div className="lu-scorebar">
        {seatCard(seated ? my : 0)}
        <div className="lu-round">
          <small>{state.round}. tur · {MODE_NAMES[state.mode]}</small>
          <b>{state.score[seated ? my : 0]} – {state.score[opp]}</b>
        </div>
        {seatCard(opp)}
      </div>

      <div className="lu-timer"><i className={pct < 25 ? 'urgent' : ''} style={{ width: `${pct}%` }} /></div>

      <div className="lu-stage">
        <QuestionView state={state} />
      </div>

      <div className="lu-foot">
        <p className="lu-log">{state.lastText}</p>
        {seated ? (
          <AnswerBox mode={state.mode} locked={lockLeft} disabled={!playing} onSubmit={sendAnswer} />
        ) : (
          <p className="lu-watch">İzleyici olarak takip ediyorsun.</p>
        )}
        <button type="button" className="lu-leave" onClick={onLeave}>Maçtan ayrıl</button>
      </div>

      {state.phase === 'roundEnd' && result && (
        <div className="lu-overlay soft" role="status">
          <div className="lu-modal">
            <span className="lu-kicker">{state.round}. tur bitti</span>
            <h2>
              {result.winner !== null ? `${state.seats[result.winner].name} turu aldı` : 'Süre doldu · tur berabere'}
            </h2>
            {result.by && <p className="lu-by">{result.by}</p>}
            {result.answers.length > 0 && (
              <p className="lu-answers">
                {state.q?.kind === 'reverse' ? 'Kulüpleri: ' : 'Olası cevaplar: '}
                <b>{result.answers.join(' · ')}</b>
              </p>
            )}
            <div className="lu-next"><i style={{ animationDuration: `${ROUND_END_MS}ms` }} /></div>
          </div>
        </div>
      )}

      {state.phase === 'finished' && (
        <div className="lu-overlay" role="dialog" aria-modal>
          <div className="lu-modal">
            <span className="lu-kicker">Maç bitti</span>
            <h2>
              {state.winner === null ? 'Berabere' : state.winner === my ? 'Maçı kazandın! 🏆' : `${state.seats[state.winner].name} kazandı`}
            </h2>
            <p className="lu-final">{state.seats[0].name} {state.score[0]} – {state.score[1]} {state.seats[1].name}</p>
            {result && result.answers.length > 0 && (
              <p className="lu-answers">Son tur: <b>{result.answers.join(' · ')}</b></p>
            )}
            <div className="lu-actions">
              {seated && !state.seats.some((s) => s.type === 'open') && (
                <button type="button" className="lu-cta" onClick={() => void onAction({ type: 'rematch' })}>
                  {botSeat >= 0 ? 'Tekrar oyna' : 'Rövanş'}
                </button>
              )}
              <button type="button" className="lu-cta ghost" onClick={onLeave}>Masalara dön</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export { MODE_HELP };
