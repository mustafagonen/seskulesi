import { Logo } from '@/components/ui/Logo';
import { LoginView } from '@/components/auth/LoginView';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { Shield, Zap, Mic } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import type { Metadata } from 'next';
import { Suspense } from 'react';

export const metadata: Metadata = {
  title: 'Giriş Yap — Ses Kulesi',
  description: 'Google veya E-posta ile Ses Kulesi\'ne giriş yap.',
};

export default async function LoginPage({ searchParams }: { searchParams: { callbackUrl?: string } }) {
  const session = await getServerSession(authOptions);
  
  if (session) {
    redirect(searchParams.callbackUrl || '/lobby');
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        position: 'relative',
        background: 'var(--bg-primary)',
      }}
    >
      {/* Arkaplan glow */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          inset: 0,
          background: 'radial-gradient(ellipse 80% 60% at 50% 50%, rgba(245,158,11,0.07) 0%, transparent 70%)',
          pointerEvents: 'none',
        }}
      />

      {/* Tema toggle sağ üst */}
      <div style={{ position: 'fixed', top: 20, right: 20 }}>
        <ThemeToggle />
      </div>

      {/* Geri dön */}
      <div style={{ position: 'fixed', top: 20, left: 20 }}>
        <Link href="/" className="btn btn-ghost btn-sm">
          ← Ana Sayfa
        </Link>
      </div>

      {/* Login card */}
      <div
        className="glass animate-fade-in-up"
        style={{
          width: '100%',
          maxWidth: 420,
          borderRadius: 20,
          padding: '40px 36px',
          border: '1px solid var(--border-default)',
          boxShadow: '0 20px 60px rgba(0,0,0,0.4)',
          textAlign: 'center',
          position: 'relative',
          zIndex: 1,
        }}
      >
        {/* Logo */}
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 28 }}>
          <Logo size="lg" />
        </div>

        <h1
          style={{
            fontFamily: 'Outfit, sans-serif',
            fontSize: '1.5rem',
            fontWeight: 800,
            marginBottom: 8,
          }}
        >
          Hoş Geldin
        </h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: 13, marginBottom: 32, lineHeight: 1.6 }}>
          Güvenli ve hızlı bir deneyim için Google hesabınla giriş yap.
        </p>

        {/* Login Form (Client View) */}
        <Suspense fallback={<div className="h-40 w-full animate-pulse bg-surface rounded-xl border border-subtle" />}>
          <LoginView />
        </Suspense>

        <div style={{ margin: '32px 0 24px', display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ flex: 1, height: 1, background: 'var(--border-subtle)' }} />
          <span style={{ color: 'var(--text-muted)', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1 }}>Bonuslar</span>
          <div style={{ flex: 1, height: 1, background: 'var(--border-subtle)' }} />
        </div>

        {/* Quick room loginsiz */}
        <Link
          href="/quick"
          className="btn btn-ghost btn-sm"
          style={{ width: '100%', gap: 8, height: 40, borderRadius: 12 }}
          id="login-quick-room-btn"
        >
          <Zap size={14} color="var(--accent-primary)" />
          Hızlı Oda Oluştur (Kaydolmadan)
        </Link>

        {/* Avantajlar */}
        <div
          style={{
            marginTop: 24,
            padding: 16,
            background: 'var(--bg-elevated)',
            borderRadius: 14,
            border: '1px solid var(--border-subtle)',
            textAlign: 'left',
          }}
        >
          <p style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent-primary)', marginBottom: 12, textTransform: 'uppercase', letterSpacing: 0.5 }}>
            Giriş yapmanın avantajları
          </p>
          {loginBenefits.map((b) => (
            <div key={b.text} style={{ display: 'flex', gap: 8, marginBottom: 10, alignItems: 'flex-start' }}>
              <b.icon size={13} color="var(--accent-primary)" style={{ marginTop: 2, flexShrink: 0 }} />
              <span style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.4, fontWeight: 500 }}>{b.text}</span>
            </div>
          ))}
        </div>

        <p style={{ marginTop: 20, fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.6 }}>
          Devam ederek{' '}
          <Link href="/privacy" style={{ color: 'var(--accent-primary)', fontWeight: 600 }}>Gizlilik Politikamızı</Link>
          {' '}ve{' '}
          <Link href="/terms" style={{ color: 'var(--accent-primary)', fontWeight: 600 }}>Kullanım Şartlarını</Link>
          {' '}onaylamış olursun.
        </p>
      </div>
    </div>
  );
}

const loginBenefits = [
  { icon: Shield, text: 'Kalıcı profil ve takma ad' },
  { icon: Mic, text: 'Kişisel ses ve profil ayarları' },
  { icon: Zap, text: 'Özel odalar ve kulere katılım' },
];
