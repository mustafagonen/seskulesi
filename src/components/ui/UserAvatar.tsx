'use client';

import React from 'react';
import { useRank } from '@/hooks/useRanks';
import { RankAvatar } from '@/components/ui/RankBadge';

/**
 * Kullanıcı avatarı: rastgele yüz yok, herkes rütbesinin sabit avatarını taşır.
 * Aynı seviyedeki herkes aynı avatarı görür; Başkomutan'ınki tektir.
 *
 * `seed` kullanıcının kimliğidir (oturumdaki id ya da e-posta). Biliniyorsa
 * `email` de verilmeli: Başkomutan veriler gelmeden de tanınır.
 */
export function UserAvatar({ seed, email, title }: { seed: string; email?: string | null; size?: number | string; title?: string }) {
  const mail = email ?? (seed.includes('@') ? seed : null);
  const rank = useRank(seed, mail);
  const known = rank.commander || rank.hours != null;
  return <RankAvatar rank={known ? rank : null} title={title} className="user-avatar" />;
}
