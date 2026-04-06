import { cn } from '@/lib/utils';

interface LogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showText?: boolean;
  className?: string;
  iconOnly?: boolean;
}

const sizes = {
  sm: { icon: 28, text: 'text-base', gap: 'gap-2' },
  md: { icon: 36, text: 'text-xl',  gap: 'gap-2.5' },
  lg: { icon: 48, text: 'text-2xl', gap: 'gap-3' },
  xl: { icon: 64, text: 'text-4xl', gap: 'gap-4' },
};

export function Logo({ size = 'md', showText = true, className, iconOnly = false }: LogoProps) {
  const { icon, text, gap } = sizes[size];

  return (
    <div className={cn('flex items-center', gap, className)}>
      {/* Kuleli Silüet SVG Logosu */}
      <svg
        width={icon}
        height={icon}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="Ses Kulesi Logo"
        style={{ flexShrink: 0 }}
      >
        <defs>
          {/* Amber glow filtresi */}
          <filter id="logoGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="1.5" result="blur" />
            <feFlood floodColor="#f59e0b" floodOpacity="0.6" result="color" />
            <feComposite in="color" in2="blur" operator="in" result="glow" />
            <feMerge>
              <feMergeNode in="glow" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          {/* Gradient tanımları */}
          <linearGradient id="bodyGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
          <linearGradient id="towerGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fcd34d" />
            <stop offset="100%" stopColor="#92400e" />
          </linearGradient>
          <linearGradient id="windowGlow" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fff8dc" />
            <stop offset="100%" stopColor="#fde68a" />
          </linearGradient>
          <radialGradient id="baseGlow" cx="50%" cy="100%" r="50%">
            <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* === ZEMIN PARILTISI === */}
        <ellipse cx="32" cy="58" rx="22" ry="4" fill="url(#baseGlow)" />

        {/* === SOL YAN KULE === */}
        {/* Sol kule gövdesi */}
        <rect x="6" y="30" width="11" height="26" rx="1" fill="url(#towerGrad)" opacity="0.85" />
        {/* Sol kule mazgalları */}
        <rect x="7.5" y="26" width="2.5" height="6" rx="1" fill="#fcd34d" opacity="0.9" />
        <rect x="11" y="26" width="2.5" height="6" rx="1" fill="#fcd34d" opacity="0.9" />
        <rect x="14.5" y="26" width="2" height="6" rx="1" fill="#fcd34d" opacity="0.9" />
        {/* Sol kule pencere */}
        <rect x="9" y="36" width="5" height="6" rx="1" fill="url(#windowGlow)" opacity="0.85" />
        {/* Pencere ışığı yansıması */}
        <rect x="9.5" y="36.5" width="1.5" height="2" rx="0.5" fill="#fff" opacity="0.6" />

        {/* === SAĞ YAN KULE === */}
        {/* Sağ kule gövdesi */}
        <rect x="47" y="30" width="11" height="26" rx="1" fill="url(#towerGrad)" opacity="0.85" />
        {/* Sağ kule mazgalları */}
        <rect x="47.5" y="26" width="2" height="6" rx="1" fill="#fcd34d" opacity="0.9" />
        <rect x="51" y="26" width="2.5" height="6" rx="1" fill="#fcd34d" opacity="0.9" />
        <rect x="54.5" y="26" width="2.5" height="6" rx="1" fill="#fcd34d" opacity="0.9" />
        {/* Sağ kule pencere */}
        <rect x="50" y="36" width="5" height="6" rx="1" fill="url(#windowGlow)" opacity="0.85" />
        {/* Pencere ışığı yansıması */}
        <rect x="50.5" y="36.5" width="1.5" height="2" rx="0.5" fill="#fff" opacity="0.6" />

        {/* === BAĞLANTI DUVARI (Sol - Merkez) === */}
        <rect x="11" y="42" width="12" height="14" rx="0" fill="url(#towerGrad)" opacity="0.75" />

        {/* === BAĞLANTI DUVARI (Sağ - Merkez) === */}
        <rect x="41" y="42" width="12" height="14" rx="0" fill="url(#towerGrad)" opacity="0.75" />

        {/* === ANA MERKEZ KULE === */}
        {/* Merkez kule gövdesi — En uzun, en önemli */}
        <rect x="22" y="12" width="20" height="44" rx="1.5" fill="url(#bodyGrad)" filter="url(#logoGlow)" />

        {/* Merkez kule mazgalları — Daha detaylı */}
        <rect x="23" y="6" width="3" height="8" rx="1" fill="#fbbf24" />
        <rect x="27.5" y="6" width="3" height="8" rx="1" fill="#fbbf24" />
        <rect x="32" y="6" width="3" height="8" rx="1" fill="#fbbf24" />
        <rect x="36.5" y="6" width="3" height="8" rx="1" fill="#fbbf24" />

        {/* Merkez kule 1. pencere sırası */}
        <rect x="26" y="20" width="5" height="7" rx="1.5" fill="url(#windowGlow)" opacity="0.95" />
        <rect x="33" y="20" width="5" height="7" rx="1.5" fill="url(#windowGlow)" opacity="0.95" />
        {/* Pencere ışığı parıltısı */}
        <rect x="26.5" y="20.5" width="2" height="2.5" rx="0.5" fill="#fff" opacity="0.7" />
        <rect x="33.5" y="20.5" width="2" height="2.5" rx="0.5" fill="#fff" opacity="0.7" />

        {/* Merkez kule 2. pencere sırası */}
        <rect x="26" y="32" width="5" height="7" rx="1.5" fill="url(#windowGlow)" opacity="0.9" />
        <rect x="33" y="32" width="5" height="7" rx="1.5" fill="url(#windowGlow)" opacity="0.9" />
        <rect x="26.5" y="32.5" width="2" height="2.5" rx="0.5" fill="#fff" opacity="0.6" />
        <rect x="33.5" y="32.5" width="2" height="2.5" rx="0.5" fill="#fff" opacity="0.6" />

        {/* Merkez kapı girişi — Üstten yuvarlatılmış (Path ile düzeltildi) */}
        <path d="M 28.5 56 V 47.5 A 3.5 3.5 0 0 1 35.5 47.5 V 56 Z" fill="#78350f" opacity="0.9" />
        <rect x="31" y="47" width="2" height="5" rx="1" fill="#0c0a09" opacity="0.4" />

        {/* === SES DALGALARI (Kule'nin sol tarafında) === */}
        <path d="M2 28 Q1 24 2 20" stroke="#f59e0b" strokeWidth="1.5" strokeLinecap="round" fill="none" opacity="0.5" />
        <path d="M4.5 32 Q2 24 4.5 16" stroke="#f59e0b" strokeWidth="1.5" strokeLinecap="round" fill="none" opacity="0.3" />

        {/* === SES DALGALARI (Kule'nin sağ tarafında) === */}
        <path d="M62 28 Q63 24 62 20" stroke="#f59e0b" strokeWidth="1.5" strokeLinecap="round" fill="none" opacity="0.5" />
        <path d="M59.5 32 Q62 24 59.5 16" stroke="#f59e0b" strokeWidth="1.5" strokeLinecap="round" fill="none" opacity="0.3" />

        {/* === ZEMIN ŞERİDİ === */}
        <rect x="4" y="55" width="56" height="2.5" rx="1.25" fill="#92400e" opacity="0.6" />
        <rect x="8" y="57.5" width="48" height="1.5" rx="0.75" fill="#78350f" opacity="0.4" />

        {/* === SAÇAK / ÇATI DETAYI (Merkez kule üstü) === */}
        <rect x="19" y="11" width="26" height="2.5" rx="1" fill="#fcd34d" opacity="0.6" />
      </svg>

      {!iconOnly && showText && (
        <div className="flex flex-col leading-none">
          <span
            className={cn('font-black tracking-tight', text)}
            style={{
              fontFamily: 'Outfit, sans-serif',
              background: 'linear-gradient(135deg, #f59e0b 0%, #fbbf24 50%, #f97316 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text',
            }}
          >
            Ses Kulesi
          </span>
          <span
            className="hide-on-mobile"
            style={{
              fontFamily: 'Inter, sans-serif',
              fontSize: '10px',
              color: 'var(--text-muted)',
              letterSpacing: '0.05em',
              marginTop: '1px',
            }}
          >
            Sesin Yükseldiği Yer
          </span>
        </div>
      )}
    </div>
  );
}
