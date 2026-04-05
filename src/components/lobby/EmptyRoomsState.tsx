import { Castle, Zap, Ghost } from 'lucide-react';
import Link from 'next/link';

interface EmptyRoomsStateProps {
  searchQuery: string;
  onShowCreateModal: () => void;
  hasSession: boolean;
}

export function EmptyRoomsState({ searchQuery, onShowCreateModal, hasSession }: EmptyRoomsStateProps) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '60px 24px',
        textAlign: 'center',
        background: 'var(--bg-surface)',
        borderRadius: 28,
        border: '1px solid var(--border-subtle)',
        marginTop: 20,
        boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
      }}
      className="animate-fade-in"
    >
      <div
        style={{
          width: 140,
          height: 140,
          borderRadius: '50%',
          background: 'var(--accent-primary-muted)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 24,
          border: '1px solid rgba(245,158,11,0.15)',
          boxShadow: '0 0 40px rgba(245,158,11,0.05)',
        }}
      >
        <Ghost size={64} color="var(--accent-primary)" strokeWidth={1.5} />
      </div>

      <h3
        style={{
          fontFamily: 'Outfit, sans-serif',
          fontSize: '1.25rem',
          fontWeight: 800,
          marginBottom: 8,
          background: 'linear-gradient(to bottom, var(--text-primary), var(--text-muted))',
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
        }}
      >
        {searchQuery ? `"${searchQuery}" için sonuç bulunamadı` : 'Burası Sessizliğe Bürüntü...'}
      </h3>
      
      <p style={{ color: 'var(--text-muted)', fontSize: 14, marginBottom: 32, maxWidth: 360, lineHeight: 1.6 }}>
        {searchQuery
          ? 'Farklı bir kule aramaya ne dersin? Belki de aradığın şey sadece bir kule uzağındadır.'
          : hasSession 
            ? 'Şu an aktif bir kule görünmüyor. Hemen ilk kuleyi sen inşa et!' 
            : 'Henüz aktif bir topluluk kulesi yok. Hemen denemek için bir hızlı oda oluşturabilirsin!'}
      </p>

      {!searchQuery && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
            {hasSession ? (
              <button
                onClick={onShowCreateModal}
                className="btn btn-primary"
                style={{ padding: '12px 24px', borderRadius: 12 }}
              >
                <Castle size={18} /> Yeni Kule İnşa Et
              </button>
            ) : (
              <Link href="/quick" className="btn btn-primary" style={{ padding: '12px 24px', borderRadius: 12 }}>
                <Zap size={18} /> Hızlı Oda Dene
              </Link>
            )}
          </div>
          
          {!hasSession && (
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Kendi kalıcı kulelerini yönetmek için{' '}
              <Link href="/" style={{ color: 'var(--accent-primary)', fontWeight: 600, textDecoration: 'none' }}>
                Giriş Yap
              </Link>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
