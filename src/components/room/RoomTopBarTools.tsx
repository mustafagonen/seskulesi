'use client';

import React, { useEffect, useState } from 'react';
import { Users, Link2, MessageSquare, History, Gamepad2, Dices } from 'lucide-react';
import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { doc, getDoc, getDocs, query, collection, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useVoiceGlobal } from '@/providers/VoiceProvider';
import { useRoomChat } from '@/providers/RoomChatProvider';
import { useOkeyPlusUi } from '@/providers/OkeyPlusProvider';
import Tooltip from '@/components/ui/Tooltip';
import { NowPlayingCard } from '@/components/room/NowPlayingCard';
import { RoomHistory } from '@/components/room/RoomHistory';
import { GameLookSwitch } from '@/components/room/GameLookSwitch';
import { SteamRosterDialog } from '@/components/room/SteamRosterDialog';
import { hasPermission } from '@/lib/roles';
import type { TowerRole } from '@/types';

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
  const { view: gamesView, setView: setGamesView } = useOkeyPlusUi();
  const gamesOn = gamesView !== 'closed';
  const [history, setHistory] = useState(false);
  const [steamOpen, setSteamOpen] = useState(false);
  const [canLinkSteam, setCanLinkSteam] = useState(false);
  const { data: session } = useSession();

  useEffect(() => {
    const userId = session?.user?.id || session?.user?.email || '';
    if (!db || !roomId || !userId) return;
    let cancel = false;
    (async () => {
      const rooms = await getDocs(query(collection(db, 'rooms'), where('id', '==', roomId)));
      const towerId = rooms.docs[0]?.data()?.towerId as string | undefined;
      if (!towerId || cancel) return;
      if (session?.user?.isSuper) {
        setCanLinkSteam(true);
        return;
      }
      const member = await getDoc(doc(db, 'towerMembers', `${towerId}_${userId}`));
      if (cancel || !member.exists()) return;
      const role = member.data().role as TowerRole;
      setCanLinkSteam(hasPermission(role, 'manage', session?.user?.email));
    })().catch(() => {});
    return () => { cancel = true; };
  }, [roomId, session?.user?.id, session?.user?.email, session?.user?.isSuper]);

  // Yalnızca gerçekten bağlı olduğumuz oda için canlı bilgileri göster
  const connected = activeRoomId === roomId;

  const copyRoomLink = () => {
    navigator.clipboard.writeText(`${window.location.origin}/room/${roomId}`);
    toast.success('Bağlantı kopyalandı.');
  };

  return (
    <div className="room-topbar-tools">
      {history && <RoomHistory roomId={roomId} onClose={() => setHistory(false)} />}
      {steamOpen && <SteamRosterDialog roomId={roomId} onClose={() => setSteamOpen(false)} />}
      {connected && <NowPlayingCard participants={participants} steamPresences={steamPresences} />}

      {connected && (
        <Tooltip content="Odadaki katılımcılar" position="bottom">
          <span className="room-topbar-pill">
            <Users size={13} />
            {participants.length}
          </span>
        </Tooltip>
      )}

      {canLinkSteam && (
        <Tooltip content="Odaya girenlerin Steam profili" position="bottom">
          <button
            onClick={() => setSteamOpen(true)}
            className={`room-topbar-btn ${steamOpen ? 'active' : ''}`}
            aria-label="Steam profilleri"
          >
            <Gamepad2 size={15} />
            <span className="hide-on-mobile">Steam</span>
          </button>
        </Tooltip>
      )}

      <Tooltip content="Bu odada kimler toplanmış" position="bottom">
        <button
          onClick={() => setHistory((v) => !v)}
          className={`room-topbar-btn ${history ? 'active' : ''}`}
          aria-label="Geçmiş"
          aria-pressed={history}
        >
          <History size={15} />
          <span className="hide-on-mobile">Geçmiş</span>
        </button>
      </Tooltip>

      <Tooltip content="Oda bağlantısını kopyala" position="bottom">
        <button onClick={copyRoomLink} className="room-topbar-btn" aria-label="Linki paylaş">
          <Link2 size={15} />
          <span className="hide-on-mobile">Paylaş</span>
        </button>
      </Tooltip>

      {connected && (
        <Tooltip content={gamesOn ? 'Sesli odaya dön (oyun sürer)' : 'Oyun mağazasını aç'} position="bottom">
          <button
            onClick={() => setGamesView(gamesOn ? 'closed' : 'store')}
            className={`room-topbar-btn games ${gamesOn ? 'active' : ''}`}
            aria-label={gamesOn ? 'Odaya dön' : 'Oyunlar'}
            aria-pressed={gamesOn}
          >
            <Dices size={15} />
            <span className="hide-on-mobile">{gamesOn ? 'Odaya dön' : 'Oyunlar'}</span>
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

      <GameLookSwitch />
    </div>
  );
}
