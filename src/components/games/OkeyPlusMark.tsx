'use client';

import { useId } from 'react';

/** 101 Okey Plus simgesi — mavi/teal zemin üzerine altın 101 */
export function OkeyPlusMark({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '');
  const bg = `${id}-bg`;
  const gold = `${id}-gold`;

  return (
    <svg className={className} viewBox="0 0 80 80" aria-hidden>
      <defs>
        <radialGradient id={bg} cx="38%" cy="32%" r="75%">
          <stop offset="0%" stopColor="#1e9bb8" />
          <stop offset="45%" stopColor="#0d7a9a" />
          <stop offset="100%" stopColor="#045570" />
        </radialGradient>
        <linearGradient id={gold} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffe97a" />
          <stop offset="50%" stopColor="#f0c040" />
          <stop offset="100%" stopColor="#c88a10" />
        </linearGradient>
      </defs>

      {/* Arka plan */}
      <circle cx="40" cy="40" r="40" fill={`url(#${bg})`} />
      {/* Parlaklık */}
      <circle cx="28" cy="22" r="18" fill="#fff" opacity="0.08" />

      {/* 101 yazısı */}
      <g
        fill={`url(#${gold})`}
        stroke="#7a4800"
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
      <rect x="0" y="56" width="80" height="18" rx="0" fill="#c62828" />
      <rect x="0" y="56" width="80" height="3" fill="#ef5350" opacity="0.5" />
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
