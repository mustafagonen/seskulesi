'use client';

import React, { useId } from 'react';
import { useRank, type Rank } from '@/hooks/useRanks';
import { COMMANDER_RANK, hoursLabel, nextTier, type Tier } from '@/lib/ranks';

// Seviye rozeti. Kök hesap için Başkomutan nişanı, diğerleri için sesli
// odada geçirdiği süreye göre metal rozet (Bronz → Efsane).

function gid(raw: string) {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '');
}

/** Altın kenarlı kalkan, kırmızı zemin, yıldız ve üç şerit: komutan nişanı. */
export function CommanderEmblem({ size = 20 }: { size?: number }) {
  const id = gid(useId());
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" style={{ flex: 'none', filter: 'drop-shadow(0 0 4px rgba(255,210,74,0.55))' }}>
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFF1B0" />
          <stop offset="0.45" stopColor="#FFD24A" />
          <stop offset="1" stopColor="#A86E08" />
        </linearGradient>
        <linearGradient id={`${id}r`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#D7263D" />
          <stop offset="1" stopColor="#7A0F1F" />
        </linearGradient>
      </defs>
      <path d="M16 1.5 L28.5 6 V15.5 C28.5 23 23 28.2 16 30.5 C9 28.2 3.5 23 3.5 15.5 V6 Z" fill={`url(#${id}g)`} />
      <path d="M16 4.3 L26 7.9 V15.5 C26 21.6 21.6 25.9 16 27.8 C10.4 25.9 6 21.6 6 15.5 V7.9 Z" fill={`url(#${id}r)`} />
      <path d="M16 6.6 l1.55 3.15 3.48.5 -2.52 2.45 .6 3.46 L16 14.53 l-3.11 1.63 .6-3.46 -2.52-2.45 3.48-.5 Z" fill={`url(#${id}g)`} />
      <path d="M9.5 18.2 L16 21.4 L22.5 18.2" stroke={`url(#${id}g)`} strokeWidth="1.9" fill="none" strokeLinejoin="round" strokeLinecap="round" />
      <path d="M10.5 21.6 L16 24.3 L21.5 21.6" stroke={`url(#${id}g)`} strokeWidth="1.7" fill="none" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function TierGlyph({ tier }: { tier: Tier }) {
  const ink = 'rgba(20,16,10,0.72)';
  switch (tier.id) {
    case 'caylak':
      return <circle cx="16" cy="16" r="3.2" fill={ink} />;
    case 'bronz':
      return <path d="M10.5 17.5 L16 13 L21.5 17.5" stroke={ink} strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />;
    case 'gumus':
      return (
        <g stroke={ink} strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10.5 15 L16 10.8 L21.5 15" />
          <path d="M10.5 20.2 L16 16 L21.5 20.2" />
        </g>
      );
    case 'altin':
      return (
        <g stroke={ink} strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10.5 13 L16 9.2 L21.5 13" />
          <path d="M10.5 17.4 L16 13.6 L21.5 17.4" />
          <path d="M10.5 21.8 L16 18 L21.5 21.8" />
        </g>
      );
    case 'platin':
      return <path d="M16 8.6 l2.2 4.5 4.9.7 -3.55 3.45 .84 4.9 L16 19.85 l-4.39 2.3 .84-4.9 -3.55-3.45 4.9-.7 Z" fill={ink} />;
    case 'elmas':
      return (
        <g fill="none" stroke={ink} strokeWidth="1.8" strokeLinejoin="round">
          <path d="M10 13.2 L12.8 9.6 H19.2 L22 13.2 L16 22.6 Z" fill="rgba(20,16,10,0.25)" />
          <path d="M10 13.2 H22 M12.8 9.6 L14.6 13.2 L16 22.6 L17.4 13.2 L19.2 9.6" />
        </g>
      );
    case 'efsane':
      return <path d="M9.4 20.6 L8.6 11.6 L12.6 15 L16 9 L19.4 15 L23.4 11.6 L22.6 20.6 Z" fill={ink} stroke={ink} strokeWidth="1" strokeLinejoin="round" />;
  }
}

/** Altıgen metal madalya; içindeki işaret seviye yükseldikçe değişir. */
export function TierEmblem({ tier, size = 20 }: { tier: Tier; size?: number }) {
  const id = gid(useId());
  const glow = tier.id === 'caylak' ? undefined : `drop-shadow(0 0 3px ${tier.color}66)`;
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" style={{ flex: 'none', filter: glow }}>
      <defs>
        <linearGradient id={`${id}m`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={tier.metal[0]} />
          <stop offset="1" stopColor={tier.metal[1]} />
        </linearGradient>
      </defs>
      <path d="M16 1.8 L28.3 8.9 V23.1 L16 30.2 L3.7 23.1 V8.9 Z" fill={`url(#${id}m)`} />
      <path d="M16 4.6 L25.9 10.3 V21.7 L16 27.4 L6.1 21.7 V10.3 Z" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1" />
      <TierGlyph tier={tier} />
    </svg>
  );
}

function rankTitle(rank: Rank) {
  if (rank.commander) return `${COMMANDER_RANK.name} · Sitenin kurucusu`;
  if (rank.hours == null) return rank.tier.name;
  const next = nextTier(rank.hours);
  const base = `${rank.tier.name} seviye · sesli odada ${hoursLabel(rank.hours)}`;
  return next ? `${base} · ${next.name} için ${hoursLabel(next.hours - rank.hours)} kaldı` : base;
}

export function RankEmblem({ rank, size = 20 }: { rank: Rank; size?: number }) {
  return rank.commander ? <CommanderEmblem size={size} /> : <TierEmblem tier={rank.tier} size={size} />;
}

interface Props {
  userId?: string | null;
  email?: string | null;
  /** icon: yalnızca nişan · pill: nişan + ad · card: profil kartı (süre ve ilerleme). */
  variant?: 'icon' | 'pill' | 'card';
  size?: number;
  style?: React.CSSProperties;
}

export function RankBadge({ userId, email, ...rest }: Props) {
  const rank = useRank(userId, email);
  // Veri gelmeden "Çaylak" göstermek yanıltıcı olur; komutan hariç bekle.
  if (!rank.commander && rank.hours == null) return null;
  return <RankView rank={rank} {...rest} />;
}

/** Verisi hazır bir rütbeyi çizer. */
export function RankView({ rank, variant = 'pill', size, style }: Omit<Props, 'userId' | 'email'> & { rank: Rank }) {
  const title = rankTitle(rank);

  if (variant === 'icon') {
    return (
      <span title={title} style={{ display: 'inline-flex', ...style }}>
        <RankEmblem rank={rank} size={size ?? 16} />
      </span>
    );
  }

  if (variant === 'pill') {
    const color = rank.commander ? COMMANDER_RANK.color : rank.tier.color;
    return (
      <span
        title={title}
        className={rank.commander ? 'rank-pill rank-pill-commander' : 'rank-pill'}
        style={{ '--rank-color': color, ...style } as React.CSSProperties}
      >
        <RankEmblem rank={rank} size={size ?? 14} />
        <span>{rank.commander ? COMMANDER_RANK.name : rank.tier.name}</span>
      </span>
    );
  }

  const next = rank.hours != null ? nextTier(rank.hours) : null;
  const progress = rank.commander || rank.hours == null || !next
    ? 1
    : (rank.hours - rank.tier.hours) / (next.hours - rank.tier.hours);
  const color = rank.commander ? COMMANDER_RANK.color : rank.tier.color;
  return (
    <div className={rank.commander ? 'rank-card rank-card-commander' : 'rank-card'} style={{ '--rank-color': color, ...style } as React.CSSProperties}>
      <RankEmblem rank={rank} size={size ?? 52} />
      <div className="rank-card-body">
        <div className="rank-card-name">{rank.commander ? COMMANDER_RANK.name : `${rank.tier.name} seviye`}</div>
        <div className="rank-card-sub">
          {rank.commander
            ? 'Ses Kulesi\'nin kurucusu · en yüksek rütbe'
            : `Sesli odada ${hoursLabel(rank.hours ?? 0)}`}
        </div>
        {!rank.commander && (
          <>
            <div className="rank-card-bar"><span style={{ width: `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%` }} /></div>
            <div className="rank-card-next">
              {next ? `${next.name} seviyesine ${hoursLabel(next.hours - (rank.hours ?? 0))} kaldı` : 'En yüksek seviyeye ulaştı'}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* ── Rütbe avatarları ─────────────────────────────────────────────
 * Herkes rütbesinin avatarını taşır: aynı seviyedeki herkes aynı avatarı,
 * Başkomutan ise tek başına bambaşka bir avatarı. 64×64 ölçekte çizilir.
 */

const SHOULDERS = 'M8 66 C8 49 19 41.5 32 41.5 C45 41.5 56 49 56 66 Z';

function TierAvatarArt({ tier, id }: { tier: Tier; id: string }) {
  const [light, dark] = tier.metal;
  return (
    <>
      <defs>
        <radialGradient id={`${id}bg`} cx="50%" cy="38%" r="75%">
          <stop offset="0" stopColor={tier.color} stopOpacity="0.55" />
          <stop offset="0.55" stopColor={dark} stopOpacity="0.55" />
          <stop offset="1" stopColor="#0b0b10" />
        </radialGradient>
        <linearGradient id={`${id}fig`} x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor={light} />
          <stop offset="1" stopColor={dark} />
        </linearGradient>
        <linearGradient id={`${id}uni`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={dark} />
          <stop offset="1" stopColor="#15151c" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" fill={`url(#${id}bg)`} />
      <circle cx="32" cy="30" r="25" fill="none" stroke={light} strokeOpacity="0.22" strokeWidth="1" />
      <circle cx="32" cy="30" r="20" fill="none" stroke={light} strokeOpacity="0.12" strokeWidth="0.8" />
      {/* omuzlar: üniforma, metal yaka şeritleri */}
      <path d={SHOULDERS} fill={`url(#${id}uni)`} />
      <path d="M24.5 42.6 L32 52 L39.5 42.6" fill="none" stroke={light} strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M12.5 50 Q17 45 23.5 43.4" stroke={light} strokeOpacity="0.7" strokeWidth="2.6" strokeLinecap="round" fill="none" />
      <path d="M51.5 50 Q47 45 40.5 43.4" stroke={light} strokeOpacity="0.7" strokeWidth="2.6" strokeLinecap="round" fill="none" />
      {/* boyun ve baş */}
      <path d="M27.5 35 h9 v7.5 l-4.5 3 -4.5 -3 Z" fill={`url(#${id}fig)`} opacity="0.85" />
      <ellipse cx="32" cy="25.5" rx="10.2" ry="11.4" fill={`url(#${id}fig)`} />
      <path d="M21.8 24 C22 15.5 27 12.6 32 12.6 C37 12.6 42 15.5 42.2 24 C39 20.5 35.6 19.4 32 19.4 C28.4 19.4 25 20.5 21.8 24 Z" fill={dark} opacity="0.75" />
      {/* göğüs nişanı */}
      <g transform="translate(32 55) scale(0.5) translate(-16 -16)">
        <path d="M16 1.8 L28.3 8.9 V23.1 L16 30.2 L3.7 23.1 V8.9 Z" fill={`url(#${id}fig)`} stroke="rgba(0,0,0,0.35)" strokeWidth="1.2" />
        <TierGlyph tier={tier} />
      </g>
    </>
  );
}

function CommanderAvatarArt({ id }: { id: string }) {
  const rays = Array.from({ length: 16 }, (_, i) => i * 22.5);
  return (
    <>
      <defs>
        <radialGradient id={`${id}bg`} cx="50%" cy="36%" r="78%">
          <stop offset="0" stopColor="#E03A3E" />
          <stop offset="0.5" stopColor="#8E1020" />
          <stop offset="1" stopColor="#2A0308" />
        </radialGradient>
        <linearGradient id={`${id}gold`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFF1B0" />
          <stop offset="0.45" stopColor="#FFD24A" />
          <stop offset="1" stopColor="#A86E08" />
        </linearGradient>
        <linearGradient id={`${id}uni`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2B3550" />
          <stop offset="1" stopColor="#0E1220" />
        </linearGradient>
        <linearGradient id={`${id}face`} x1="0" y1="0" x2="0.5" y2="1">
          <stop offset="0" stopColor="#F3D9A4" />
          <stop offset="1" stopColor="#B88A3E" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" fill={`url(#${id}bg)`} />
      {/* altın ışınlar */}
      <g transform="translate(32 26)" opacity="0.38">
        {rays.map((deg) => (
          <path key={deg} d="M-2.2 -44 L2.2 -44 L0 -9 Z" fill={`url(#${id}gold)`} transform={`rotate(${deg})`} />
        ))}
      </g>
      <circle cx="32" cy="26" r="26" fill="none" stroke="#FFD24A" strokeOpacity="0.55" strokeWidth="1.2" />
      {/* üniforma, apoletler, yaka */}
      <path d={SHOULDERS} fill={`url(#${id}uni)`} />
      <path d="M9.5 50.5 Q13 45 21.5 43.2 L23.5 47 Q16 48.6 12 53 Z" fill={`url(#${id}gold)`} />
      <path d="M54.5 50.5 Q51 45 42.5 43.2 L40.5 47 Q48 48.6 52 53 Z" fill={`url(#${id}gold)`} />
      <path d="M25 42.4 L32 51.5 L39 42.4" fill="none" stroke={`url(#${id}gold)`} strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M32 51.5 V66" stroke={`url(#${id}gold)`} strokeWidth="1.2" />
      {/* boyun ve yüz */}
      <path d="M27.5 35.5 h9 v7 l-4.5 3 -4.5 -3 Z" fill={`url(#${id}face)`} opacity="0.9" />
      <ellipse cx="32" cy="27" rx="9.8" ry="10.8" fill={`url(#${id}face)`} />
      {/* siperlikli komutan şapkası */}
      <path d="M17.5 19.5 C17.5 11 25 7.2 32 7.2 C39 7.2 46.5 11 46.5 19.5 C42 18 37 17.3 32 17.3 C27 17.3 22 18 17.5 19.5 Z" fill={`url(#${id}uni)`} stroke="#FFD24A" strokeOpacity="0.5" strokeWidth="0.6" />
      <path d="M20.5 19.4 C24.5 17.9 28.2 17.3 32 17.3 C35.8 17.3 39.5 17.9 43.5 19.4 L43 22.6 C39.3 21.3 35.7 20.8 32 20.8 C28.3 20.8 24.7 21.3 21 22.6 Z" fill={`url(#${id}gold)`} />
      <path d="M21 22.6 C24.7 21.3 28.3 20.8 32 20.8 C35.7 20.8 39.3 21.3 43 22.6 C40 25.3 36 26 32 26 C28 26 24 25.3 21 22.6 Z" fill="#0B0D14" />
      <path d="M32 9.8 l1.35 2.75 3.03.44 -2.19 2.13 .52 3.02 L32 16.7 l-2.71 1.43 .52-3.02 -2.19-2.13 3.03-.44 Z" fill={`url(#${id}gold)`} />
      {/* göğüs: kalkan nişanı */}
      <g transform="translate(43 55) scale(0.3) translate(-16 -16)">
        <path d="M16 1.5 L28.5 6 V15.5 C28.5 23 23 28.2 16 30.5 C9 28.2 3.5 23 3.5 15.5 V6 Z" fill={`url(#${id}gold)`} />
        <path d="M16 4.3 L26 7.9 V15.5 C26 21.6 21.6 25.9 16 27.8 C10.4 25.9 6 21.6 6 15.5 V7.9 Z" fill="#B31B2E" />
        <path d="M16 6.6 l1.55 3.15 3.48.5 -2.52 2.45 .6 3.46 L16 14.53 l-3.11 1.63 .6-3.46 -2.52-2.45 3.48-.5 Z" fill={`url(#${id}gold)`} />
      </g>
      <g fill={`url(#${id}gold)`}>
        <rect x="16.5" y="53" width="7" height="1.8" rx="0.5" />
        <rect x="16.5" y="56" width="7" height="1.8" rx="0.5" />
      </g>
    </>
  );
}

/** Veri gelene kadar gösterilen sade siluet. */
function PlaceholderAvatarArt() {
  return (
    <>
      <rect width="64" height="64" fill="#1c1c24" />
      <path d={SHOULDERS} fill="#2c2c38" />
      <ellipse cx="32" cy="25.5" rx="10.2" ry="11.4" fill="#2c2c38" />
    </>
  );
}

/** Rütbe avatarı. Kök hesap Başkomutan avatarını, diğerleri seviyelerinin avatarını alır. */
export function RankAvatar({ rank, title, className }: { rank: Rank | null; title?: string; className?: string }) {
  const id = gid(useId());
  const label = title ?? (rank ? (rank.commander ? COMMANDER_RANK.name : rank.tier.name) : '');
  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-label={label} preserveAspectRatio="xMidYMid slice">
      {label && <title>{label}</title>}
      {!rank ? <PlaceholderAvatarArt /> : rank.commander ? <CommanderAvatarArt id={id} /> : <TierAvatarArt tier={rank.tier} id={id} />}
    </svg>
  );
}
