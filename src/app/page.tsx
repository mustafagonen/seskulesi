import { Suspense } from 'react';
import Link from 'next/link';
import { Mic, Shield, Zap, Users, MessageSquare, ArrowRight, Star, type LucideIcon } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';
import { WaveVisualizer } from '@/components/landing/WaveVisualizer';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

import { redirect } from 'next/navigation';

export default async function LandingPage() {
  let session = null;
  try {
    session = await getServerSession(authOptions);
  } catch (error) {
    console.warn('LandingPage Session Error (Falling back to guest):', error);
  }

  if (session) {
    redirect('/lobby');
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-primary)' }}>
      {/* ===== NAVBAR ===== */}
      <nav
        className="glass"
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 50,
          padding: '0 24px',
          height: 64,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <Logo size="sm" />

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <ThemeToggle />
          {session ? (
            <Link href="/lobby" className="btn btn-primary btn-sm">
              Lobiye Git
              <ArrowRight size={14} />
            </Link>
          ) : (
            <>
              <Link href="/login" className="btn btn-ghost btn-sm" id="nav-login-btn">
                Giriş Yap
              </Link>
              <Link href="/quick" className="btn btn-primary btn-sm" id="nav-quick-btn">
                Hızlı Oda Oluştur
              </Link>
            </>
          )}
        </div>
      </nav>

      {/* ===== HERO ===== */}
      <section
        style={{
          position: 'relative',
          overflow: 'hidden',
          padding: '100px 24px 80px',
          textAlign: 'center',
          minHeight: '85vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {/* Arkaplan gece efekti */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            background: `
              radial-gradient(ellipse 80% 60% at 50% 100%, rgba(245, 158, 11, 0.12) 0%, transparent 70%),
              radial-gradient(ellipse 60% 40% at 20% 50%, rgba(245, 158, 11, 0.06) 0%, transparent 60%),
              radial-gradient(ellipse 60% 40% at 80% 50%, rgba(249, 115, 22, 0.05) 0%, transparent 60%)
            `,
            pointerEvents: 'none',
          }}
        />


        {/* Badge */}
        <div className="animate-fade-in" style={{ marginBottom: 24 }}>
          <span className="badge" style={{ fontSize: 13, padding: '6px 14px' }}>
            <Star size={12} />
            Türkiye'nin Yerli Sesli Sohbet Platformu
          </span>
        </div>

        {/* Başlık */}
        <div className="animate-fade-in-up" style={{ animationDelay: '0.1s' }}>
          <h1
            style={{
              fontFamily: 'Outfit, sans-serif',
              fontSize: 'clamp(2.5rem, 6vw, 5rem)',
              fontWeight: 900,
              lineHeight: 1.05,
              marginBottom: 8,
              letterSpacing: '-0.03em',
            }}
          >
            <span style={{ color: 'var(--text-primary)' }}>Sesin </span>
            <span
              style={{
                background: 'linear-gradient(135deg, #f59e0b 0%, #fbbf24 40%, #f97316 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
              }}
            >
              Yükseldiği
            </span>
            <br />
            <span style={{ color: 'var(--text-primary)' }}>Yer</span>
          </h1>
        </div>

        {/* Alt başlık */}
        <div className="animate-fade-in-up" style={{ animationDelay: '0.2s', marginBottom: 40 }}>
          <p
            style={{
              fontSize: 'clamp(1rem, 2vw, 1.25rem)',
              color: 'var(--text-secondary)',
              maxWidth: 600,
              lineHeight: 1.7,
            }}
          >
            Yüksek kaliteli sesli sohbet, gürültü bastırma teknolojisi
            ve anlık oda oluşturmayla Türkiye'nin en iyi sesli sohbet deneyimini yaşa.
          </p>
        </div>

        {/* CTA Butonları */}
        <div
          className="animate-fade-in-up"
          style={{
            animationDelay: '0.3s',
            display: 'flex',
            gap: 12,
            flexWrap: 'wrap',
            justifyContent: 'center',
            marginBottom: 56,
          }}
        >
          <Link
            href="/quick"
            className="btn btn-primary btn-lg amber-glow"
            id="hero-quick-room-btn"
            style={{ minWidth: 220 }}
          >
            <Zap size={18} />
            Hızlı Oda Oluştur
            <span
              style={{
                fontSize: 11,
                background: 'rgba(0,0,0,0.2)',
                padding: '2px 6px',
                borderRadius: 4,
                marginLeft: 2,
              }}
            >
              Loginsiz
            </span>
          </Link>

          {session ? (
            <Link href="/lobby" className="btn btn-ghost btn-lg" id="hero-lobby-btn">
              Lobiye Git <ArrowRight size={18} />
            </Link>
          ) : (
            <Suspense fallback={<div className="h-12 w-full animate-pulse bg-surface rounded-lg" />}>
              <GoogleSignInButton size="lg" label="Google ile Giriş Yap" />
            </Suspense>
          )}
        </div>

        {/* Wave Visualizer */}
        <div className="animate-fade-in-up" style={{ animationDelay: '0.4s' }}>
          <WaveVisualizer />
        </div>

        {/* İstatistikler */}
        <div
          className="animate-fade-in-up"
          style={{
            animationDelay: '0.5s',
            display: 'flex',
            gap: 40,
            marginTop: 48,
            flexWrap: 'wrap',
            justifyContent: 'center',
          }}
        >
          {[
            { value: '<50ms', label: 'Gecikme' },
            { value: '48kHz', label: 'Ses Kalitesi' },
            { value: 'AI', label: 'Gürültü Bastırma' },
            { value: '100%', label: 'Ücretsiz' },
          ].map((stat) => (
            <div key={stat.label} style={{ textAlign: 'center' }}>
              <div
                style={{
                  fontFamily: 'Outfit, sans-serif',
                  fontSize: '1.75rem',
                  fontWeight: 800,
                  color: 'var(--accent-primary)',
                }}
              >
                {stat.value}
              </div>
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
                {stat.label}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ===== ÖZELLIKLER ===== */}
      <section
        id="ozellikler"
        style={{
          padding: '80px 24px',
          maxWidth: 1200,
          margin: '0 auto',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: 56 }}>
          <h2
            style={{
              fontFamily: 'Outfit, sans-serif',
              fontSize: 'clamp(1.75rem, 4vw, 2.75rem)',
              fontWeight: 800,
              marginBottom: 16,
            }}
          >
            Discord'un Yapamadığını{' '}
            <span
              style={{
                background: 'linear-gradient(135deg, #f59e0b, #f97316)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
              }}
            >
              Biz Yapıyoruz
            </span>
          </h2>
          <p style={{ color: 'var(--text-secondary)', maxWidth: 560, margin: '0 auto' }}>
            Sesli sohbetin gerçekten nasıl olması gerektiğini yeniden tasarladık.
          </p>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: 20,
          }}
        >
          {features.map((feat, i) => (
            <FeatureCard key={feat.title} feature={feat} index={i} />
          ))}
        </div>
      </section>

      {/* ===== NASIL ÇALIŞIR ===== */}
      <section
        style={{
          padding: '80px 24px',
          background: 'var(--bg-surface)',
          borderTop: '1px solid var(--border-subtle)',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div style={{ maxWidth: 900, margin: '0 auto', textAlign: 'center' }}>
          <h2
            style={{
              fontFamily: 'Outfit, sans-serif',
              fontSize: 'clamp(1.75rem, 4vw, 2.5rem)',
              fontWeight: 800,
              marginBottom: 12,
            }}
          >
            Üç Adımda Başla
          </h2>
          <p style={{ color: 'var(--text-secondary)', marginBottom: 56 }}>
            Hesap açmana gerek yok. Hemen başla, istersen sonra kayıt ol.
          </p>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: 32,
            }}
          >
            {steps.map((step, i) => (
              <div key={step.title} className="animate-fade-in-up" style={{ animationDelay: `${i * 0.1}s` }}>
                <div
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: '50%',
                    background: 'var(--accent-primary-muted)',
                    border: '2px solid var(--accent-primary)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    margin: '0 auto 16px',
                    fontFamily: 'Outfit, sans-serif',
                    fontSize: '1.25rem',
                    fontWeight: 800,
                    color: 'var(--accent-primary)',
                  }}
                >
                  {i + 1}
                </div>
                <h3
                  style={{
                    fontFamily: 'Outfit, sans-serif',
                    fontSize: '1.1rem',
                    fontWeight: 700,
                    marginBottom: 8,
                  }}
                >
                  {step.title}
                </h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: 14, lineHeight: 1.6 }}>
                  {step.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ===== CTA BOTTOM ===== */}
      <section
        style={{
          padding: '80px 24px',
          textAlign: 'center',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            background: 'radial-gradient(ellipse 70% 80% at 50% 50%, rgba(245, 158, 11, 0.08) 0%, transparent 70%)',
            pointerEvents: 'none',
          }}
        />

        <h2
          style={{
            fontFamily: 'Outfit, sans-serif',
            fontSize: 'clamp(1.75rem, 4vw, 2.75rem)',
            fontWeight: 800,
            marginBottom: 16,
          }}
        >
          Hemen Başlamaya Hazır mısın?
        </h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: 32, maxWidth: 480, margin: '0 auto 32px' }}>
          Saniyeler içinde oda oluştur, arkadaşlarını davet et ve sesli sohbetin keyfini çıkar.
        </p>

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
            <Suspense fallback={<div className="h-12 w-32 animate-pulse bg-surface rounded-lg" />}>
              <GoogleSignInButton size="lg" label="Google ile Kayıt Ol" />
            </Suspense>
          )}
        </div>
      </section>

      {/* ===== FOOTER ===== */}
      <footer
        style={{
          borderTop: '1px solid var(--border-subtle)',
          padding: '24px',
          textAlign: 'center',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
          <Logo size="sm" />
          <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
            © 2025 Ses Kulesi. Sesin yükseldiği yer.
          </p>
          <ThemeToggle />
        </div>
      </footer>
    </div>
  );
}

// ===== FEATURE CARD =====
interface Feature {
  icon: LucideIcon;
  title: string;
  badge?: string;
  description: string;
}

function FeatureCard({
  feature,
  index,
}: {
  feature: Feature;
  index: number;
}) {
  return (
    <div
      className="card animate-fade-in-up"
      style={{ animationDelay: `${index * 0.1}s` }}
    >
      <div
        style={{
          width: 44,
          height: 44,
          borderRadius: 12,
          background: 'var(--accent-primary-muted)',
          border: '1px solid rgba(245, 158, 11, 0.2)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 16,
          color: 'var(--accent-primary)',
        }}
      >
        <feature.icon size={20} />
      </div>

      {feature.badge && (
        <span className="badge" style={{ marginBottom: 10, fontSize: 11 }}>
          {feature.badge}
        </span>
      )}

      <h3
        style={{
          fontFamily: 'Outfit, sans-serif',
          fontSize: '1.1rem',
          fontWeight: 700,
          marginBottom: 8,
        }}
      >
        {feature.title}
      </h3>
      <p style={{ color: 'var(--text-secondary)', fontSize: 14, lineHeight: 1.65 }}>
        {feature.description}
      </p>
    </div>
  );
}

// ===== DATA =====
const features = [
  {
    icon: Zap,
    title: 'Loginsiz Hızlı Oda',
    badge: 'Discord\'da Yok',
    description:
      'Hesap açmana gerek yok. Tek tıkla oda oluştur, paylaşılabilir link al ve arkadaşlarını davet et.',
  },
  {
    icon: Shield,
    title: 'AI Gürültü Bastırma',
    badge: 'Ücretsiz',
    description:
      'Tarayıcı tabanlı yapay zeka gürültü bastırma ile arka plan seslerini filtrele. Discord\'da ücretli olan bu özellik bizde tamamen ücretsiz.',
  },
  {
    icon: Mic,
    title: 'Kristal Net Ses',
    badge: '48kHz',
    description:
      '48kHz yüksek kaliteli ses, eko giderme ve otomatik kazanç kontrolü ile profesyonel kalitede sesli sohbet.',
  },
  {
    icon: MessageSquare,
    title: 'Oda İçi Yazılı Sohbet',
    badge: 'Gerçek Zamanlı',
    description:
      'Her sesli odada eş zamanlı yazılı sohbet kanalı. Link paylaşımı, emoji ve sistem bildirimleri dahil.',
  },
  {
    icon: Users,
    title: 'Özel Mesajlaşma',
    badge: 'Login Gerekli',
    description:
      'Giriş yapan kullanıcılar için 1-1 özel mesajlaşma. Okundu bilgisi ve çevrimiçi durum göstergesiyle.',
  },
  {
    icon: ArrowRight,
    title: 'Türkiye\'de Erişim',
    badge: '7/24 Açık',
    description:
      'Discord\'un yasaklı olduğu Türkiye\'de tamamen sorunsuz erişim. VPN\'e gerek yok, her zaman kullanılabilir.',
  },
];

const steps = [
  {
    title: '"Hızlı Oda Oluştur"a Tıkla',
    description: 'Ana sayfadaki butona tıkla. Hesap açmana gerek yok.',
  },
  {
    title: 'Takma Ad Seç ve Bağlan',
    description: 'Bir takma ad gir ve mikrofon iznini ver. Saniyeler içinde odadasın.',
  },
  {
    title: 'Linki Paylaş',
    description: 'Oda linkini kopyalayıp arkadaşlarınla paylaş. Onlar da loginsiz katılabilir.',
  },
];
