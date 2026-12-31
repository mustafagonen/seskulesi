'use client';

import React, { useId } from 'react';
import { useRank, type Rank } from '@/hooks/useRanks';
import { durationLabel, levelFor, levelProgress, MINUTES_PER_LEVEL, nextTier, TIERS } from '@/lib/ranks';

// Seviye rozeti: kademenin metal altıgeni içinde seviye sayısı.

/** "Seviye 31 · Platin · sesli odada 50 sa" */
export function rankTitle(rank: Rank) {
  const base = `Seviye ${rank.level} · ${rank.tier.name}`;
  return rank.minutes == null ? base : `${base} · sesli odada ${durationLabel(rank.minutes)}`;
}

/** Altıgen metal madalya, içinde seviye. */
export function LevelCrest({ rank, size = 20 }: { rank: Rank; size?: number }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [light, dark] = rank.tier.metal;
  const digits = String(rank.level);
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="level-crest">
      <defs>
        <linearGradient id={`${id}m`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={light} />
          <stop offset=".5" stopColor={dark} />
          <stop offset="1" stopColor={light} />
        </linearGradient>
      </defs>
      <path d="M16 1 L29 8.5 V23.5 L16 31 L3 23.5 V8.5 Z" fill={`url(#${id}m)`} />
      <path d="M16 4 L26.4 10 V22 L16 28 L5.6 22 V10 Z" fill="#0c0f17" />
      <text x="16" y="16" dy=".36em" textAnchor="middle" fontSize={[14.5, 13, 10.5, 8.5][Math.min(digits.length, 4) - 1]} fill={light}>{digits}</text>
    </svg>
  );
}

interface Props {
  userId?: string | null;
  email?: string | null;
  /** chip: adın yanında küçük seviye rozeti · text: "Seviye 31 · Platin" · card: profil kartı. */
  variant?: 'chip' | 'text' | 'card';
  style?: React.CSSProperties;
}

export function RankBadge({ userId, email, ...rest }: Props) {
  const rank = useRank(userId, email);
  // Veri gelmeden "Seviye 1" göstermek yanıltıcı olur.
  if (rank.minutes == null) return null;
  return <RankView rank={rank} {...rest} />;
}

/** Verisi hazır bir seviyeyi çizer. */
export function RankView({ rank, variant = 'chip', style }: Omit<Props, 'userId' | 'email'> & { rank: Rank }) {
  const vars = { '--rank-color': rank.tier.color, ...style } as React.CSSProperties;

  if (variant === 'chip') {
    return <span className="level-chip" title={rankTitle(rank)} style={vars}>{rank.level}</span>;
  }

  if (variant === 'text') {
    return <span className="level-text" title={rankTitle(rank)} style={vars}>Seviye {rank.level} · {rank.tier.name}</span>;
  }

  const minutes = rank.minutes ?? 0;
  const { ratio, left } = levelProgress(minutes);
  const next = nextTier(minutes);
  return (
    <div className="rank-card" style={vars}>
      <LevelCrest rank={rank} size={72} />
      <div className="rank-card-body">
        <div className="rank-card-name"><b>Seviye {rank.level}</b><span>{rank.tier.name}</span></div>
        <div className="rank-card-bar"><span style={{ width: `${Math.round(ratio * 100)}%` }} /></div>
        <div className="rank-card-sub">
          <span>Seviye {rank.level + 1} için {left} dk</span>
          <span>Sesli odada {durationLabel(minutes)}</span>
        </div>
        <ol className="rank-card-tiers" aria-label="Kademeler">
          {TIERS.map((tier) => (
            <li key={tier.id} className={minutes >= tier.minutes ? 'on' : ''} style={{ '--tier': tier.color } as React.CSSProperties} title={tier.minutes ? `${tier.name}: ${durationLabel(tier.minutes)}` : tier.name}>
              <i aria-hidden /><span>{tier.name}</span>
            </li>
          ))}
        </ol>
        <p className="rank-card-note">
          Sesli odada geçen her {MINUTES_PER_LEVEL} dakika 1 seviye kazandırır.
          {next && ` ${next.name} için ${levelFor(next.minutes) > rank.level ? `${levelFor(next.minutes) - rank.level} seviye` : durationLabel(next.minutes - minutes)} kaldı.`}
        </p>
      </div>
    </div>
  );
}
