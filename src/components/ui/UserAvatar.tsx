'use client';

import React, { useId } from 'react';
import { useRank, type Rank } from '@/hooks/useRanks';
import { initials } from '@/lib/initials';
import type { Tier } from '@/lib/ranks';
import { rankTitle } from '@/components/ui/RankBadge';

// Kullanıcı avatarı: ortada baş harfler, çevresinde kademenin metal çerçevesi,
// altta seviye plakası. Fotoğraf hiçbir yerde kullanılmaz.
//
// Çizim 100×100 ölçektedir; süsler bu alanın dışına biraz taşar, bu yüzden
// avatarı saran kutu `overflow: hidden` olmamalı. Kutu küçüldükçe önce plaka
// büyür, sonra süsler ve plaka gizlenir (globals.css, "Kullanıcı avatarı").

/** Kişiye özel zemin: aynı kimlik her yerde aynı rengi alır. */
const PALETTE: readonly [string, string][] = [
  ['#4A5BE0', '#161B57'], ['#12988A', '#06393A'], ['#C04768', '#471025'], ['#8347DB', '#2B1158'],
  ['#C8682A', '#4C1D08'], ['#2587CC', '#0A2D54'], ['#339A56', '#0C381F'], ['#B03CA3', '#3C0E3E'],
  ['#64748B', '#1B2331'], ['#A5831F', '#382906'],
];

function paletteOf(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return PALETTE[(h >>> 0) % PALETTE.length];
}

/** Merkezi 50,50 olan çemberde nokta; açı alttan başlar, sağdan yukarı artar. */
function at(r: number, deg: number) {
  const a = (deg * Math.PI) / 180;
  return `${(50 + r * Math.sin(a)).toFixed(2)} ${(50 + r * Math.cos(a)).toFixed(2)}`;
}

/** Çerçeveye yaslanan kanat tüyü: [başlangıç, bitiş, uç yarıçapı, uç açısı]. */
type Feather = [number, number, number, number];
const WINGS: Record<Tier['id'], Feather[]> = {
  caylak: [],
  bronz: [[26, 52, 54.5, 60]],
  gumus: [[24, 50, 57, 58], [46, 70, 55, 79]],
  altin: [[23, 46, 60, 53], [42, 66, 58.5, 75], [62, 86, 56, 96]],
  platin: [[22, 43, 62, 49], [39, 61, 61.5, 69], [57, 80, 60, 90], [76, 98, 57, 109]],
  elmas: [[21, 41, 64, 45], [37, 58, 64, 64], [54, 76, 63, 84], [72, 94, 61, 105], [91, 112, 57.5, 124]],
  efsane: [[20, 40, 67, 42], [36, 57, 67.5, 61], [53, 75, 66.5, 81], [71, 93, 64.5, 102], [89, 111, 61.5, 122], [108, 128, 57.5, 140]],
};

function feather([a0, a1, rTip, aTip]: Feather) {
  const r = 46.5;
  return `M${at(r, a0)} Q${at(rTip - 1.5, a0 + (aTip - a0) * 0.45)} ${at(rTip, aTip)} Q${at(r + 3, a1 + (aTip - a1) * 0.35)} ${at(r, a1)} A${r} ${r} 0 0 1 ${at(r, a0)} Z`;
}

/** Tepedeki süs: sahibinde taç, Gümüş'ten itibaren kademeyle büyüyen taş. */
function Crest({ tier, owner, id }: { tier: Tier; owner: boolean; id: string }) {
  if (owner) {
    return (
      <g className="ua-crest">
        <path d="M36.5 4.6 L34.4 -8.6 L42.4 -3.2 L50 -13.4 L57.6 -3.2 L65.6 -8.6 L63.5 4.6 Q50 0.8 36.5 4.6 Z" fill={`url(#${id}crown)`} stroke="#5b3603" strokeWidth="1" strokeLinejoin="round" />
        <path d="M36.9 7.6 Q50 3.6 63.1 7.6 L63.5 4.4 Q50 0.4 36.5 4.4 Z" fill="#8a5a08" />
        <circle cx="50" cy="-3" r="2.3" fill="#e5304a" stroke="#fff0b8" strokeWidth=".6" />
        <circle cx="34.4" cy="-9.2" r="1.7" fill="#fff0b8" /><circle cx="50" cy="-14.2" r="1.9" fill="#fff0b8" /><circle cx="65.6" cy="-9.2" r="1.7" fill="#fff0b8" />
      </g>
    );
  }
  const size = { caylak: 0, bronz: 0, gumus: 4.4, altin: 5.6, platin: 6.4, elmas: 7.6, efsane: 8.6 }[tier.id];
  if (!size) return null;
  const y = 3.6;
  const w = size * 0.78;
  return (
    <g className="ua-crest">
      {size > 6 && (
        <g fill={`url(#${id}ring)`} stroke="rgba(6,8,14,.75)" strokeWidth=".9" strokeLinejoin="round">
          <path d={`M${50 - w - 1} ${y + 2.6} L${50 - w - 11} ${y + 0.4} L${50 - w - 5} ${y - 3.4} L${50 - w + 1.4} ${y - 1.6} Z`} />
          <path d={`M${50 + w + 1} ${y + 2.6} L${50 + w + 11} ${y + 0.4} L${50 + w + 5} ${y - 3.4} L${50 + w - 1.4} ${y - 1.6} Z`} />
        </g>
      )}
      <path d={`M50 ${y - size * 1.35} L${50 + w} ${y} L50 ${y + size} L${50 - w} ${y} Z`} fill={`url(#${id}ring)`} stroke="rgba(6,8,14,.8)" strokeWidth="1.1" strokeLinejoin="round" />
      <path d={`M50 ${y - size * 0.95} L${50 + w * 0.6} ${y} L50 ${y + size * 0.62} L${50 - w * 0.6} ${y} Z`} fill={tier.color} />
      <path d={`M50 ${y - size * 0.95} L50 ${y + size * 0.62} L${50 - w * 0.6} ${y} Z`} fill="#fff" opacity=".42" />
    </g>
  );
}

