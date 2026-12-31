'use client';

import React, { useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Gamepad2 } from 'lucide-react';
import type { Participant } from 'livekit-client';
import type { SteamGamePresence } from '@/types';
import { UserAvatar } from '@/components/ui/UserAvatar';

interface NowPlayingCardProps {
  participants: Participant[];
  steamPresences: Record<string, SteamGamePresence>;
}

interface GameGroup {
  key: string;
  name: string;
  headerUrl?: string;
  logoUrl?: string;
  players: { identity: string; name: string }[];
}

/**
 * Odadaki katılımcılardan en az birinin oyun bilgisi çekilebiliyorsa,
 * o oyunun Steam kapak görselini "şu an oynanıyor" kartı olarak gösterir.
 * Birden fazla oyun varsa en çok oynananı öne çıkarır.
 */
export function NowPlayingCard({ participants, steamPresences }: NowPlayingCardProps) {
  const game = useMemo<GameGroup | null>(() => {
    const groups = new Map<string, GameGroup>();
    for (const p of participants) {
      const sp = steamPresences[p.identity];
      // Gerçek bir oyun bilgisi yoksa ("Oyunda" fallback'i, id yok) kartı gösterme
      if (!sp?.isPlaying || !sp.gameName || (sp.gameName === 'Oyunda' && !sp.gameId)) continue;
      const key = sp.gameId || sp.gameName;
      const g = groups.get(key) || {
        key,
        name: sp.gameName,
        headerUrl: sp.gameHeaderUrl || (sp.gameId ? `https://cdn.akamai.steamstatic.com/steam/apps/${sp.gameId}/header.jpg` : undefined),
        logoUrl: sp.gameLogoUrl,
        players: [],
      };
      g.players.push({ identity: p.identity, name: p.name || sp.personaName || 'Oyuncu' });
      groups.set(key, g);
    }
    let best: GameGroup | null = null;
    for (const g of groups.values()) {
      if (!best || g.players.length > best.players.length) best = g;
    }
    return best;
  }, [participants, steamPresences]);

  return (
    <AnimatePresence mode="wait">
      {game && (
        <motion.div
          key={game.key}
          className="now-playing"
          initial={{ opacity: 0, x: 12, scale: 0.96 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{ opacity: 0, x: 12, scale: 0.96 }}
          transition={{ duration: 0.22, ease: [0.4, 0, 0.2, 1] }}
          title={`${game.name} — ${game.players.map(p => p.name).join(', ')}`}
        >
          {game.headerUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              className="now-playing-bg"
              src={game.headerUrl}
              alt=""
              loading="lazy"
              onError={(e) => { e.currentTarget.style.display = 'none'; }}
            />
          )}
          <span className="now-playing-shade" />

          <span className="now-playing-body">
            <span className="now-playing-label">
              <Gamepad2 size={11} />
              Oynanıyor
            </span>
            <span className="now-playing-name">{game.name}</span>
          </span>

          <span className="now-playing-players" aria-label={`${game.players.length} oyuncu`}>
            {game.players.slice(0, 3).map(p => (
              <span key={p.identity} className="now-playing-player" title={p.name}>
                <UserAvatar seed={p.identity || p.name} name={p.name} />
              </span>
            ))}
            {game.players.length > 3 && (
              <span className="now-playing-player more">+{game.players.length - 3}</span>
            )}
          </span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
