'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, Play, Sparkles, Users } from 'lucide-react';
import { OkeyPlusMark } from './OkeyPlusMark';
import { Bulbs, Dealer, type CasinoGame } from './cards/Casino';

export type StoreGameId = 'okey' | 'linkup' | 'blackjack' | 'batak' | 'poker';

type Category = 'kart' | 'tas' | 'kumarhane' | 'bilgi';

interface StoreGame {
  id: StoreGameId;
  name: string;
  tagline: string;
  desc: string;
  tags: string[];
  art: React.ReactNode;
  cats: Category[];
  /** Kart başlığının renkleri: [parlak, koyu]. */
  theme: [string, string];
  badge?: string;
  players: string;
}

/** Mağazadaki canlı durum: açık masa ve gerçek oyuncu sayısı. */
export interface GameLive { tables: number; players: number }

function LinkupArt() {
  const id = `lu-art-bg-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <svg viewBox="0 0 80 80" aria-hidden>
      <defs>
        <radialGradient id={id} cx="35%" cy="28%" r="80%">
          <stop offset="0%" stopColor="#3fcf7c" />
          <stop offset="55%" stopColor="#14884a" />
          <stop offset="100%" stopColor="#0a4a28" />
        </radialGradient>
      </defs>
      <circle cx="40" cy="40" r="40" fill={`url(#${id})`} />
      <path d="M0 40h80M40 0v80" stroke="#fff" strokeOpacity=".08" strokeWidth="1.5" />
      <circle cx="40" cy="40" r="14" fill="none" stroke="#fff" strokeOpacity=".16" strokeWidth="1.5" />
      <circle cx="26" cy="38" r="12" fill="#c62828" stroke="#fff" strokeWidth="2" />
      <circle cx="54" cy="38" r="12" fill="#fdb912" stroke="#fff" strokeWidth="2" />
      <path d="M33 38h14" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <path d="M40 31v14" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <rect x="15" y="56" width="50" height="11" rx="5.5" fill="#fff" />
      <text x="40" y="64.5" textAnchor="middle" fontFamily="Outfit, Inter, sans-serif" fontWeight="800" fontSize="7" letterSpacing="0.6" fill="#14110f">LINKUP XI</text>
    </svg>
  );
}

function BatakArt() {
  const id = `bt-art-bg-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <svg viewBox="0 0 80 80" aria-hidden>
      <defs>
        <radialGradient id={id} cx="35%" cy="28%" r="85%">
          <stop offset="0%" stopColor="#d83a3a" />
          <stop offset="60%" stopColor="#a31818" />
          <stop offset="100%" stopColor="#5a0c0c" />
        </radialGradient>
      </defs>
      <circle cx="40" cy="40" r="40" fill={`url(#${id})`} />
      <g transform="rotate(-22 40 62)"><rect x="22" y="16" width="24" height="34" rx="3.5" fill="#fff" /><text x="34" y="40" textAnchor="middle" fontFamily="Georgia, serif" fontWeight="700" fontSize="20" fill="#14110f">K</text><text x="27" y="27" fontSize="8" fill="#14110f">♠</text></g>
      <g transform="rotate(0 40 62)"><rect x="28" y="12" width="24" height="34" rx="3.5" fill="#fff" /><text x="40" y="36" textAnchor="middle" fontFamily="Georgia, serif" fontWeight="700" fontSize="20" fill="#c62828">A</text><text x="33" y="23" fontSize="8" fill="#c62828">♥</text></g>
      <g transform="rotate(22 40 62)"><rect x="34" y="16" width="24" height="34" rx="3.5" fill="#fff" /><text x="46" y="40" textAnchor="middle" fontFamily="Georgia, serif" fontWeight="700" fontSize="20" fill="#14110f">Q</text><text x="39" y="27" fontSize="8" fill="#14110f">♣</text></g>
      <rect x="14" y="56" width="52" height="12" rx="6" fill="#fff" />
      <text x="40" y="65" textAnchor="middle" fontFamily="Outfit, Inter, sans-serif" fontWeight="800" fontSize="8" letterSpacing="1" fill="#14110f">BATAK</text>
    </svg>
  );
}

