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

export async function saveSteamLink(link: SteamLink) {
  if (!db) throw new Error('Firestore is not configured.');
  await setDoc(doc(db, 'steamLinks', link.userId), link, { merge: true });
}
