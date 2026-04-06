'use client';

import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { ArrowRight, Zap } from 'lucide-react';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';
import { Suspense } from 'react';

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
      <Link href="/quick" className="btn btn-primary btn-lg amber-glow" id="hero-quick-room-btn" style={{ minWidth: 220 }}>
        <Zap size={18} />
        Hızlı Oda Oluştur
        <span style={{ fontSize: 11, background: 'rgba(0,0,0,0.2)', padding: '2px 6px', borderRadius: 4, marginLeft: 2 }}>
          Loginsiz
        </span>
      </Link>
      <GoogleSignInButton size="lg" label="Google ile Giriş Yap" />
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
      <Link href="/login" className="btn btn-ghost btn-sm" id="nav-login-btn">
        Giriş Yap
      </Link>
      <Link href="/quick" className="btn btn-primary btn-sm hide-on-mobile" id="nav-quick-btn">
        Hızlı Oda Oluştur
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
      <Link
        href="/quick"
        className="btn btn-primary btn-lg amber-glow"
        id="cta-quick-room-btn"
      >
        <Zap size={18} />
        Hızlı Oda Oluştur — Ücretsiz
      </Link>
      {!session && (
        <GoogleSignInButton size="lg" label="Google ile Kayıt Ol" />
      )}
      {session && (
        <Link href="/lobby" className="btn btn-ghost btn-lg">
          Lobiye Dön <ArrowRight size={18} />
        </Link>
      )}
    </div>
  );
}