function BlackjackArt() {
  const id = `bj-art-bg-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <svg viewBox="0 0 80 80" aria-hidden>
      <defs>
        <radialGradient id={id} cx="35%" cy="28%" r="85%">
          <stop offset="0%" stopColor="#1f8a52" />
          <stop offset="60%" stopColor="#0d4a2a" />
          <stop offset="100%" stopColor="#06281a" />
        </radialGradient>
      </defs>
      <circle cx="40" cy="40" r="40" fill={`url(#${id})`} />
      <circle cx="40" cy="40" r="35" fill="none" stroke="#e8c46a" strokeOpacity=".7" strokeWidth="1.5" />
      <g transform="rotate(-14 30 38)"><rect x="16" y="18" width="26" height="36" rx="3.5" fill="#fff" /><text x="29" y="43" textAnchor="middle" fontFamily="Georgia, serif" fontWeight="700" fontSize="22" fill="#14110f">A</text><text x="21" y="30" fontSize="9" fill="#14110f">♠</text></g>
      <g transform="rotate(10 50 40)"><rect x="38" y="20" width="26" height="36" rx="3.5" fill="#fff" /><text x="51" y="45" textAnchor="middle" fontFamily="Georgia, serif" fontWeight="700" fontSize="20" fill="#c62828">K</text><text x="43" y="32" fontSize="9" fill="#c62828">♥</text></g>
      <circle cx="40" cy="62" r="9" fill="#c62828" stroke="#fff" strokeWidth="2" strokeDasharray="3 2.2" />
      <text x="40" y="65.5" textAnchor="middle" fontFamily="Outfit, sans-serif" fontWeight="800" fontSize="9" fill="#fff">21</text>
    </svg>
  );
}

function PokerArt() {
  const id = `pk-art-bg-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <svg viewBox="0 0 80 80" aria-hidden>
      <defs>
        <radialGradient id={id} cx="35%" cy="28%" r="85%">
          <stop offset="0%" stopColor="#2b2f6e" />
          <stop offset="60%" stopColor="#151845" />
          <stop offset="100%" stopColor="#0a0b24" />
        </radialGradient>
      </defs>
      <circle cx="40" cy="40" r="40" fill={`url(#${id})`} />
      <circle cx="40" cy="40" r="35" fill="none" stroke="#e8c46a" strokeOpacity=".6" strokeWidth="1.2" />
      <g transform="rotate(-12 34 40)"><rect x="18" y="14" width="25" height="35" rx="3.5" fill="#fff" /><text x="30.5" y="38" textAnchor="middle" fontFamily="Georgia, serif" fontWeight="700" fontSize="20" fill="#14110f">A</text><text x="22" y="25" fontSize="8" fill="#14110f">♠</text></g>
      <g transform="rotate(12 46 40)"><rect x="37" y="14" width="25" height="35" rx="3.5" fill="#fff" /><text x="49.5" y="38" textAnchor="middle" fontFamily="Georgia, serif" fontWeight="700" fontSize="20" fill="#c62828">A</text><text x="41" y="25" fontSize="8" fill="#c62828">♥</text></g>
      <g transform="translate(40 60)">
        <circle r="10" fill="#c62828" stroke="#fff" strokeWidth="2" strokeDasharray="3.2 2.4" />
        <circle r="6" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="1" />
      </g>
      <g transform="translate(24 63)"><circle r="7" fill="#141414" stroke="#e8c46a" strokeWidth="1.6" strokeDasharray="2.4 1.8" /></g>
      <g transform="translate(56 63)"><circle r="7" fill="#1d4fb8" stroke="#fff" strokeWidth="1.6" strokeDasharray="2.4 1.8" /></g>
    </svg>
  );
}

