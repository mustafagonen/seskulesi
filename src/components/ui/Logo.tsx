import { cn } from '@/lib/utils';

interface LogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showText?: boolean;
  className?: string;
}

const sizes = {
  sm: { icon: 28, text: 'text-base', gap: 'gap-2' },
  md: { icon: 36, text: 'text-xl',  gap: 'gap-2.5' },
  lg: { icon: 48, text: 'text-2xl', gap: 'gap-3' },
  xl: { icon: 64, text: 'text-4xl', gap: 'gap-4' },
};

export function Logo({ size = 'md', showText = true, className }: LogoProps) {
  const { icon, text, gap } = sizes[size];

  return (
    <div className={cn('flex items-center', gap, className)}>
      {/* Kule SVG Logosu */}
      <svg
        width={icon}
        height={icon}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="Ses Kulesi Logo"
      >
        {/* Amber glow filter */}
        <defs>
          <filter id="amberGlow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="2" result="blur" />
            <feFlood floodColor="#f59e0b" floodOpacity="0.5" result="color" />
            <feComposite in="color" in2="blur" operator="in" result="glow" />
            <feMerge>
              <feMergeNode in="glow" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Kule gövdesi */}
        <rect x="18" y="8" width="12" height="32" rx="1" fill="#f59e0b" opacity="0.9" filter="url(#amberGlow)" />

        {/* Sol kule */}
        <rect x="10" y="16" width="8" height="24" rx="1" fill="#d97706" opacity="0.8" />

        {/* Sağ kule */}
        <rect x="30" y="16" width="8" height="24" rx="1" fill="#d97706" opacity="0.8" />

        {/* Merkez kule üst mazgal */}
        <rect x="19" y="4" width="3" height="6" rx="1" fill="#fbbf24" />
        <rect x="23" y="4" width="3" height="6" rx="1" fill="#fbbf24" />
        <rect x="27" y="4" width="3" height="6" rx="1" fill="#fbbf24" />

        {/* Sol kule üst mazgal */}
        <rect x="11" y="12" width="2" height="5" rx="1" fill="#fbbf24" opacity="0.8" />
        <rect x="14" y="12" width="2" height="5" rx="1" fill="#fbbf24" opacity="0.8" />

        {/* Sağ kule üst mazgal */}
        <rect x="31" y="12" width="2" height="5" rx="1" fill="#fbbf24" opacity="0.8" />
        <rect x="34" y="12" width="2" height="5" rx="1" fill="#fbbf24" opacity="0.8" />

        {/* Ses dalgaları */}
        <path d="M5 26 Q4 24 5 22" stroke="#f59e0b" strokeWidth="1.5" strokeLinecap="round" fill="none" opacity="0.6" />
        <path d="M3 29 Q1 24 3 19" stroke="#f59e0b" strokeWidth="1.5" strokeLinecap="round" fill="none" opacity="0.4" />

        <path d="M43 26 Q44 24 43 22" stroke="#f59e0b" strokeWidth="1.5" strokeLinecap="round" fill="none" opacity="0.6" />
        <path d="M45 29 Q47 24 45 19" stroke="#f59e0b" strokeWidth="1.5" strokeLinecap="round" fill="none" opacity="0.4" />

        {/* Zemin şeridi */}
        <rect x="8" y="40" width="32" height="2" rx="1" fill="#b45309" opacity="0.6" />

        {/* Pencere glow efektleri */}
        <rect x="22" y="18" width="4" height="4" rx="1" fill="#fef3c7" opacity="0.9" />
        <rect x="22" y="26" width="4" height="4" rx="1" fill="#fef3c7" opacity="0.9" />
      </svg>

      {showText && (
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
