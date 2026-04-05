'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Zap, Mic, ArrowRight } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { generateGuestId, generateRoomId } from '@/lib/utils';
import Link from 'next/link';

export default function QuickRoomPage() {
  const router = useRouter();
  const [nickname, setNickname] = useState('');
  const [step, setStep] = useState<'name' | 'creating'>('name');
  const [error, setError] = useState('');

  const handleCreate = async () => {
    const trimmed = nickname.trim();
    if (!trimmed || trimmed.length < 2) {
      setError('En az 2 karakter bir takma ad gir.');
      return;
    }
    if (trimmed.length > 24) {
      setError('Takma ad en fazla 24 karakter olabilir.');
      return;
    }

    setStep('creating');
    setError('');

    const guestId = generateGuestId();
    const roomId = generateRoomId();

    // Guest bilgilerini sessionStorage'a kaydet
    sessionStorage.setItem(
      'guestUser',
      JSON.stringify({ id: guestId, nickname: trimmed, isGuest: true })
    );

    // Odaya yönlendir
    router.push(`/room/${roomId}?guest=true&name=${encodeURIComponent(trimmed)}`);
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        background: 'var(--bg-primary)',
        position: 'relative',
      }}
    >
      {/* Glow bg */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          inset: 0,
          background:
            'radial-gradient(ellipse 80% 60% at 50% 50%, rgba(245,158,11,0.07) 0%, transparent 70%)',
          pointerEvents: 'none',
        }}
      />

      <div style={{ position: 'fixed', top: 20, left: 20 }}>
        <Link href="/" className="btn btn-ghost btn-sm">← Ana Sayfa</Link>
      </div>
      <div style={{ position: 'fixed', top: 20, right: 20 }}>
        <ThemeToggle />
      </div>

      <div
        className="glass animate-fade-in-up"
        style={{
          width: '100%',
          maxWidth: 440,
          borderRadius: 20,
          padding: '40px 36px',
          border: '1px solid var(--border-default)',
          boxShadow: '0 20px 60px rgba(0,0,0,0.4)',
          textAlign: 'center',
          position: 'relative',
          zIndex: 1,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 24 }}>
          <Logo size="md" showText={false} />
        </div>

        {step === 'name' ? (
          <>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                background: 'var(--accent-primary-muted)',
                border: '1px solid rgba(245,158,11,0.2)',
                borderRadius: 20,
                padding: '4px 12px',
                fontSize: 12,
                fontWeight: 600,
                color: 'var(--accent-primary)',
                marginBottom: 20,
              }}
            >
              <Zap size={12} /> Hızlı Oda — Loginsiz
            </div>

            <h1
              style={{
                fontFamily: 'Outfit, sans-serif',
                fontSize: '1.5rem',
                fontWeight: 800,
                marginBottom: 8,
              }}
            >
              Bir Takma Ad Seç
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: 14, marginBottom: 28, lineHeight: 1.6 }}>
              Odada görünecek adını gir. Hesap açmana gerek yok.
            </p>

            <div style={{ marginBottom: 8 }}>
              <input
                type="text"
                placeholder="Örn: SesKulesi_Fan 🎙️"
                value={nickname}
                onChange={(e) => {
                  setNickname(e.target.value);
                  setError('');
                }}
                onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
                className="input"
                style={{ textAlign: 'center', fontSize: 16 }}
                maxLength={24}
                autoFocus
                id="quick-room-nickname-input"
              />
            </div>

            {error && (
              <p style={{ color: 'var(--color-danger)', fontSize: 13, marginBottom: 12 }}>
                {error}
              </p>
            )}

            <button
              onClick={handleCreate}
              className="btn btn-primary btn-lg amber-glow"
              style={{ width: '100%', marginTop: 16 }}
              id="quick-room-create-btn"
              disabled={!nickname.trim()}
            >
              <Mic size={18} /> Oda Oluştur ve Bağlan
              <ArrowRight size={16} />
            </button>

            <div style={{ margin: '24px 0', display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ flex: 1, height: 1, background: 'var(--border-subtle)' }} />
              <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>hesap avantajları için</span>
              <div style={{ flex: 1, height: 1, background: 'var(--border-subtle)' }} />
            </div>

            <Link
              href="/login"
              className="btn btn-ghost"
              style={{ width: '100%' }}
              id="quick-room-login-link"
            >
              Google ile Giriş Yap
            </Link>

            <p style={{ marginTop: 20, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.6 }}>
              Oda 24 saat sonra otomatik olarak silinir.
            </p>
          </>
        ) : (
          <div style={{ padding: '20px 0' }}>
            <div
              style={{
                width: 64,
                height: 64,
                borderRadius: '50%',
                background: 'var(--accent-primary-muted)',
                border: '2px solid var(--accent-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 20px',
                animation: 'amberPulse 1.5s ease-in-out infinite',
              }}
            >
              <Mic size={28} color="var(--accent-primary)" />
            </div>
            <h2
              style={{
                fontFamily: 'Outfit, sans-serif',
                fontSize: '1.25rem',
                fontWeight: 700,
                marginBottom: 8,
              }}
            >
              Oda Oluşturuluyor...
            </h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>
              Sesli odana bağlanıyorsun, lütfen bekle.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
