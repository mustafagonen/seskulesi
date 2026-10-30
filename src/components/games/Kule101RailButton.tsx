'use client';

import { useRoomGameUi } from '@/providers/RoomGameProvider';
import { Kule101Mark } from './Kule101Mark';

export function Kule101RailButton({
  variant = 'rail',
  onNavigate,
}: {
  variant?: 'rail' | 'drawer';
  onNavigate?: () => void;
}) {
  const { showGame, toggleGame } = useRoomGameUi();

  return (
    <button
      type="button"
      className={`rail-k101 ${variant} ${showGame ? 'on' : ''} ready`}
      onClick={() => {
        toggleGame();
        onNavigate?.();
      }}
      aria-label="Kule101 oyna"
      aria-pressed={showGame}
    >
      <span className="rail-k101-mark" aria-hidden>
        <Kule101Mark />
      </span>
      <span className="rail-k101-label">Kule101</span>
    </button>
  );
}
