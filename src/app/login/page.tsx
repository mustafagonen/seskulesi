import { Logo } from '@/components/ui/Logo';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { Shield, Zap, Mic } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Giriş Yap — Ses Kulesi',
  description: 'Google hesabınla Ses Kulesi\'ne giriş yap.',
};

export default async function LoginPage() {
  const session = await getServerSession(authOptions);
  if (session) redirect('/lobby');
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
        <p style={{ color: 'var(--text-secondary)', fontSize: 14, marginBottom: 32, lineHeight: 1.6 }}>
          Google hesabınla giriş yap ve sesli sohbetin tam deneyimini yaşa.
        </p>

        {/* Google Sign In */}
        <GoogleSignInButton size="lg" label="Google ile Devam Et" callbackUrl="/lobby" />

        <div style={{ margin: '24px 0', display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ flex: 1, height: 1, background: 'var(--border-subtle)' }} />
          <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>veya</span>
          <div style={{ flex: 1, height: 1, background: 'var(--border-subtle)' }} />
        </div>

        {/* Quick room loginsiz */}
        <Link
          href="/quick"
          className="btn btn-ghost"
          style={{ width: '100%' }}
          id="login-quick-room-btn"
        >
          <Zap size={16} color="var(--accent-primary)" />
          Loginsiz Hızlı Oda Oluştur
        </Link>

        {/* Avantajlar */}
        <div
          style={{
            marginTop: 32,
            padding: 16,
            background: 'var(--accent-primary-muted)',
            borderRadius: 12,
            border: '1px solid rgba(245,158,11,0.15)',
            textAlign: 'left',
          }}
        >
          <p style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent-primary)', marginBottom: 10 }}>
            Giriş yapmanın avantajları:
          </p>
          {loginBenefits.map((b) => (
            <div key={b.text} style={{ display: 'flex', gap: 8, marginBottom: 8, alignItems: 'flex-start' }}>
              <b.icon size={14} color="var(--accent-primary)" style={{ marginTop: 1, flexShrink: 0 }} />
              <span style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>{b.text}</span>
            </div>
          ))}
        </div>

        <p style={{ marginTop: 20, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.6 }}>
          Giriş yaparak{' '}
          <Link href="/privacy" style={{ color: 'var(--accent-primary)' }}>Gizlilik Politikamızı</Link>
          {' '}ve{' '}
          <Link href="/terms" style={{ color: 'var(--accent-primary)' }}>Kullanım Şartlarını</Link>
          {' '}kabul etmiş olursun.
        </p>
      </div>
    </div>
  );
}

const loginBenefits = [
  { icon: Shield, text: 'Kalıcı profil, kullanıcı adı ve avatar' },
  { icon: Mic, text: 'Gürültü bastırma ve ses ayarlarını kaydet' },
  { icon: Zap, text: 'Özel mesajlaşma ve sohbet geçmişi' },
];
