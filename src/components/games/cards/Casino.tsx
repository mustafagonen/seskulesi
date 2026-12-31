/* eslint-disable @next/next/no-img-element -- saydam, önceden boyutlanmış webp */
import type { CSSProperties } from 'react';
import { useGameLook } from '@/lib/game-look';

/** Bütün oyunların ortak salon parçaları. Görseller: `scripts/cut-dealer.py` (kurpiyer), `scripts/build-salons.mjs` (salon). */
export type CasinoGame = 'batak' | 'poker' | 'blackjack' | 'okey' | 'linkup';

/** Yükleme ekranında zıplayan simgeler: kartta takım, okeyde taş, futbolda diziliş. */
const SIGNS: Partial<Record<CasinoGame, string[]>> = { okey: ['1', '0', '1', '★'], linkup: ['4', '3', '3', 'XI'] };

/** Görselin yüksekliğine oranla: başın tepesi ve masanın gövdeyi örttüğü bel hizası. */
const HEAD = 0.04, WAIST = 0.84;

/** Kurpiyer: beş salonun ortak yüzü, kıyafeti salonun renginde; evli modunda erkektir. Genişliği kapsayıcısı belirler. */
export function Dealer({ game, sizes = '320px' }: { game: CasinoGame; sizes?: string }) {
  const { married } = useGameLook();
  const src = `/casino/kurpiyer-${married ? 'bey-' : ''}${game}`;
  return (
    <span className="cs-dealer" aria-hidden>
      <img alt="" draggable={false} width={1122} height={1402} decoding="async" src={`${src}.webp`} srcSet={`${src}-s.webp 600w, ${src}.webp 1122w`} sizes={sizes} />
    </span>
  );
}

/** 3B masanın arkasında duran kurpiyer. `at`: masanın köşesinin ekrandaki yeri; gövdenin altını masa örter. */
export function StageDealer({ game, at, top, width, line, flip }: {
  game: CasinoGame; at: { x: number; y: number } | null; top: number; /** Alanın genişliği. */ width: number; line?: string; flip?: boolean;
}) {
  if (!at) return null;
  // Dikey ekranda sağ köşede durur ve sağ kolu kenardan taşabilir; yüzü karşıdaki oyuncunun plakasına değmez.
  const h = Math.max(110, Math.min((at.y - top) / (WAIST - HEAD), flip ? width * 0.78 : Infinity));
  const y = at.y - h * WAIST;
  const style = {
    left: flip ? width - h * 0.31 : Math.max(h * 0.36, at.x), top: y, height: h, width: h * 0.8,
    '--say': `${Math.max(h * 0.09, (flip ? 62 : 52) - y)}px`,
  } as CSSProperties;
  return (
    <div className={`cs-stage-dealer ${flip ? 'flip' : ''}`} style={style}>
      <Dealer game={game} sizes={`${Math.round(h * 0.8)}px`} />
      {line && <span key={line} className="cs-say">{line}</span>}
    </div>
  );
}

/** Yükleme ekranı: salon ışıkları, kurpiyer ve dönen rulet çemberi. */
export function CasinoLoader({ game, text, boot = false }: { game: CasinoGame; text: string; boot?: boolean }) {
  return (
    <div className={`cs-loader cs-${game} ${boot ? 'boot' : ''}`} role="status">
      <div className="cs-loader-in">
        <div className="cs-loader-pic">
          <span className="cs-wheel" aria-hidden />
          <span className="cs-loader-who"><Dealer game={game} sizes="360px" /></span>
        </div>
        <div className={`cs-suits ${SIGNS[game] ? 'signs' : ''}`} aria-hidden>{(SIGNS[game] ?? ['♠', '♥', '♦', '♣']).map((x, i) => <i key={i}>{x}</i>)}</div>
        <b>{text}</b>
        <span className="cs-loadbar" aria-hidden><i /></span>
      </div>
    </div>
  );
}

/** Kazanınca yağan altınlar ve konfeti. Yalnızca CSS; hareket azaltma tercihinde görünmez. */
export function CoinRain({ big = false }: { big?: boolean }) {
  const n = big ? 46 : 26;
  return (
    <div className="cs-rain" aria-hidden>
      {Array.from({ length: n }, (_, i) => {
        const r = (k: number) => { const x = Math.sin(i * 91.7 + k * 47.3) * 43758.5453; return x - Math.floor(x); };
        const style = {
          left: `${r(1) * 100}%`, '--s': `${(i % 3 ? 14 : 9) + r(2) * 12}px`, '--t': `${2.1 + r(3) * 1.7}s`, '--d': `${r(4) * 1.3}s`,
          '--x': `${(r(5) - 0.5) * 120}px`, '--c': ['#ff5f8a', '#ffd76a', '#7ecbff', '#fff4d0'][i % 4],
        } as CSSProperties;
        return <i key={i} className={i % 3 ? 'coin' : 'paper'} style={style} />;
      })}
    </div>
  );
}

/** Ampullü tabela çerçevesi: kapsayıcısının kenarında sırayla yanan ışıklar. */
export const Bulbs = () => <span className="cs-bulbs" aria-hidden />;

export const PlayMoney = () => <p className="cs-playmoney">Fişler sanaldır; gerçek para yatırılmaz, kazanılmaz.</p>;
