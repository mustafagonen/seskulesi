'use client';

import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { ArrowRight, Castle, UserCheck } from 'lucide-react';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';

/**
 * Client component for hero section buttons based on session state.
 */
export function HeroSessionActions() {
  const { data: session, status } = useSession();

  if (status === 'loading') {
    return <div className="h-12 w-48 animate-pulse bg-surface rounded-lg mx-auto" />;
  }

  if (session) {
    return (
      <Link href="/lobby" className="btn btn-primary btn-lg amber-glow" id="hero-lobby-btn" style={{ minWidth: 220 }}>
        Lobiye Git <ArrowRight size={18} />
      </Link>
    );
  }

  return (
    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
      <GoogleSignInButton size="lg" label="Google ile Giriş Yap" />
      <Link href="/login" className="btn btn-ghost btn-lg" id="hero-guest-btn" style={{ minWidth: 200 }}>
        <UserCheck size={18} />
        Misafir Olarak Katıl
      </Link>
    </div>
  );
}

/**
 * Client component for navbar actions based on session state.
 */
export function NavSessionActions() {
  const { data: session, status } = useSession();

  if (status === 'loading') {
    return <div className="h-8 w-24 animate-pulse bg-surface rounded-md" />;
  }

  if (session) {
    return (
      <Link href="/lobby" className="btn btn-primary btn-sm">
        Lobiye Git
        <ArrowRight size={14} />
      </Link>
    );
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <Link href="/login" className="btn btn-primary btn-sm" id="nav-login-btn">
        Giriş Yap
      </Link>
    </div>
  );
}

/**
 * Client component for bottom CTA based on session state.
 */
export function BottomSessionActions() {
  const { data: session, status } = useSession();

  if (status === 'loading') {
    return <div className="h-12 w-48 animate-pulse bg-surface rounded-lg mx-auto" />;
  }

  return (
    <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
      {session ? (
        <Link href="/lobby" className="btn btn-primary btn-lg amber-glow">
          <Castle size={18} />
          Lobiye Git <ArrowRight size={18} />
        </Link>
      ) : (
        <>
          <GoogleSignInButton size="lg" label="Google ile Başla" />
          <Link href="/login" className="btn btn-ghost btn-lg">
            Misafir Olarak Katıl <ArrowRight size={18} />
          </Link>
        </>
      )}
    </div>
  );
}
