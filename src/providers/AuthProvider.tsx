'use client';

import { SessionProvider, useSession } from 'next-auth/react';
import type { Session } from 'next-auth';
import type { ReactNode } from 'react';
import { registerSuperCommanders } from '@/lib/roles';

/**
 * Oturumla gelen süper komutan listesini istemci tarafındaki `isSuper()`
 * kayıt defterine yazar. Render sırasında (çocuklardan önce) çalışır ki aynı
 * render turunda `isSuper()` çağıran tüm bileşenler güncel listeyi görsün.
 * `registerSuperCommanders` idempotenttir; aynı liste için hiçbir şey yapmaz.
 */
function SuperCommanderSync({ children }: { children: ReactNode }) {
  const { data: session } = useSession();
  registerSuperCommanders(session?.superCommanders);
  return <>{children}</>;
}

export function AuthProvider({
  children,
  session,
}: {
  children: ReactNode;
  session?: Session | null;
}) {
  return (
    <SessionProvider session={session}>
      <SuperCommanderSync>{children}</SuperCommanderSync>
    </SessionProvider>
  );
}
