'use client';

import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { TowerMember } from '@/types';

/**
 * Tek bir üyenin kaydı (sağ tık menüsü için). Bütün üye listesini dinlemek her sayfa
 * açılışında üye sayısı kadar okuma harcıyordu; yalnızca menü açılınca 1 belge okunur.
 */
export function useTowerMember(towerId: string | null | undefined, userId: string | null | undefined): TowerMember | null {
  const key = towerId && userId ? `${towerId}_${userId}` : null;
  const [row, setRow] = useState<{ key: string; member: TowerMember | null } | null>(null);

  useEffect(() => {
    if (!db || !key) return;
    return onSnapshot(
      doc(db, 'towerMembers', key),
      (snap) => setRow({ key, member: snap.exists() ? ({ id: snap.id, ...snap.data() } as TowerMember) : null }),
      (err) => console.warn('Üye kaydı okunamadı:', err),
    );
  }, [key]);

  return row && row.key === key ? row.member : null;
}
