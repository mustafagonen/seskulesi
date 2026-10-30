'use client';

import { useId } from 'react';

/** Facebook 101 Plus ikonunu anımsatan keçe + fildişi 101 + kırmızı PLUS. */
export function Kule101Mark({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '');
  const felt = `${id}-felt`;
  const ivory = `${id}-ivory`;

  return (
    <svg className={className} viewBox="0 0 80 80" aria-hidden>
      <defs>
        <radialGradient id={felt} cx="34%" cy="28%" r="78%">
          <stop offset="0%" stopColor="#4ad67a" />
          <stop offset="42%" stopColor="#1fb85a" />
          <stop offset="100%" stopColor="#0b7a38" />
        </radialGradient>
        <linearGradient id={ivory} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff6d8" />
          <stop offset="55%" stopColor="#f0d9a0" />
          <stop offset="100%" stopColor="#d4b06a" />
        </linearGradient>
      </defs>
      <circle cx="40" cy="40" r="40" fill={`url(#${felt})`} />
      <circle cx="28" cy="22" r="18" fill="#fff" opacity="0.08" />

      <g
        fill={`url(#${ivory})`}
        stroke="#6b3e12"
        strokeWidth="2.2"
        strokeLinejoin="round"
        paintOrder="stroke fill"
      >
        <path d="M14.8 26.2 25 20.8h5.2V51.6H22.4V30.2l-7.6 3.2z" />
        <path
          fillRule="evenodd"
          d="M40 20.6c8.8 0 14.6 6.6 14.6 16.6S48.8 53.8 40 53.8 25.4 47.2 25.4 37.2 31.2 20.6 40 20.6zm0 8.2c-4.1 0-6.7 3.4-6.7 8.4s2.6 8.5 6.7 8.5 6.7-3.5 6.7-8.5-2.6-8.4-6.7-8.4z"
        />
        <path d="M54.8 26.2 65 20.8h5.2V51.6H62.4V30.2l-7.6 3.2z" />
      </g>

      <path d="M0 50h80v18H0z" fill="#c62828" />
      <path d="M0 50h80v3.2H0z" fill="#ef5350" opacity="0.55" />
      <text
        x="40"
        y="63.4"
        textAnchor="middle"
        fill="#fff"
        fontFamily="Outfit, Inter, sans-serif"
        fontSize="11.5"
        fontWeight="800"
        letterSpacing="2.4"
      >
        PLUS
      </text>
    </svg>
  );
}
