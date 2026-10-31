'use client';

import { useOkeyPlusUi } from '@/providers/OkeyPlusProvider';
import { OkeyPlusMark } from './OkeyPlusMark';

export function OkeyPlusRailButton({
  variant = 'rail',
  onNavigate,
}: {
  variant?: 'rail' | 'drawer';
  onNavigate?: () => void;
}) {
  const { showGame, toggleGame } = useOkeyPlusUi();

  return (
    <button
      type="button"
      className={`rail-k101 ${variant} ${showGame ? 'on' : ''} ready okeyplus`}
      onClick={() => {
        toggleGame();
        onNavigate?.();
      }}
      aria-label="101Kule oyna"
      aria-pressed={showGame}
    >
      <span className="rail-k101-mark" aria-hidden>
        <OkeyPlusMark />
      </span>
      <span className="rail-k101-label">101Kule</span>
    </button>
  );
}
