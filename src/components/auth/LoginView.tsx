'use client';

import { useState } from 'react';
import { signIn } from 'next-auth/react';
import { GoogleSignInButton } from './GoogleSignInButton';
import { Mail, ArrowRight, Shield, Zap, Mic, Key, ArrowLeft, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useSearchParams } from 'next/navigation';

export function LoginView() {
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get('callbackUrl') || '/lobby';

  const [step, setStep] = useState<'email' | 'otp'>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !email.includes('@')) {
      toast.error('Geçerli bir e-posta adresi girin.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/otp/send', {
        method: 'POST',
        body: JSON.stringify({ email }),
        headers: { 'Content-Type': 'application/json' },
      });

      if (res.ok) {
        setStep('otp');
        toast.success('Doğrulama kodu e-postanıza gönderildi.');
      } else {
        const data = await res.json();
        toast.error(data.error || 'Kod gönderilemedi.');
      }
    } catch (err) {
      toast.error('Bir hata oluştu.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (otp.length < 6) {
      toast.error('6 haneli doğrulama kodunu girin.');
      return;
    }

    setLoading(true);
    try {
      const result = await signIn('credentials', {
        email,
        code: otp,
        callbackUrl,
        redirect: true,
      });

      if (result?.error) {
        toast.error('Geçersiz veya süresi dolmuş kod.');
      }
    } catch (err) {
      toast.error('Giriş yapılamadı.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 16 }}>
      
      {step === 'email' ? (
        <>
          <GoogleSignInButton size="lg" label="Google ile Devam Et" callbackUrl={callbackUrl} />

          <div style={{ margin: '8px 0', display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ flex: 1, height: 1, background: 'var(--border-subtle)' }} />
            <span style={{ color: 'var(--text-muted)', fontSize: 13, fontWeight: 500 }}>veya</span>
            <div style={{ flex: 1, height: 1, background: 'var(--border-subtle)' }} />
          </div>

          <div style={{ position: 'relative', opacity: 0.6, cursor: 'not-allowed' }}>
            <div style={{ 
              position: 'absolute', 
              top: -10, 
              right: 12, 
              background: 'var(--bg-active)', 
              color: 'var(--text-secondary)', 
              padding: '2px 8px', 
              borderRadius: 6, 
              fontSize: 10, 
              fontWeight: 800, 
              border: '1px solid var(--border-subtle)',
              zIndex: 10,
              textTransform: 'uppercase'
            }}>
              Yakında
            </div>
            <div style={{ position: 'relative', marginBottom: 12 }}>
              <div style={{ position: 'absolute', left: 16, top: 0, bottom: 0, display: 'flex', alignItems: 'center', pointerEvents: 'none' }}>
                <Mail size={18} color="var(--text-muted)" />
              </div>
              <input
                type="email"
                placeholder="E-posta ile giriş (Yakında)"
                disabled
                style={{
                  width: '100%',
                  padding: '14px 16px 14px 48px',
                  borderRadius: 14,
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-muted)',
                  fontSize: 14,
                  cursor: 'not-allowed'
                }}
              />
            </div>
            <button
              type="button"
              disabled
              className="btn btn-ghost"
              style={{ width: '100%', height: 48, borderRadius: 14, fontWeight: 700, pointerEvents: 'none' }}
            >
              E-posta ile Devam Et
            </button>
          </div>
        </>
      ) : (
        <form onSubmit={handleVerifyOtp} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <button 
            type="button" 
            onClick={() => setStep('email')} 
            style={{ 
              alignSelf: 'flex-start', 
              background: 'none', 
              border: 'none', 
              color: 'var(--text-muted)', 
              fontSize: 13, 
              display: 'flex', 
              alignItems: 'center', 
              gap: 4, 
              cursor: 'pointer',
              padding: 0
            }}
          >
            <ArrowLeft size={14} /> {email} adresini değiştir
          </button>

          <div style={{ textAlign: 'center' }}>
            <h3 style={{ fontSize: 18, fontWeight: 800, marginBottom: 8 }}>Kodu Doğrula</h3>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              {email} adresine gönderilen 6 haneli kodu girin.
            </p>
          </div>

          <div style={{ position: 'relative' }}>
            <div style={{ position: 'absolute', left: 16, top: 0, bottom: 0, display: 'flex', alignItems: 'center', pointerEvents: 'none' }}>
              <Key size={18} color="var(--text-muted)" />
            </div>
            <input
              type="text"
              placeholder="000000"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
              disabled={loading}
              required
              autoFocus
              style={{
                width: '100%',
                padding: '16px 16px 16px 48px',
                borderRadius: 14,
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-primary)',
                fontSize: 24,
                fontWeight: 800,
                letterSpacing: 8,
                textAlign: 'center',
              }}
            />
          </div>

          <button
            type="submit"
            disabled={loading || otp.length < 6}
            className="btn btn-primary"
            style={{ width: '100%', height: 52, borderRadius: 14, fontWeight: 800, fontSize: 16 }}
          >
            {loading ? <Loader2 className="spin" size={20} /> : 'Giriş Yap'}
          </button>
        </form>
      )}
    </div>
  );
}