const GAMES: StoreGame[] = [
  {
    id: 'poker',
    name: "Texas Hold'em",
    tagline: 'No-Limit Poker',
    desc: 'Gerçek kumarhane masasında poker. Nakit oyun ya da yükselen körlü turnuva; blöf yapan botlar, yan potlar, all-in gerilimi.',
    tags: ['Nakit · Turnuva', 'Botlu', '3D masa'],
    art: <PokerArt />,
    cats: ['kart', 'kumarhane'],
    theme: ['#3b3f9a', '#0d0f2e'],
    badge: 'Yeni',
    players: '2–6',
  },
  {
    id: 'batak',
    name: 'Batak',
    tagline: 'İhaleli · Tekli ve Eşli',
    desc: 'İhale, koz ve el toplama. Botlarla ya da arkadaşlarınla oyna; isteyen bir botun yerine geçebilir.',
    tags: ['Tekli · Eşli', 'Botlu', '3D masa'],
    art: <BatakArt />,
    cats: ['kart'],
    theme: ['#c8302f', '#3d0909'],
    players: '4',
  },
  {
    id: 'okey',
    name: '101Kule',
    tagline: '101 Okey',
    desc: 'Odadaki arkadaşlarınla ya da akıllı botlarla 101 oyna. Seri, çift, işleme ve okey değiştirme dahil tam kurallar.',
    tags: ['Botlu', '3–11 el', 'Tam kurallar'],
    art: <OkeyPlusMark />,
    cats: ['tas'],
    theme: ['#16808f', '#05262c'],
    players: '4',
  },
  {
    id: 'blackjack',
    name: 'Blackjack 21',
    tagline: 'Kumarhane masası',
    desc: 'Otomatik krupiyeli gerçek 6 desteli masa. Sigorta, katlama ve bölme dahil; blackjack 3:2 öder.',
    tags: ['7 koltuk', '3:2', 'Sigorta · Bölme'],
    art: <BlackjackArt />,
    cats: ['kart', 'kumarhane'],
    theme: ['#1f8a52', '#062216'],
    players: '1–7',
  },
  {
    id: 'linkup',
    name: 'LinkUp XI',
    tagline: 'Futbol bilgi düellosu',
    desc: 'İki kulübün ortak futbolcusunu rakibinden önce bul. 3 turu alan kazanır. Karşılıklı ya da bilgisayara karşı.',
    tags: ['Bilgisayara karşı', '4 mod'],
    art: <LinkupArt />,
    cats: ['bilgi'],
    theme: ['#2aa866', '#0a2c1a'],
    players: '2',
  },
];

/** Diğer bileşenler (gezinme çubuğu, odadaki kısayol) için oyun adı ve simgesi. */
export const GAME_INFO = Object.fromEntries(GAMES.map((g) => [g.id, g])) as Record<StoreGameId, StoreGame>;

const FILTERS: { id: 'all' | Category; label: string }[] = [
  { id: 'all', label: 'Tümü' },
  { id: 'kart', label: 'Kart' },
  { id: 'tas', label: 'Taş' },
  { id: 'kumarhane', label: 'Kumarhane' },
  { id: 'bilgi', label: 'Bilgi' },
];

/** Kumarhane salonunda, kurpiyerli tanıtılan oyunlar. */
const salonOf = (id: StoreGameId): CasinoGame | null => (id === 'poker' || id === 'batak' || id === 'blackjack' ? id : null);

const themeVars = (g: StoreGame) => ({ '--g1': g.theme[0], '--g2': g.theme[1] }) as React.CSSProperties;

function LiveBadge({ live }: { live?: GameLive }) {
  if (!live || (!live.tables && !live.players)) return null;
  return (
    <span className="gs-live">
      <i aria-hidden />
      {live.players > 0 ? `${live.players} kişi oynuyor` : `${live.tables} masa açık`}
    </span>
  );
}

