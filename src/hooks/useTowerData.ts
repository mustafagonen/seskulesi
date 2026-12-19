'use client';

import { useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { InnerGarden, Room, RoomPresence, Tower, TowerMember } from '@/types';

/** Nabız 20 sn; 3 kaçırılmış atım + pay için pencere. */
export const PRESENCE_LIVE_WINDOW_MS = 90_000;

export function lastSeenMillis(lastSeen: unknown): number | null {
  if (lastSeen == null) return null;
  if (typeof lastSeen === 'number' && Number.isFinite(lastSeen)) return lastSeen;
  if (typeof lastSeen === 'object') {
    const rec = lastSeen as { toMillis?: () => number; seconds?: number; _seconds?: number };
    if (typeof rec.toMillis === 'function') {
      const ms = rec.toMillis();
      return Number.isFinite(ms) ? ms : null;
    }
    const seconds = rec.seconds ?? rec._seconds;
    if (typeof seconds === 'number' && Number.isFinite(seconds)) return seconds * 1000;
  }
  const n = Number(lastSeen);
  return Number.isFinite(n) ? n : null;
}

export function isPresenceLive(p: RoomPresence, now = Date.now()) {
  const ms = lastSeenMillis(p.lastSeen);
  if (ms == null) return true;
  return now - ms < PRESENCE_LIVE_WINDOW_MS;
}

function filterLive(presences: RoomPresence[]) {
  const now = Date.now();
  return presences.filter((p) => isPresenceLive(p, now));
}

interface TowerData {
  tower: Tower | null;
  rooms: Room[];
  gardens: InnerGarden[];
  /** Yalnızca canlı (son 45 sn içinde nabız atmış) presence kayıtları. */
  roomPresences: RoomPresence[];
  towerMembers: TowerMember[];
  userMember: TowerMember | null;
  loading: boolean;
}

const EMPTY: TowerData = {
  tower: null,
  rooms: [],
  gardens: [],
  roomPresences: [],
  towerMembers: [],
  userMember: null,
  loading: false,
};

/**
 * Aktif kuleye ait tüm gerçek zamanlı verileri tek yerden sağlar.
 * Eski Sidebar'ın yaptığı abonelikleri birleştirir; birden fazla bileşen
 * aynı anda kullansa da Firestore dinleyicileri SDK tarafında paylaşılır.
 */
export function useTowerData(towerId: string | null | undefined): TowerData {
  const { data: session } = useSession();
  const [tower, setTower] = useState<Tower | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [gardens, setGardens] = useState<InnerGarden[]>([]);
  const [roomPresences, setRoomPresences] = useState<RoomPresence[]>([]);
  const [towerMembers, setTowerMembers] = useState<TowerMember[]>([]);
  const [userMember, setUserMember] = useState<TowerMember | null>(null);
  const [loading, setLoading] = useState(!!towerId);
  const rawPresences = useRef<RoomPresence[]>([]);

  const userId = session?.user?.id || session?.user?.email || '';
  const memberKey = towerId && userId ? `${towerId}_${userId}` : null;

  // Kule değişince eski kulenin verisi bir an bile görünmesin:
  // render sırasında state sıfırlama (React'in "prop değişiminde state ayarla" deseni)
  const [renderedTowerId, setRenderedTowerId] = useState(towerId);
  if (renderedTowerId !== towerId) {
    setRenderedTowerId(towerId);
    setTower(null);
    setRooms([]);
    setGardens([]);
    setRoomPresences([]);
    setTowerMembers([]);
    setLoading(!!towerId);
  }

  const [renderedMemberKey, setRenderedMemberKey] = useState(memberKey);
  if (renderedMemberKey !== memberKey) {
    setRenderedMemberKey(memberKey);
    setUserMember(null);
  }

  useEffect(() => {
    if (!db || !towerId) return;

    const unsubTower = onSnapshot(
      query(collection(db, 'towers'), where('id', '==', towerId)),
      (snap) => {
        setTower(snap.empty ? null : (snap.docs[0].data() as Tower));
        setLoading(false);
      },
      () => setLoading(false)
    );

    const unsubRooms = onSnapshot(
      query(collection(db, 'rooms'), where('towerId', '==', towerId)),
      (snap) => {
        const data = snap.docs.map((d) => d.data() as Room);
        setRooms(
          data.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
        );
      }
    );

    const unsubGardens = onSnapshot(
      query(collection(db, 'innerGardens'), where('towerId', '==', towerId)),
      (snap) => {
        const data = snap.docs.map((d) => ({ id: d.id, ...d.data() } as InnerGarden));
        setGardens(
          data.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
        );
      }
    );

    // Presence: snapshot geldiğinde ve periyodik olarak (bayat kayıtların düşmesi için) canlı olanları süz
    const unsubPresences = onSnapshot(
      query(collection(db, 'roomPresences'), where('towerId', '==', towerId)),
      (snap) => {
        rawPresences.current = snap.docs.map((d) => ({ id: d.id, ...d.data() } as RoomPresence));
        setRoomPresences(filterLive(rawPresences.current));
      },
      (err) => console.warn('[presence] oda listesi dinlenemedi:', err)
    );
    const presenceTick = setInterval(() => {
      setRoomPresences(filterLive(rawPresences.current));
    }, 15_000);

    const unsubMembers = onSnapshot(
      query(collection(db, 'towerMembers'), where('towerId', '==', towerId)),
      (snap) => setTowerMembers(snap.docs.map((d) => ({ id: d.id, ...d.data() } as TowerMember)))
    );

    return () => {
      unsubTower();
      unsubRooms();
      unsubGardens();
      unsubPresences();
      unsubMembers();
      clearInterval(presenceTick);
      rawPresences.current = [];
    };
  }, [towerId]);

  useEffect(() => {
    if (!db || !memberKey) return;
    const unsub = onSnapshot(doc(db, 'towerMembers', memberKey), (snap) => {
      setUserMember(snap.exists() ? ({ id: snap.id, ...snap.data() } as TowerMember) : null);
    });
    return () => unsub();
  }, [memberKey]);

  if (!towerId) return EMPTY;

  return { tower, rooms, gardens, roomPresences, towerMembers, userMember, loading };
}
