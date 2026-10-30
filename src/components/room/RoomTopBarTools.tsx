'use client';

import React from 'react';
import { Users, Link2, MessageSquare, Dice5 } from 'lucide-react';
import { toast } from 'sonner';
import { useVoiceGlobal } from '@/providers/VoiceProvider';
import { useRoomChat } from '@/providers/RoomChatProvider';
import { useRoomGameUi } from '@/providers/RoomGameProvider';
import Tooltip from '@/components/ui/Tooltip';
import { NowPlayingCard } from '@/components/room/NowPlayingCard';

interface RoomTopBarToolsProps {
  roomId: string;
}

/**
 * Oda sayfasında üst şeridin sağ tarafı: oynanan oyun, katılımcı sayısı,
 * bağlantı paylaşımı ve sohbet paneli düğmesi. (Eski ikinci başlık çubuğunun yerine.)
 */
export function RoomTopBarTools({ roomId }: RoomTopBarToolsProps) {
  const { activeRoomId, participants, steamPresences } = useVoiceGlobal();
  const { showChat, toggleChat } = useRoomChat();
  const { showGame, toggleGame } = useRoomGameUi();

  // Yalnızca gerçekten bağlı olduğumuz oda için canlı bilgileri göster
  const connected = activeRoomId === roomId;

  const copyRoomLink = () => {
    navigator.clipboard.writeText(`${window.location.origin}/room/${roomId}`);
    toast.success('Bağlantı kopyalandı.');
  };

  return (
    <div className="room-topbar-tools">
      {connected && <NowPlayingCard participants={participants} steamPresences={steamPresences} />}

      {connected && (
        <Tooltip content="Odadaki katılımcılar" position="bottom">
          <span className="room-topbar-pill">
            <Users size={13} />
            {participants.length}
          </span>
        </Tooltip>
      )}

      <Tooltip content="Oda bağlantısını kopyala" position="bottom">
        <button onClick={copyRoomLink} className="room-topbar-btn" aria-label="Linki paylaş">
          <Link2 size={15} />
          <span className="hide-on-mobile">Paylaş</span>
        </button>
      </Tooltip>

      {connected && (
        <Tooltip content={showGame ? 'Kule101 masasını gizle' : 'Kule101 oyna'} position="bottom">
          <button
            onClick={toggleGame}
            className={`room-topbar-btn ${showGame ? 'active' : ''}`}
            aria-label="Kule101"
            aria-pressed={showGame}
          >
            <Dice5 size={15} />
            <span className="hide-on-mobile">Kule101</span>
          </button>
        </Tooltip>
      )}

      <Tooltip content={showChat ? 'Sohbeti gizle' : 'Sohbeti göster'} position="bottom">
        <button
          onClick={toggleChat}
          className={`room-topbar-btn icon ${showChat ? 'active' : ''}`}
          aria-label="Sohbet paneli"
          aria-pressed={showChat}
        >
          <MessageSquare size={15} />
        </button>
      </Tooltip>
    </div>
  );
}