export function GamesStore({
  open,
  onPlay,
  onClose,
  active,
  live,
}: {
  open: boolean;
  onPlay: (id: StoreGameId) => void;
  onClose: () => void;
  /** Bitmemiş bir masada oturan oyuncu için düğme "Devam et" olur. */
  active?: Partial<Record<StoreGameId, boolean>>;
  live?: Partial<Record<StoreGameId, GameLive>>;
}) {
  const [filter, setFilter] = useState<'all' | Category>('all');

  // Esc mağazadan sesli odaya döndürür.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const running = GAMES.filter((g) => active?.[g.id]);
  const totalPlayers = GAMES.reduce((n, g) => n + (live?.[g.id]?.players ?? 0), 0);
  const featured = GAMES[0];
  const shown = useMemo(
    () => GAMES.filter((g) => (filter === 'all' ? g.id !== featured.id : g.cats.includes(filter))),
    [filter, featured.id],
  );

  return (
    <div className={`gs-layer ${open ? '' : 'is-hidden'}`}>
      <div className="gs-topbar">
        <button type="button" className="gs-back" onClick={onClose}>
          <ArrowLeft size={16} strokeWidth={2.4} />
          <span>Sesli odaya dön</span>
        </button>
        <span className="gs-topbar-hint">Esc</span>
      </div>
      <div className="gs-inner">
        <header className="gs-head">
          <span className="gs-kicker"><Sparkles size={13} /> Kule Oyunları</span>
          <h1>Oyun Mağazası</h1>
          <p>Odadan ayrılmadan, sesli sohbet sürerken oyna. Hepsi ücretsiz; arkadaşın yoksa botlar hazır.</p>
          {totalPlayers > 0 && (
            <span className="gs-online"><i aria-hidden /> Bu odada şu an <b>{totalPlayers}</b> kişi oynuyor</span>
          )}
        </header>

        {running.length > 0 && (
          <section className="gs-section" aria-label="Devam eden oyunlar">
            <h3 className="gs-section-title">Seni bekleyen masalar</h3>
            <div className="gs-resume-row">
              {running.map((g) => (
                <button key={g.id} type="button" className="gs-resume" style={themeVars(g)} onClick={() => onPlay(g.id)}>
                  <span className="gs-resume-art">{g.art}</span>
                  <span className="gs-resume-txt">
                    <b>{g.name}</b>
                    <small>Masan sürüyor · sıranı kaçırma</small>
                  </span>
                  <span className="gs-resume-go">Devam et <ChevronRight size={15} strokeWidth={2.6} /></span>
                </button>
              ))}
            </div>
          </section>
        )}

        <div className="gs-filters" role="tablist" aria-label="Kategori">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} className={filter === f.id ? 'on' : ''} onClick={() => setFilter(f.id)}>
              {f.label}
            </button>
          ))}
        </div>

        {filter === 'all' && (
          <article className={`gs-hero ${salonOf(featured.id) ? `casino cs-${featured.id}` : ''}`} style={themeVars(featured)}>
            {salonOf(featured.id) && <Bulbs />}
            <div className="gs-hero-glow" aria-hidden />
            <div className="gs-hero-copy">
              <span className="gs-hero-badge">{featured.badge ?? 'Öne çıkan'}</span>
              <h2>{featured.name}</h2>
              <span className="gs-hero-tag">{featured.tagline} · {featured.players} oyuncu</span>
              <p>{featured.desc}</p>
              <div className="gs-hero-actions">
                <button type="button" className="gs-play big" onClick={() => onPlay(featured.id)}>
                  <Play size={16} fill="currentColor" /> {active?.[featured.id] ? 'Devam et' : 'Hemen oyna'}
                </button>
                <LiveBadge live={live?.[featured.id]} />
              </div>
            </div>
            {salonOf(featured.id)
              ? <div className="gs-hero-dealer" aria-hidden><Dealer game={salonOf(featured.id)!} sizes="360px" /></div>
              : <div className="gs-hero-art" aria-hidden>{featured.art}</div>}
          </article>
        )}

        <div className="gs-grid">
          {shown.map((g, i) => (
            <article key={g.id} className="gs-card" style={{ ...themeVars(g), ['--i' as string]: i }}>
              <button type="button" className={`gs-banner ${salonOf(g.id) ? `casino cs-${g.id}` : ''}`} onClick={() => onPlay(g.id)} aria-label={`${g.name} oyna`}>
                {salonOf(g.id) && <Dealer game={salonOf(g.id)!} sizes="260px" />}
                <span className="gs-banner-art">{g.art}</span>
                {g.badge && <span className="gs-badge">{g.badge}</span>}
                <LiveBadge live={live?.[g.id]} />
              </button>
              <div className="gs-body">
                <div className="gs-title-row">
                  <h2>{g.name}</h2>
                  <span className="gs-players"><Users size={13} /> {g.players}</span>
                </div>
                <span className="gs-tagline">{g.tagline}</span>
                <p>{g.desc}</p>
                <div className="gs-tags">{g.tags.map((t) => <i key={t}>{t}</i>)}</div>
              </div>
              <button type="button" className={`gs-play ${active?.[g.id] ? 'resume' : ''}`} onClick={() => onPlay(g.id)}>
                {active?.[g.id] ? <>Devam et <ChevronRight size={16} strokeWidth={2.6} /></> : <><Play size={14} fill="currentColor" /> Oyna</>}
              </button>
            </article>
          ))}
          {filter === 'all' && (
            <article className="gs-card soon" aria-hidden style={{ ['--i' as string]: shown.length } as React.CSSProperties}>
              <div className="gs-banner soon"><span>+</span></div>
              <div className="gs-body">
                <h2>Yakında</h2>
                <span className="gs-tagline">Yeni oyunlar geliyor</span>
                <p>Mağazaya eklenecek yeni oyunlar burada görünecek.</p>
              </div>
            </article>
          )}
        </div>
        {/* Müziğin lisansı (CC BY 4.0) bu satırı şart koşar. */}
        <p className="gs-credit">
          Kart masalarındaki müzik: Backbay Lounge, Airport Lounge, Bossa Antigua, Deuces · <a href="https://incompetech.com" target="_blank" rel="noreferrer">Kevin MacLeod (incompetech.com)</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>
        </p>
      </div>
    </div>
  );
}
