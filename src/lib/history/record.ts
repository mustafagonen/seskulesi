import { doc, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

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
