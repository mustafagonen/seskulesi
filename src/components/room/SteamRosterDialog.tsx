'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { motion } from 'framer-motion';
import { useSession } from 'next-auth/react';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import { db } from '@/lib/firebase';
import { getSteamPresence } from '@/lib/steam';
import { cachedSteamLink, saveSteamLink, type SteamLink } from '@/lib/steam-links';
import { historyEdge, loadHistory } from '@/lib/history/load';
import { useTower } from '@/providers/TowerProvider';
import type { SteamGamePresence } from '@/types';

interface Person {
  userId: string;
  name: string;
}

export function SteamRosterDialog({ roomId, onClose }: { roomId: string; onClose: () => void }) {
  const { data: session } = useSession();
  const { activeTowerId } = useTower();
  const [people, setPeople] = useState<Person[]>([]);
  const [links, setLinks] = useState<Record<string, SteamLink>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [live, setLive] = useState<Record<string, SteamGamePresence | null>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [queryText, setQueryText] = useState('');

  useEffect(() => {
    if (!db) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Kule üyeleri ve son günlerde odaya uğrayanlar; açılışta bir kez okunur.
  useEffect(() => {
    if (!db) return;
    const firestore = db;
    let stop = false;
    (async () => {
      const [members, history] = await Promise.all([
        activeTowerId
          ? getDocs(query(collection(firestore, 'towerMembers'), where('towerId', '==', activeTowerId))).then((s) => s.docs.map((d) => d.data()))
          : [],
        loadHistory(roomId, historyEdge(1), historyEdge(0)),
      ]);
      const byId = new Map<string, Person>();
      const add = (userId: unknown, name: unknown) => {
        if (typeof userId !== 'string' || !userId || userId.startsWith('guest_')) return;
        byId.set(userId, { userId, name: (typeof name === 'string' && name) || byId.get(userId)?.name || 'Oyuncu' });
      };
      members.forEach((m) => add(m.userId, m.nickname || m.displayName));
      [...history.visits].sort((a, b) => a.joinedAt - b.joinedAt).forEach((v) => add(v.userId, v.name));
      const list = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'tr'));
      if (stop) return;
      setPeople(list);
      const found = await Promise.all(list.map(async (person) => [person.userId, await cachedSteamLink(person.userId)] as const));
      if (stop) return;
      const next: Record<string, SteamLink> = {};
      const seeds: Record<string, string> = {};
      for (const [id, link] of found) {
        if (!link) continue;
        next[id] = link;
        seeds[id] = link.steamId;
      }
      setLinks(next);
      setDrafts((prev) => ({ ...seeds, ...prev }));
    })().catch((err) => console.warn('Steam listesi okunamadı:', err));
    return () => { stop = true; };
  }, [roomId, activeTowerId]);

  const shown = useMemo(() => {
    const q = queryText.trim().toLocaleLowerCase('tr');
    if (!q) return people;
    return people.filter((person) => person.name.toLocaleLowerCase('tr').includes(q) || (links[person.userId]?.personaName || '').toLocaleLowerCase('tr').includes(q));
  }, [people, queryText, links]);

  const save = async (person: Person) => {
    const steamId = (drafts[person.userId] || '').trim();
    if (!steamId) {
      toast.error('Steam adresi ya da ID yaz.');
      return;
    }
    setSaving(person.userId);
    try {
      const presence = await getSteamPresence(steamId, true);
      if (!presence?.personaName && !presence?.profileUrl) {
        toast.error('Bu Steam profili bulunamadı. Profil herkese açık olmalı.');
        return;
      }
      const link: SteamLink = {
        userId: person.userId,
        name: person.name,
        steamId,
        personaName: presence.personaName,
        profileUrl: presence.profileUrl,
        linkedBy: session?.user?.id || session?.user?.email || '',
        linkedByName: session?.user?.nickname || session?.user?.name || 'Yönetici',
        updatedAt: Date.now(),
      };
      await saveSteamLink(link);
      setLinks((prev) => ({ ...prev, [person.userId]: link }));
      setLive((prev) => ({ ...prev, [person.userId]: presence }));
      toast.success(`${presence.personaName || person.name} bağlandı.`);
    } finally {
      setSaving(null);
    }
  };

  const dialog = (
    <motion.div
      className="steam-dialog"
      role="dialog"
      aria-modal="true"
      aria-label="Steam profilleri"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      onClick={onClose}
    >
      <motion.section
        className="steam-sheet"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="steam-head">
          <div>
            <p>Yönetim</p>
            <h2>Steam profilleri</h2>
          </div>
          <button type="button" className="hist-x" onClick={onClose} aria-label="Kapat">
            <X size={16} />
          </button>
        </header>
        <p className="steam-lead">
          Odaya girmiş kişilerin profilini sen bağla. Canlı oyun, skor ve son iki haftanın oyunları buradan çekilir.
        </p>
        <input
          className="steam-search"
          value={queryText}
          onChange={(e) => setQueryText(e.target.value)}
          placeholder="İsim ara"
        />
        <div className="steam-scroll">
          {people.length === 0 && <p className="hist-empty">Bu odaya henüz kayıtlı bir giriş yok.</p>}
          {shown.map((person) => {
            const link = links[person.userId];
            const presence = live[person.userId];
            return (
              <article key={person.userId} className="steam-row">
                <div className="steam-row-top">
                  <b>{person.name}</b>
                  {link?.personaName && <span>{link.personaName}</span>}
                </div>
                <div className="steam-bind">
                  <input
                    value={drafts[person.userId] ?? link?.steamId ?? ''}
                    onChange={(e) => setDrafts((prev) => ({ ...prev, [person.userId]: e.target.value }))}
                    placeholder="steamcommunity.com/id/… veya Steam64"
                  />
                  <button type="button" disabled={saving === person.userId} onClick={() => save(person)}>
                    {saving === person.userId ? '…' : 'Kaydet'}
                  </button>
                </div>
                {presence && <LiveBits presence={presence} />}
              </article>
            );
          })}
        </div>
      </motion.section>
    </motion.div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(dialog, document.body);
}

function LiveBits({ presence }: { presence: SteamGamePresence }) {
  return (
    <div className="steam-live">
      <p>
        {presence.isPlaying
          ? `${presence.gameName || 'Oyunda'}${presence.score ? ` · ${presence.score}` : ''}`
          : 'Şu an oyunda değil'}
      </p>
      {presence.stateMessage && !presence.score && <p>{presence.stateMessage}</p>}
      {!!presence.recentGames?.length && (
        <ul>
          {presence.recentGames.map((game) => (
            <li key={game.appId}>
              <b>{game.name}</b>
              <span>
                {game.hoursTwoWeeks ? `son 2 hafta ${game.hoursTwoWeeks} sa` : ''}
                {game.hoursTotal ? ` · toplam ${game.hoursTotal} sa` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
