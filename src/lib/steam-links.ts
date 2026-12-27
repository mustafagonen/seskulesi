import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export interface SteamLink {
  userId: string;
  name: string;
  steamId: string;
  personaName?: string;
  profileUrl?: string;
  linkedBy: string;
  linkedByName: string;
  updatedAt: number;
}

export async function readSteamLink(userId: string): Promise<SteamLink | null> {
  if (!db) throw new Error('Firestore is not configured.');
  const snap = await getDoc(doc(db, 'steamLinks', userId));
  if (!snap.exists()) return null;
  return snap.data() as SteamLink;
}

const LINK_CACHE_MS = 10 * 60_000;
const linkCache = new Map<string, { at: number; link: Promise<SteamLink | null> }>();

/** Bağlantılar nadiren değişir; kişi başına 10 dakikada en çok bir okuma. */
export function cachedSteamLink(userId: string): Promise<SteamLink | null> {
  const hit = linkCache.get(userId);
  if (hit && Date.now() - hit.at < LINK_CACHE_MS) return hit.link;
  const link = readSteamLink(userId);
  linkCache.set(userId, { at: Date.now(), link });
  link.catch(() => linkCache.delete(userId));
  return link;
}

export async function saveSteamLink(link: SteamLink) {
  if (!db) throw new Error('Firestore is not configured.');
  await setDoc(doc(db, 'steamLinks', link.userId), link, { merge: true });
  linkCache.set(link.userId, { at: Date.now(), link: Promise.resolve(link) });
}
