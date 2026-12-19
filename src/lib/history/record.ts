import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { RoomPlay } from './types';

export async function openVisit(input: {
  roomId: string;
  towerId: string;
  userId: string;
  name: string;
  photoURL: string;
}) {
  if (!db) throw new Error('Firestore is not configured.');
  const now = Date.now();
  const id = `${input.roomId}_${input.userId}_${now}`;
  await setDoc(doc(db, 'roomVisits', id), {
    id,
    roomId: input.roomId,
    towerId: input.towerId,
    userId: input.userId,
    name: input.name,
    photoURL: input.photoURL,
    joinedAt: now,
    lastSeenAt: now,
    leftAt: null,
  });
  return id;
}

export async function touchVisit(id: string) {
  if (!db) throw new Error('Firestore is not configured.');
  await updateDoc(doc(db, 'roomVisits', id), { lastSeenAt: Date.now() });
}

export async function closeVisit(id: string) {
  if (!db) throw new Error('Firestore is not configured.');
  const now = Date.now();
  await updateDoc(doc(db, 'roomVisits', id), { lastSeenAt: now, leftAt: now });
}

const playSeen = new Map<string, { sig: string; at: number }>();

export async function notePlay(input: {
  roomId: string;
  tableId: string;
  phase: 'playing' | 'finished';
  hostName: string;
  players: { userId: string; name: string }[];
}) {
  if (!db) throw new Error('Firestore is not configured.');
  const key = `${input.roomId}_${input.tableId}`;
  const sig = `${input.phase}|${input.players.map((p) => p.userId).sort().join(',')}`;
  const prev = playSeen.get(key);
  const now = Date.now();
  if (prev && prev.sig === sig && now - prev.at < 60_000) return;
  playSeen.set(key, { sig, at: now });

  const ref = doc(db, 'roomPlays', key);
  const snap = await getDoc(ref);
  const existing = snap.exists() ? (snap.data() as Partial<RoomPlay>) : null;
  await setDoc(ref, {
    id: key,
    roomId: input.roomId,
    tableId: input.tableId,
    game: '101Kule',
    phase: input.phase,
    hostName: input.hostName,
    players: input.players,
    startedAt: existing?.startedAt || now,
    updatedAt: now,
    endedAt: input.phase === 'playing' ? null : (existing?.endedAt || now),
  }, { merge: true });
}
