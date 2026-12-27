'use client';

import { useEffect, useRef } from 'react';
import { applyPackets, gameCall, serverClock, type LiveReply } from '@/lib/games/live-client';
import type { LiveGame, LivePacket } from '@/lib/games/live-types';

/** Zamanı gelince sunucuda ilerletilecek masa. */
export interface DrivenTable {
  game: LiveGame;
  id: string;
  rev: number;
  /** Sıradaki adımın sunucu saatine göre anı (bot hamlesi, süre dolumu, boş masanın kalkması). */
  due: number;
  seated: string[];
}

/** Sıradaki kişinin adımı atması için öncekine tanınan süre. */
const BACKUP_GAP_MS = 1_800;
const SETTLE_MS = 120;
/** Sırası geldiği halde adım atmayan kişi bu süre sıranın sonuna alınır. */
const ASLEEP_MS = 60_000;
const MAX_WAIT_MS = 30_000;

/**
 * Botları ve süre dolumlarını ilerleten tek yer. Eskiden odadaki HER istemci her
 * adımda sunucuyu dürtüyor, aynı iş kişi sayısı kadar Firestore okuması yapıyordu.
 * Şimdi yalnızca sıradaki ilk kişi dürter; o susarsa sonraki devreye girer.
 * Sıra: masada oturup odada olanlar, sonra odadaki diğerleri.
 */
export function useTableDriver(roomId: string, userId: string, tables: DrivenTable[], present: string[]) {
  const input = useRef({ tables, present });
  const kick = useRef<() => void>(() => {});

  useEffect(() => {
    if (!roomId || !userId) return;
    let stopped = false;
    let timer = 0;
    const keyOf = (t: { game: LiveGame; id: string }) => `${t.game}/${t.id}`;
    const busy = new Set<string>();
    const tries = new Map<string, { rev: number; count: number; at: number }>();
    const asleep = new Map<string, number>();

    const orderFor = (t: DrivenTable) => {
      const now = Date.now();
      const here = new Set(input.current.present);
      const awake = (id: string) => id === userId || (asleep.get(id) ?? 0) < now;
      const seated = t.seated.filter((id) => (here.has(id) || id === userId) && awake(id));
      const rest = [...here].filter((id) => !t.seated.includes(id) && awake(id)).sort();
      return [...seated, ...rest];
    };
    const rankOf = (order: string[]) => {
      const i = order.indexOf(userId);
      return i < 0 ? order.length : i;
    };
    const fireAt = (t: DrivenTable) => {
      const base = t.due + SETTLE_MS + rankOf(orderFor(t)) * BACKUP_GAP_MS;
      const last = tries.get(keyOf(t));
      return last && last.rev === t.rev ? Math.max(base, last.at + Math.min(900 * 2 ** (last.count - 1), MAX_WAIT_MS)) : base;
    };

    const run = async () => {
      const now = serverClock();
      const ready = input.current.tables.filter((t) => !busy.has(keyOf(t)) && fireAt(t) <= now + 40);
      if (!ready.length) { schedule(); return; }
      const orders = new Map(ready.map((t) => [keyOf(t), orderFor(t)]));
      ready.forEach((t) => busy.add(keyOf(t)));
      let packets: LivePacket[] = [];
      try {
        const out = await gameCall<LiveReply & { packets?: LivePacket[] }>('/api/games/live', {
          roomId, op: 'sweep', tables: ready.map((t) => ({ game: t.game, tableId: t.id })),
        });
        packets = out.packets ?? [];
      } catch { /* aşağıdaki bekleme süresi uzayarak yeniden denenir */ }
      const at = serverClock();
      for (const t of ready) {
        const key = keyOf(t);
        busy.delete(key);
        const moved = packets.some((p) => p.game === t.game && p.tableId === t.id && (!p.doc || p.rev > t.rev));
        if (moved) {
          tries.delete(key);
          // Benden öncekiler adımı atmadı (başka sayfada, bağlantısı kopuk…): bir süre beni bekletmesinler.
          const order = orders.get(key) ?? [];
          order.slice(0, rankOf(order)).forEach((id) => asleep.set(id, Date.now() + ASLEEP_MS));
        } else {
          const last = tries.get(key);
          tries.set(key, { rev: t.rev, count: last?.rev === t.rev ? last.count + 1 : 1, at });
        }
      }
      if (stopped) return;
      applyPackets(roomId, packets);
      schedule();
    };

    const schedule = () => {
      window.clearTimeout(timer);
      if (stopped) return;
      let next = Infinity;
      for (const t of input.current.tables) if (!busy.has(keyOf(t))) next = Math.min(next, fireAt(t));
      if (!Number.isFinite(next)) return;
      // Tarayıcı zamanlayıcısı ~24 günden uzun beklemeyi taşırır; bir saatte bir yeniden bakmak yeter.
      timer = window.setTimeout(() => void run(), Math.min(Math.max(0, next - serverClock()), 3_600_000));
    };

    kick.current = schedule;
    // Arka planda yavaşlayan zamanlayıcı, sekmeye dönünce hemen yetişsin.
    const wake = () => { if (!document.hidden) schedule(); };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    schedule();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
    };
  }, [roomId, userId]);

  useEffect(() => {
    input.current = { tables, present };
    kick.current();
  });
}