/** Verisi hazır avatarı çizer. `rank` bilinmiyorsa sade gri çerçeve, plakasız. */
export function AvatarView({ name, seed, rank, title }: { name: string; seed: string; rank: Rank | null; title?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const letters = initials(name);
  const [top, bottom] = paletteOf(seed || name);
  const tier = rank?.tier;
  const [light, dark] = tier?.metal ?? ['#6b7280', '#374151'];
  const digits = rank ? String(rank.level) : '';
  const plate = 15 + digits.length * 8;
  const label = title ?? (rank ? `${name} · ${rankTitle(rank)}` : name);
  const wings = tier ? WINGS[tier.id].map(feather) : [];
  return (
    <span className={`user-avatar ${tier ? `tier-${tier.id}` : ''}`} role="img" aria-label={label} title={label} style={{ '--tier': tier?.color ?? '#6b7280' } as React.CSSProperties}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <defs>
          <radialGradient id={`${id}disc`} cx="50%" cy="18%" r="92%">
            <stop offset="0" stopColor={top} />
            <stop offset="1" stopColor={bottom} />
          </radialGradient>
          <linearGradient id={`${id}ring`} x1=".12" y1="0" x2=".88" y2="1">
            <stop offset="0" stopColor={light} />
            <stop offset=".34" stopColor={dark} />
            <stop offset=".56" stopColor={light} />
            <stop offset="1" stopColor={dark} />
          </linearGradient>
          <linearGradient id={`${id}ink`} x1="0" y1="0" x2="0" y2="1">
            <stop offset=".25" stopColor="#fff" />
            <stop offset="1" stopColor="#d5dbea" />
          </linearGradient>
          <linearGradient id={`${id}crown`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff3b8" />
            <stop offset=".45" stopColor="#ffd24a" />
            <stop offset="1" stopColor="#b57a0c" />
          </linearGradient>
        </defs>

        {wings.length > 0 && (
          <g className="ua-orn" fill={`url(#${id}ring)`} stroke="rgba(6,8,14,.78)" strokeWidth="1" strokeLinejoin="round">
            {wings.map((d, i) => <path key={i} d={d} />)}
            <g transform="matrix(-1 0 0 1 100 0)">{wings.map((d, i) => <path key={i} d={d} />)}</g>
          </g>
        )}

        <circle cx="50" cy="50" r="49" fill="#0a0c12" />
        <circle className="ua-ring" cx="50" cy="50" r="45.8" fill="none" stroke={`url(#${id}ring)`} strokeWidth="5" />
        <circle cx="50" cy="50" r="41.6" fill={`url(#${id}disc)`} stroke="#0a0c12" strokeWidth="1.6" />
        <path d="M12.6 40 A39 39 0 0 1 87.4 40 Q50 25 12.6 40 Z" fill="#fff" opacity=".1" />
        <circle cx="50" cy="50" r="39.6" fill="none" stroke="#fff" strokeOpacity=".16" strokeWidth=".9" />

        <text className="ua-text" x="50" y={rank ? 47.5 : 50} dy=".355em" textAnchor="middle" fontSize={letters.length < 2 ? 41 : /W/.test(letters) ? 29 : 34} fill={`url(#${id}ink)`}>{letters}</text>

        {rank && <g className="ua-orn"><Crest tier={rank.tier} owner={rank.owner} id={id} /></g>}

        {rank && (
          <g className="ua-plate">
            <path
              d={`M${50 - plate / 2} 85.5 H${50 + plate / 2} L${50 + plate / 2 + 5} 94 L${50 + plate / 2} 102.5 H${50 - plate / 2} L${50 - plate / 2 - 5} 94 Z`}
              fill="#0c0f17" stroke={`url(#${id}ring)`} strokeWidth="2.2" strokeLinejoin="round"
            />
            <text x="50" y="94" dy=".36em" textAnchor="middle" fontSize="13.5" fill={light}>{digits}</text>
          </g>
        )}
      </svg>
    </span>
  );
}

/**
 * `seed` kullanıcının kimliğidir (oturumdaki id ya da e-posta), `name` ekranda
 * görünen adı. E-posta biliniyorsa verilmeli: süre iki kimlikte de aranır.
 */
export function UserAvatar({ seed, name, email, title }: { seed: string; name?: string | null; email?: string | null; title?: string }) {
  const mail = email ?? (seed.includes('@') ? seed : null);
  const rank = useRank(seed, mail);
  return <AvatarView name={name || '?'} seed={seed} rank={rank.minutes == null ? null : rank} title={title} />;
}
