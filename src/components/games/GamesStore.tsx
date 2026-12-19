'use client';

import { X } from 'lucide-react';
import { OkeyPlusMark } from './OkeyPlusMark';

export type StoreGameId = 'okey' | 'linkup' | 'blackjack' | 'batak';

interface StoreGame {
  id: StoreGameId;
  name: string;
  tagline: string;
  desc: string;
  tags: string[];
  art: React.ReactNode;
}

function LinkupArt() {
  return (
    <svg viewBox="0 0 80 80" aria-hidden>
      <defs>
        <radialGradient id="lu-art-bg" cx="35%" cy="28%" r="80%">
          <stop offset="0%" stopColor="#3fcf7c" />
          <stop offset="55%" stopColor="#14884a" />
          <stop offset="100%" stopColor="#0a4a28" />
        </radialGradient>
      </defs>
      <circle cx="40" cy="40" r="40" fill="url(#lu-art-bg)" />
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
  return (
    <svg viewBox="0 0 80 80" aria-hidden>
      <defs>
        <radialGradient id="bt-art-bg" cx="35%" cy="28%" r="85%">
          <stop offset="0%" stopColor="#d83a3a" />
          <stop offset="60%" stopColor="#a31818" />
          <stop offset="100%" stopColor="#5a0c0c" />
        </radialGradient>
      </defs>
      <circle cx="40" cy="40" r="40" fill="url(#bt-art-bg)" />
      <g transform="rotate(-22 40 62)"><rect x="22" y="16" width="24" height="34" rx="3.5" fill="#fff" /><text x="34" y="40" textAnchor="middle" fontFamily="Georgia, serif" fontWeight="700" fontSize="20" fill="#14110f">K</text><text x="27" y="27" fontSize="8" fill="#14110f">♠</text></g>
      <g transform="rotate(0 40 62)"><rect x="28" y="12" width="24" height="34" rx="3.5" fill="#fff" /><text x="40" y="36" textAnchor="middle" fontFamily="Georgia, serif" fontWeight="700" fontSize="20" fill="#c62828">A</text><text x="33" y="23" fontSize="8" fill="#c62828">♥</text></g>
      <g transform="rotate(22 40 62)"><rect x="34" y="16" width="24" height="34" rx="3.5" fill="#fff" /><text x="46" y="40" textAnchor="middle" fontFamily="Georgia, serif" fontWeight="700" fontSize="20" fill="#14110f">Q</text><text x="39" y="27" fontSize="8" fill="#14110f">♣</text></g>
      <rect x="14" y="56" width="52" height="12" rx="6" fill="#fff" />
      <text x="40" y="65" textAnchor="middle" fontFamily="Outfit, Inter, sans-serif" fontWeight="800" fontSize="8" letterSpacing="1" fill="#14110f">BATAK</text>
    </svg>
  );
}

function BlackjackArt() {
  return (
    <svg viewBox="0 0 80 80" aria-hidden>
      <defs>
        <radialGradient id="bj-art-bg" cx="35%" cy="28%" r="85%">
          <stop offset="0%" stopColor="#1f8a52" />
          <stop offset="60%" stopColor="#0d4a2a" />
          <stop offset="100%" stopColor="#06281a" />
        </radialGradient>
      </defs>
      <circle cx="40" cy="40" r="40" fill="url(#bj-art-bg)" />
      <circle cx="40" cy="40" r="35" fill="none" stroke="#e8c46a" strokeOpacity=".7" strokeWidth="1.5" />
      <g transform="rotate(-14 30 38)"><rect x="16" y="18" width="26" height="36" rx="3.5" fill="#fff" /><text x="29" y="43" textAnchor="middle" fontFamily="Georgia, serif" fontWeight="700" fontSize="22" fill="#14110f">A</text><text x="21" y="30" fontSize="9" fill="#14110f">♠</text></g>
      <g transform="rotate(10 50 40)"><rect x="38" y="20" width="26" height="36" rx="3.5" fill="#fff" /><text x="51" y="45" textAnchor="middle" fontFamily="Georgia, serif" fontWeight="700" fontSize="20" fill="#c62828">K</text><text x="43" y="32" fontSize="9" fill="#c62828">♥</text></g>
      <circle cx="40" cy="62" r="9" fill="#c62828" stroke="#fff" strokeWidth="2" strokeDasharray="3 2.2" />
      <text x="40" y="65.5" textAnchor="middle" fontFamily="Outfit, sans-serif" fontWeight="800" fontSize="9" fill="#fff">21</text>
    </svg>
  );
}

const GAMES: StoreGame[] = [
  {
    id: 'okey',
    name: '101Kule',
    tagline: '101 Okey · 4 oyuncu',
    desc: 'Odadaki arkadaşlarınla ya da akıllı botlarla 101 oyna. Seri, çift, işleme ve okey değiştirme dahil tam kurallar.',
    tags: ['4 kişi', 'Botlu', '11 el'],
    art: <OkeyPlusMark />,
  },
  {
    id: 'linkup',
    name: 'LinkUp XI',
    tagline: 'Futbol bilgi düellosu · 2 oyuncu',
    desc: 'İki kulübün ortak futbolcusunu rakibinden önce bul. 3 turu alan kazanır. Karşılıklı ya da bilgisayara karşı.',
    tags: ['2 kişi', 'Bilgisayara karşı', '4 mod'],
    art: <LinkupArt />,
  },
  {
    id: 'blackjack',
    name: 'Blackjack 21',
    tagline: 'Kumarhane masası · 1–7 oyuncu',
    desc: 'Otomatik krupiyeli gerçek 6 desteli masa. Sigorta, katlama ve bölme dahil; blackjack 3:2 öder.',
    tags: ['1–7 kişi', 'Krupiye PC', '3:2'],
    art: <BlackjackArt />,
  },
  {
    id: 'batak',
    name: 'Batak',
    tagline: 'Tekli ve Eşli · 4 oyuncu',
    desc: 'İhale, koz ve el toplama. Botlarla ya da arkadaşlarınla oyna; isteyen bir botun yerine geçebilir.',
    tags: ['4 kişi', 'Tekli · Eşli', 'Botlu'],
    art: <BatakArt />,
  },
];

export function GamesStore({
  open,
  onPlay,
  onClose,
  active,
}: {
  open: boolean;
  onPlay: (id: StoreGameId) => void;
  onClose: () => void;
  /** Bitmemiş bir masada oturan oyuncu için düğme "Devam et" olur. */
  active?: Partial<Record<StoreGameId, boolean>>;
}) {
  return (
    <div className={`gs-layer ${open ? '' : 'is-hidden'}`}>
      <button type="button" className="gs-close" onClick={onClose} aria-label="Mağazayı kapat">
        <X size={16} />
      </button>
      <div className="gs-inner">
        <header className="gs-head">
          <span className="gs-kicker">Kule Oyunları</span>
          <h1>Oyun Mağazası</h1>
          <p>Odadan ayrılmadan sesli sohbet ederken oyna. Hepsi ücretsiz.</p>
        </header>
        <div className="gs-grid">
          {GAMES.map((g) => (
            <article key={g.id} className="gs-card">
              <div className="gs-art">{g.art}</div>
              <div className="gs-body">
                <h2>{g.name}</h2>
                <span className="gs-tagline">{g.tagline}</span>
                <p>{g.desc}</p>
                <div className="gs-tags">{g.tags.map((t) => <i key={t}>{t}</i>)}</div>
              </div>
              <button type="button" className="gs-play" onClick={() => onPlay(g.id)}>{active?.[g.id] ? 'Devam et' : 'Oyna'}</button>
            </article>
          ))}
          <article className="gs-card soon" aria-hidden>
            <div className="gs-art soon">+</div>
            <div className="gs-body">
              <h2>Yakında</h2>
              <span className="gs-tagline">Yeni oyunlar geliyor</span>
              <p>Mağazaya eklenecek yeni oyunlar burada görünecek.</p>
            </div>
          </article>
        </div>
      </div>
    </div>
  );
}
