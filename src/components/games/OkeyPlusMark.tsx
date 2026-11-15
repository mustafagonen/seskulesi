'use client';

import { useId } from 'react';

/** 101Kule simgesi — marka kırmızısı zemin, açık 101. */
export function OkeyPlusMark({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '');
  const bg = `${id}-bg`;
  const face = `${id}-face`;

  return (
    <svg className={className} viewBox="0 0 80 80" aria-hidden>
      <defs>
        <radialGradient id={bg} cx="38%" cy="32%" r="75%">
          <stop offset="0%" stopColor="#ff5c5c" />
          <stop offset="46%" stopColor="#f91515" />
          <stop offset="100%" stopColor="#7a0909" />
        </radialGradient>
        <linearGradient id={face} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff8dc" />
          <stop offset="55%" stopColor="#ffe7a3" />
          <stop offset="100%" stopColor="#f0c36a" />
        </linearGradient>
      </defs>

      {/* Arka plan */}
      <circle cx="40" cy="40" r="40" fill={`url(#${bg})`} />
      {/* Parlaklık */}
      <circle cx="28" cy="22" r="18" fill="#fff" opacity="0.08" />

      {/* 101 yazısı */}
      <g
        fill={`url(#${face})`}
        stroke="#5c0707"
        strokeWidth="2"
        strokeLinejoin="round"
        paintOrder="stroke fill"
      >
        {/* Sol "1" */}
        <path d="M11 25 l7.5-4.5 h3.5 V52 h-6 V31 l-5 2.5z" />
        {/* "0" */}
        <path
          fillRule="evenodd"
          d="M32 21c7.8 0 13 6 13 15.5S39.8 52 32 52s-13-6-13-15.5S24.2 21 32 21zm0 7.2c-3.8 0-6.2 3.3-6.2 8.3S28.2 44.8 32 44.8s6.2-3.3 6.2-8.3S35.8 28.2 32 28.2z"
        />
        {/* Sağ "1" */}
        <path d="M47 25 l7.5-4.5 h3.5 V52 h-6 V31 l-5 2.5z" />
      </g>

      {/* KULE şeridi */}
      <rect x="0" y="56" width="80" height="18" rx="0" fill="#5c0707" />
      <rect x="0" y="56" width="80" height="3" fill="#ff8a8a" opacity="0.55" />
      <text
        x="40" y="70"
        textAnchor="middle"
        fill="#fff"
        fontFamily="Outfit, Inter, sans-serif"
        fontSize="11"
        fontWeight="800"
        letterSpacing="2.5"
      >
        KULE
      </text>
    </svg>
  );
}
