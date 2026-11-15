'use client';

import React from 'react';

/** Kimlikten kararlı bir sayı. Aynı kişi hep aynı portreyi alır. */
export function avatarSeed(id: string): number {
  let h = 2166136261;
  const s = id || 'ses';
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export const AVATARS = [
  { id: 'bald', name: 'Kel dövüşçü', src: '/avatars/bald.jpg' },
  { id: 'longhair', name: 'Uzun saç', src: '/avatars/longhair.jpg' },
  { id: 'tattoo', name: 'Dövmeli', src: '/avatars/tattoo.jpg' },
  { id: 'pirate', name: 'Korsan', src: '/avatars/pirate.jpg' },
  { id: 'fighter', name: 'Dövüşçü', src: '/avatars/fighter.jpg' },
  { id: 'giant', name: 'Dev', src: '/avatars/giant.jpg' },
  { id: 'dwarf', name: 'Cüce', src: '/avatars/dwarf.jpg' },
  { id: 'mohawk', name: 'Mohawk', src: '/avatars/mohawk.jpg' },
  { id: 'braids', name: 'Örgülü', src: '/avatars/braids.jpg' },
  { id: 'eyepatch', name: 'Tek göz', src: '/avatars/eyepatch.jpg' },
  { id: 'crop', name: 'Kısa saç', src: '/avatars/crop.jpg' },
  { id: 'hood', name: 'Kapüşonlu', src: '/avatars/hood.jpg' },
  { id: 'football', name: 'Futbolcu', src: '/avatars/football.jpg' },
  { id: 'basketball', name: 'Basketbolcu', src: '/avatars/basketball.jpg' },
  { id: 'coder', name: 'Yazılımcı', src: '/avatars/coder.jpg' },
  { id: 'doctor', name: 'Doktor', src: '/avatars/doctor.jpg' },
  { id: 'engineer', name: 'Mühendis', src: '/avatars/engineer.jpg' },
  { id: 'pilot', name: 'Pilot', src: '/avatars/pilot.jpg' },
  { id: 'chef', name: 'Aşçı', src: '/avatars/chef.jpg' },
  { id: 'musician', name: 'Müzisyen', src: '/avatars/musician.jpg' },
  { id: 'scientist', name: 'Bilim insanı', src: '/avatars/scientist.jpg' },
  { id: 'mechanic', name: 'Tamirci', src: '/avatars/mechanic.jpg' },
] as const;

export type AvatarPortrait = (typeof AVATARS)[number];

export function avatarFor(seed: string): AvatarPortrait {
  return AVATARS[avatarSeed(seed) % AVATARS.length];
}

export function avatarById(id?: string | null): AvatarPortrait {
  return AVATARS.find((avatar) => avatar.id === id) ?? avatarFor(id || 'ses');
}

export function pickFreshAvatar(used: string[] = []): string {
  const free = AVATARS.filter((avatar) => !used.includes(avatar.id));
  const pool = free.length > 0 ? free : AVATARS;
  return pool[Math.floor(Math.random() * pool.length)].id;
}

function visitKey(roomId: string, userId: string) {
  return `sk-avatar:${roomId}:${userId}`;
}

/** Bu oda ziyareti için bir kez seçilir. Çıkıp girince yenilenir, içeride değişmez. */
export function ensureVisitAvatar(roomId: string, userId: string, used: string[] = []): string {
  if (!roomId || !userId || typeof sessionStorage === 'undefined') return pickFreshAvatar(used);
  const key = visitKey(roomId, userId);
  const existing = sessionStorage.getItem(key);
  if (existing && AVATARS.some((avatar) => avatar.id === existing)) return existing;
  const id = pickFreshAvatar(used);
  sessionStorage.setItem(key, id);
  return id;
}

export function clearVisitAvatar(roomId: string, userId: string) {
  if (typeof sessionStorage === 'undefined' || !roomId || !userId) return;
  sessionStorage.removeItem(visitKey(roomId, userId));
}

/** Odadaki kimliklere portre dağıtır. Tercih edilen yüz doluysa sıradaki boş yüz verilir. */
export function assignRoomAvatars(ids: string[]): Record<string, AvatarPortrait> {
  const unique = [...new Set(ids.filter(Boolean))].sort();
  const used = new Set<number>();
  const out: Record<string, AvatarPortrait> = {};
  for (const id of unique) {
    let idx = avatarSeed(id) % AVATARS.length;
    if (used.has(idx)) {
      for (let step = 1; step < AVATARS.length; step++) {
        const next = (idx + step) % AVATARS.length;
        if (!used.has(next)) {
          idx = next;
          break;
        }
      }
    }
    used.add(idx);
    out[id] = AVATARS[idx];
  }
  return out;
}

export function UserAvatar({ seed, portrait, size, title }: { seed: string; portrait?: AvatarPortrait; size?: number | string; title?: string }) {
  const avatar = portrait ?? avatarFor(seed);
  const px = typeof size === 'number' ? size : undefined;
  return (
    <img
      className="user-avatar"
      src={avatar.src}
      alt={title || avatar.name}
      width={px}
      height={px}
      draggable={false}
    />
  );
}
