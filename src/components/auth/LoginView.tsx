'use client';

import { useState, useRef, useEffect } from 'react';
import { signIn } from 'next-auth/react';
import { GoogleSignInButton } from './GoogleSignInButton';
import { User, ArrowRight, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useSearchParams } from 'next/navigation';

export function LoginView() {
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get('callbackUrl') || '/lobby';

  const [guestNick, setGuestNick] = useState('');
  const [loadingGuest, setLoadingGuest] = useState(false);
  const [isNickFocused, setIsNickFocused] = useState(false);
  const nicknameInputRef = useRef<HTMLInputElement>(null);

  // Oda URL'i ile gelindiğinde takma ad alanına otomatik focus ver
  useEffect(() => {
    if (callbackUrl.startsWith('/room/')) {
      // Kısa gecikme: sayfa animasyonlarının tamamlanmasını bekle
      const timer = setTimeout(() => {
        nicknameInputRef.current?.focus();
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [callbackUrl]);

  const handleGuestSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = guestNick.trim();
    if (!trimmed || trimmed.length < 2) {
      toast.error('Lütfen en az 2 karakterden oluşan bir takma isim girin.');
      return;
    }
    if (trimmed.length > 24) {
      toast.error('Takma isim en fazla 24 karakter olabilir.');
      return;
    }

    setLoadingGuest(true);
    try {
      await signIn('guest', {
        nickname: trimmed,
        callbackUrl,
        redirect: true,
      });
    } catch (err) {
      console.error('Guest sign in error:', err);
      toast.error('Misafir girişi sırasında bir hata oluştu.');
      setLoadingGuest(false);
    }
  };

  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <GoogleSignInButton size="lg" label="Google ile Devam Et" callbackUrl={callbackUrl} />

      <div style={{ margin: '4px 0', display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ flex: 1, height: 1, background: 'var(--border-subtle)' }} />
        <span style={{ color: 'var(--text-muted)', fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}>veya</span>
        <div style={{ flex: 1, height: 1, background: 'var(--border-subtle)' }} />
      </div>

      <form onSubmit={handleGuestSignIn} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ textAlign: 'left', marginBottom: 2 }}>
          <label style={{ fontSize: 12, fontWeight: 800, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: 0.5, display: 'flex', alignItems: 'center', gap: 6 }}>
            <User size={13} color="var(--accent-primary)" />
            Misafir Girişi (Takma İsim ile)
          </label>
        </div>

        <div style={{ position: 'relative' }}>
          <div style={{ position: 'absolute', left: 16, top: 0, bottom: 0, display: 'flex', alignItems: 'center', pointerEvents: 'none' }}>
            <User size={16} color="var(--text-muted)" />
          </div>
          <input
            ref={nicknameInputRef}
            type="text"
            placeholder="Takma adınızı girin (Örn: Ahmet)"
            value={guestNick}
            onChange={(e) => setGuestNick(e.target.value)}
            onFocus={() => setIsNickFocused(true)}
            onBlur={() => setIsNickFocused(false)}
            maxLength={24}
            disabled={loadingGuest}
            style={{
              width: '100%',
              padding: '13px 16px 13px 44px',
              borderRadius: 14,
              background: 'var(--bg-elevated)',
              border: isNickFocused
                ? '1px solid var(--accent-primary)'
                : '1px solid var(--border-subtle)',
              boxShadow: isNickFocused
                ? '0 0 0 3px var(--accent-primary-muted), 0 0 20px var(--accent-primary-glow)'
                : 'none',
              color: 'var(--text-primary)',
              fontSize: 14,
              outline: 'none',
              transition: 'border-color 0.2s, box-shadow 0.2s',
            }}
          />
        </div>

        <button
          type="submit"
          disabled={loadingGuest || !guestNick.trim()}
          className="btn btn-primary"
          style={{
            width: '100%',
            height: 46,
            borderRadius: 14,
            fontWeight: 800,
            fontSize: 14,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
          }}
        >
          {loadingGuest ? (
            <Loader2 size={18} className="animate-spin" />
          ) : (
            <>
              Misafir Olarak Katıl <ArrowRight size={16} />
            </>
          )}
        </button>
      </form>
    </div>
  );
}
