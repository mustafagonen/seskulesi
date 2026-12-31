'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, Trophy } from 'lucide-react';
import { sfx, unlockAudio } from '@/components/games/blackjack/sound';
import { Bulbs, CoinRain, Dealer } from '@/components/games/cards/Casino';
import { SoundButtons } from '@/components/games/cards/SoundButtons';
import { CLUB_BY_CODE, norm, searchClubs } from '@/lib/games/linkup/data';
import { ROUND_MS, WIN_ROUNDS, MODE_NAMES, ROUND_END_MS } from '@/lib/games/linkup/meta';
import type { LinkupAction, LinkupMode, LinkupState, Question } from '@/lib/games/linkup/types';
import { CountryCrest, Crest } from './Crest';
import { initials } from '@/lib/initials';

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

/** Alınan turlar: kazanılan her tur bir altın top. */
function Pips({ score }: { score: number }) {
  return (
    <span className="lu-pips" aria-label={`${score} tur`}>
      {Array.from({ length: WIN_ROUNDS }, (_, i) => <i key={i} className={i < score ? 'on' : ''} />)}
    </span>
  );
}

/** Kalan süre: halka ve saniye. */
function RoundClock({ left, total }: { left: number; total: number }) {
  const sec = Math.ceil(left / 1000);
  return (
    <span className={`lu-clock ${sec <= 5 ? 'urgent' : ''}`} style={{ '--p': Math.min(1, left / total) } as React.CSSProperties} role="timer" aria-label={`${sec} saniye kaldı`}>
      <b>{sec}</b>
    </span>
  );
}

function questionTitle(q: Question) {
  if (q.kind === 'classic') return 'İki kulüpte de oynamış bir futbolcu bul';
  if (q.kind === 'country') return 'Bu ülkenin oyuncusu olup bu kulüpte oynamış bir futbolcu bul';
  if (q.kind === 'career') return 'Bu kariyeri izleyen futbolcu kim?';
  return 'Bu futbolcu hangi kulüplerde oynadı?';
}

