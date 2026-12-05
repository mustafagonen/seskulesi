'use client';

import { Gamepad2 } from 'lucide-react';
import { useOkeyPlusUi } from '@/providers/OkeyPlusProvider';

/** Sol menüdeki "Oyunlar" butonu: oyun mağazasını açar. */
export function OkeyPlusRailButton({
  variant = 'rail',
  onNavigate,
}: {
  variant?: 'rail' | 'drawer';
  onNavigate?: () => void;
}) {
  const { view, toggleStore } = useOkeyPlusUi();
  const on = view !== 'closed';

  return (
    <button
      type="button"
      className={`rail-k101 ${variant} ${on ? 'on' : ''} ready okeyplus games`}
      onClick={() => {
        toggleStore();
        onNavigate?.();
      }}
      aria-label="Oyunlar"
      aria-pressed={on}
    >
      <span className="rail-k101-mark games-mark" aria-hidden>
        <Gamepad2 size={variant === 'drawer' ? 24 : 22} strokeWidth={2.2} />
      </span>
      <span className="rail-k101-label">Oyunlar</span>
    </button>
  );
}
