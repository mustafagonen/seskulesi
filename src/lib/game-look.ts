import { useSyncExternalStore } from 'react';
import { useSession } from 'next-auth/react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from './firebase';

/**
 * Evli / bekar modu: oyunlardaki kurpiyerin kadın mı erkek mi göründüğü. Kişiye özeldir, masadakileri etkilemez.
 *
 * Tarayıcıda kullanıcı başına, ayrıca hesapta (`settings.gameLook`) durur; hangisi daha yeniyse o geçerlidir.
 * Böylece Firestore kotası doluyken de çalışır, kota açılınca hesaba kendiliğinden yazılır.
 */
export interface GameLook { married: boolean; at: number }

const KEY = 'oyun-modu:';
const NONE: GameLook = { married: false, at: 0 };
const cache = new Map<string, GameLook>();
const subs = new Set<() => void>();

const isLook = (v: unknown): v is GameLook =>
  !!v && typeof v === 'object' && typeof (v as GameLook).married === 'boolean' && typeof (v as GameLook).at === 'number';

function read(uid: string): GameLook {
  let v = cache.get(uid);
  if (!v) {
    v = NONE;
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(KEY + uid) ?? 'null');
      if (isLook(saved)) v = saved;
    } catch { /* depolama kapalı ya da bozuk */ }
    cache.set(uid, v);
  }
  return v;
}

function write(uid: string, v: GameLook) {
  cache.set(uid, v);
  try { localStorage.setItem(KEY + uid, JSON.stringify(v)); } catch { /* bu oturumda geçerli kalır */ }
  subs.forEach((f) => f());
}

let saving: ReturnType<typeof setTimeout> | undefined;
/** Art arda basışlar tek yazmaya iner. */
function save(uid: string) {
  clearTimeout(saving);
  if (!db || uid.startsWith('guest_')) return;
  const ref = doc(db, 'users', uid);
  saving = setTimeout(() => {
    updateDoc(ref, { 'settings.gameLook': read(uid) }).catch((e) => console.warn('[Oyun modu] hesaba yazılamadı:', e));
  }, 800);
}

/** Hesaptan gelen değeri işler: yeniyse uygular, eskiyse bu cihazdakini hesaba yazar. */
export function syncGameLook(uid: string, remote: unknown) {
  const at = isLook(remote) ? remote.at : 0;
  const mine = read(uid).at;
  if (isLook(remote) && at > mine) write(uid, remote);
  else if (mine > at) save(uid);
}

function subscribe(f: () => void) {
  // Başka sekmede değişirse burada da değişir.
  const onStorage = (e: StorageEvent) => {
    if (e.key && !e.key.startsWith(KEY)) return;
    cache.clear();
    f();
  };
  subs.add(f);
  window.addEventListener('storage', onStorage);
  return () => { subs.delete(f); window.removeEventListener('storage', onStorage); };
}

export function useGameLook() {
  const { data: session } = useSession();
  const uid = session?.user?.id || session?.user?.email || '';
  const married = useSyncExternalStore(subscribe, () => read(uid).married, () => false);
  const setMarried = (next: boolean) => {
    if (next === married) return;
    write(uid, { married: next, at: Math.max(Date.now(), read(uid).at + 1) });
    save(uid);
  };
  return { uid, married, setMarried };
}