/* ── Soru panosu ── */
function QuestionView({ state, my, t }: { state: LinkupState; my: number; t: number }) {
  const q = state.q;
  if (!q) return null;
  let body: React.ReactNode;
  if (q.kind === 'classic' || q.kind === 'country') {
    body = (
      <div className="lu-pair">
        <div className="lu-club">
          <Crest code={q.kind === 'classic' ? q.a : q.club} size="lg" />
          <b>{CLUB_BY_CODE.get(q.kind === 'classic' ? q.a : q.club)?.name}</b>
        </div>
        <span className="lu-link" aria-hidden><i /></span>
        <div className="lu-club">
          {q.kind === 'classic' ? <Crest code={q.b} size="lg" /> : <CountryCrest country={q.country} />}
          <b>{q.kind === 'classic' ? CLUB_BY_CODE.get(q.b)?.name : q.country}</b>
        </div>
      </div>
    );
  } else if (q.kind === 'career') {
    const wait = Math.max(0, Math.ceil((q.nextAt - t) / 1000));
    body = (
      <ol className="lu-path">
        {q.path.map((code, i) => (
          <li key={`${code}-${i}`} className={i < q.shown ? 'open' : i === q.shown ? 'next' : ''}>
            <Crest code={code} size="md" hidden={i >= q.shown} />
            <b>{i < q.shown ? CLUB_BY_CODE.get(code)?.name : i === q.shown && state.phase === 'playing' ? `${wait} sn sonra` : 'Gizli'}</b>
          </li>
        ))}
      </ol>
    );
  } else {
    // İki oyuncunun bulduğu kulüpler yan yana: kimin kaç doğruya ihtiyacı olduğu görünür.
    const sides = my === 1 ? [1, 0] : [0, 1];
    body = (
      <>
        <div className="lu-player">
          <b>{q.name ?? 'Futbolcu'}</b>
          <span>{[q.country, q.total ? `listedeki ${q.total} kulüpte oynadı` : ''].filter(Boolean).join(' · ')}</span>
        </div>
        <div className="lu-finds">
          {sides.map((seat) => {
            const got = q.found.filter((f) => f.by === seat);
            return (
              <div key={seat} className={seat === my ? 'me' : ''}>
                <small>{state.seats[seat].name} · {got.length}/{q.need}</small>
                <ul>
                  {Array.from({ length: q.need }, (_, i) => got[i] ? (
                    <li key={got[i].club} className="on"><Crest code={got[i].club} size="sm" /><b>{CLUB_BY_CODE.get(got[i].club)?.name}</b></li>
                  ) : <li key={i}>{i + 1}. kulüp</li>)}
                </ul>
              </div>
            );
          })}
        </div>
      </>
    );
  }
  return (
    <section className={`lu-panel ${q.kind}`} key={state.round}>
      <h2>{questionTitle(q)}</h2>
      {body}
    </section>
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
        placeholder={locked > 0 ? 'Yanlış cevap, kısa süre bekle…' : mode === 'reverse' ? 'Kulüp adı yaz…' : 'Futbolcu adı yaz…'}
        aria-label={mode === 'reverse' ? 'Kulüp adı' : 'Futbolcu adı'}
        onChange={(e) => { setText(e.target.value); setIdx(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(list.length - 1, i + 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); }
          else if (e.key === 'Enter' && ready && list[idx]) { e.preventDefault(); submit(list[idx].id); }
        }}
        autoComplete="off"
        spellCheck={false}
      />
      <button type="button" className="bk-cta lu-send" disabled={disabled || locked > 0 || !ready || !list[idx]} onClick={() => list[idx] && submit(list[idx].id)}>
        {locked > 0 ? `${Math.ceil(locked / 1000)} sn` : 'Gönder'}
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
  active,
  onAction,
  onBack,
  onLeave,
}: {
  state: LinkupState;
  userId: string;
  userName: string;
  now: () => number;
  /** Oyun ekranda mı: arkadayken ses ve müzik susar. */
  active: boolean;
  onAction: (a: LinkupAction) => Promise<unknown> | void;
  onBack: () => void;
  onLeave: () => void;
}) {
  const my = state.seats.findIndex((s) => s.type === 'human' && s.userId === userId);
  const seated = my >= 0;
  const me = seated ? my : 0;
  const opp = 1 - me;
  const playing = state.phase === 'playing';
  const t = useNow(now, playing || state.phase === 'roundEnd');
  const total = ROUND_MS[state.mode];
  const left = playing ? Math.max(0, state.deadline - t) : 0;
  const lockLeft = seated ? Math.max(0, state.lockUntil[my] - t) : 0;
  const result = state.result;
  const sendAnswer = useCallback((id: string) => { void onAction({ type: 'answer', id }); }, [onAction]);
  const botSeat = state.seats.findIndex((s) => s.type === 'bot');
  const wonRound = seated && result?.winner === my;
  const wonMatch = seated && state.phase === 'finished' && state.winner === my;

  /* Sesler: bir önceki durumla arasındaki farka göre. */
  const prev = useRef(state);
  useEffect(() => {
    const p = prev.current;
    prev.current = state;
    if (p === state || !active) return;
    if (state.phase === 'playing' && p.round !== state.round) sfx.whistle();
    else if (p.phase === 'playing' && state.phase !== 'playing') {
      if (state.phase === 'finished') sfx.whistle(true);
      if (seated && state.result?.winner === my) sfx.goal();
      else if (state.phase !== 'finished') sfx.push();
    } else if (seated && state.wrong[my] > p.wrong[my]) sfx.wrong();
    else if (state.q?.kind === 'reverse' && p.q?.kind === 'reverse' && state.q.found.length > p.q.found.length) sfx.turn();
  }, [state, active, seated, my]);
  const sec = playing ? Math.ceil(left / 1000) : 99;
  useEffect(() => { if (active && seated && sec > 0 && sec <= 5) sfx.tick(); }, [active, seated, sec]);

  /** Sunucunun sözü: turun başında başla der, sonra son olanı anlatır. */
  const line = !playing || !/tur başladı/.test(state.lastText) ? state.lastText
    : seated ? `${state.round}. tur başladı. Rakibinden önce yaz!` : `${state.round}. tur başladı.`;

  const seatCard = (i: number) => (
    <div className={`lu-seat ${i === my ? 'me' : ''} ${state.lockUntil[i] > t ? 'is-locked' : ''}`}>
      <span className="bk-ava"><span>{initials(state.seats[i].name)}</span></span>
      <div>
        <b title={state.seats[i].name}>{state.seats[i].name}</b>
        {state.lockUntil[i] > t ? <em>Yanlış cevap</em> : <Pips score={state.score[i]} />}
      </div>
      {!seated && state.seats[i].type === 'bot' && (
        <button type="button" className="bk-cta small" onClick={() => void onAction({ type: 'sit', name: userName, seat: i })}>
          Yerine geç
        </button>
      )}
    </div>
  );

  return (
    <div className="lu-match" onPointerDown={() => unlockAudio()}>
      <header className="bk-top lu-top">
        <button type="button" className="bk-iconbtn" onClick={onBack} aria-label="Maçlara dön"><ChevronLeft size={18} /> <span>Maçlar</span></button>
        <div className="bk-top-mid">
          <span className="bk-pill"><b>{state.round}. tur</b> · {MODE_NAMES[state.mode]}</span>
          <span className="bk-pill dim">{WIN_ROUNDS} turu alan kazanır</span>
        </div>
        <div className="bk-top-right"><SoundButtons active={active} className="bk-iconbtn" /></div>
      </header>

      <section className="lu-score" aria-label="Skor">
        <Bulbs />
        {seatCard(me)}
        <div className="lu-digits">
          <b>{state.score[me]}</b>
          {playing ? <RoundClock left={left} total={total} /> : <span className="lu-clock idle"><b>–</b></span>}
          <b>{state.score[opp]}</b>
        </div>
        {seatCard(opp)}
      </section>

      <div className="lu-stage">
        <div className="lu-host">
          <div className="lu-host-pic" aria-hidden><Dealer game="linkup" sizes="380px" /></div>
          <p key={line} className="lu-say" aria-live="polite">{line}</p>
        </div>
        <QuestionView state={state} my={my} t={t} />
      </div>

      <footer className="lu-desk">
        {seated ? (
          <AnswerBox mode={state.mode} locked={lockLeft} disabled={!playing} onSubmit={sendAnswer} />
        ) : (
          <div className="bk-watch lu-watch">
            <b>İzliyorsun</b>
            <span>{botSeat >= 0 ? 'Botun yerine geçip maça katılabilirsin.' : 'İki koltuk da dolu; maç bitince yeni maç kurabilirsin.'}</span>
          </div>
        )}
      </footer>

      {state.phase === 'roundEnd' && result && (
        <div className="bk-modal-wrap lu-soft" role="status">
          {wonRound && <CoinRain />}
          <div className={`bk-modal result lu-result ${result.winner === null ? 'set' : 'made'}`}>
            <Bulbs />
            <div className="bk-result-head">
              <span className="bk-result-tag">{state.round}. TUR BİTTİ</span>
              <h3>{result.winner === null ? 'Süre doldu, tur berabere' : wonRound ? 'Turu sen aldın!' : `${state.seats[result.winner].name} turu aldı`}</h3>
              {result.by && state.q?.kind !== 'reverse' && <p className="lu-by">Cevap: <b>{result.by}</b></p>}
            </div>
            {result.answers.length > 0 && (
              <div className="lu-answers">
                <small>{state.q?.kind === 'reverse' ? 'Oynadığı kulüpler' : 'Doğru sayılan bazı isimler'}</small>
                <div>{result.answers.map((a) => <span key={a}>{a}</span>)}</div>
              </div>
            )}
            <div className="lu-next"><i style={{ animationDuration: `${ROUND_END_MS}ms` }} /></div>
          </div>
        </div>
      )}

      {state.phase === 'finished' && (
        <div className="bk-modal-wrap" role="dialog" aria-modal>
          {wonMatch && <CoinRain big />}
          <div className={`bk-modal result lu-result ${seated && !wonMatch ? 'set' : 'made'}`}>
            <Bulbs />
            <div className="bk-result-head">
              <span className="lu-cup" aria-hidden><Trophy size={44} strokeWidth={1.8} /></span>
              <span className="bk-result-tag">MAÇ BİTTİ</span>
              <h3>{state.winner === null ? 'Maç berabere' : wonMatch ? 'Kupa senin!' : `${state.seats[state.winner].name} kazandı`}</h3>
              {seated && <p>{wonMatch ? 'Tebrikler, maçı kazandın.' : state.winner === null ? 'İki taraf da üstünlük kuramadı.' : 'Bu sefer olmadı. Bir maç daha?'}</p>}
            </div>
            <div className="lu-final">
              <span>{state.seats[me].name}</span><b>{state.score[me]} – {state.score[opp]}</b><span>{state.seats[opp].name}</span>
            </div>
            {result && result.answers.length > 0 && (
              <div className="lu-answers">
                <small>Son turun doğru cevapları</small>
                <div>{result.answers.map((a) => <span key={a}>{a}</span>)}</div>
              </div>
            )}
            <div className="bk-actions">
              {seated && !state.seats.some((s) => s.type === 'open') && (
                <button type="button" className="bk-cta" onClick={() => void onAction({ type: 'rematch' })}>
                  {botSeat >= 0 ? 'Tekrar oyna' : 'Rövanş'}
                </button>
              )}
              <button type="button" className="bk-cta ghost" onClick={onLeave}>{seated ? 'Masadan kalk' : 'Maçlara dön'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export { MODE_HELP };
