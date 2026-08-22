'use client';

import { useEffect } from 'react';
import Link from 'next/link';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const isChunkError = 
    error?.name === 'ChunkLoadError' || 
    error?.message?.includes('Failed to load chunk') ||
    error?.message?.includes('Loading chunk') ||
    error?.message?.includes('turbopack');

  useEffect(() => {
    // Chunk hatası ise (yeni kod deploy/build edildiğinde eski chunk dosyası silinmişse) sayfayı bir kez otomatik yenile
    if (isChunkError) {
      const lastReload = sessionStorage.getItem('last_chunk_reload');
      const now = Date.now();
      if (!lastReload || now - Number(lastReload) > 10000) {
        sessionStorage.setItem('last_chunk_reload', String(now));
        window.location.reload();
        return;
      }
    }

    // Log the error
    console.error('Global Error Boundary caught:', error);
  }, [error, isChunkError]);

  return (
    <div 
      style={{ 
        minHeight: '100vh', 
        display: 'flex', 
        flexDirection: 'column', 
        alignItems: 'center', 
        justifyContent: 'center', 
        background: 'var(--bg-primary)', 
        color: 'var(--text-primary)', 
        padding: '24px', 
        textAlign: 'center', 
        fontFamily: 'Inter, sans-serif' 
      }}
    >
      <div 
        style={{
          width: 80,
          height: 80,
          borderRadius: '50%',
          background: isChunkError ? 'rgba(245, 158, 11, 0.1)' : 'rgba(239, 68, 68, 0.1)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 24,
          color: isChunkError ? 'var(--accent-primary)' : '#ef4444'
        }}
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
      </div>
      
      <h1 style={{ fontSize: '2rem', fontWeight: 800, marginBottom: 12, fontFamily: 'Outfit, sans-serif' }}>
        {isChunkError ? 'Yeni Bir Güncelleme Yüklendi' : 'Bir Sunucu Hatası Oluştu'}
      </h1>
      
      <p style={{ color: 'var(--text-secondary)', maxWidth: 480, lineHeight: 1.6, marginBottom: 32 }}>
        {isChunkError 
          ? 'Uygulamanın yeni bir sürümü yüklendi. Sayfayı yenileyerek devam edebilirsiniz.'
          : 'Uygulama şu an yüklenemiyor. Bu genellikle eksik yapılandırma veya oturum servisiyle ilgili geçici bir sorundan kaynaklanır.'}
      </p>

      <div style={{ display: 'flex', gap: 12 }}>
        <button
          onClick={() => {
            if (isChunkError) window.location.reload();
            else reset();
          }}
          className="btn btn-primary"
          style={{ minWidth: 160 }}
        >
          {isChunkError ? 'Sayfayı Yenile' : 'Yeniden Dene'}
        </button>
        <Link href="/lobby" className="btn btn-ghost" style={{ minWidth: 160 }}>
          Lobiye Dön
        </Link>
      </div>

      <div style={{ marginTop: 48, fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace', opacity: 0.5 }}>
        Hata Kodu: {error.digest || 'UNKNOWN_SERVER_ERROR'}
      </div>

      {/* Geliştirme ortamında hata detaylarını göster */}
      {process.env.NODE_ENV === 'development' && (
        <div style={{
          marginTop: 24,
          width: '100%',
          maxWidth: 720,
          textAlign: 'left',
          background: 'rgba(239, 68, 68, 0.05)',
          border: '1px solid rgba(239, 68, 68, 0.2)',
          borderRadius: 12,
          padding: 20,
          fontFamily: 'monospace',
          fontSize: 12,
        }}>
          <div style={{ color: '#ef4444', fontWeight: 700, marginBottom: 8 }}>
            🔴 {error.name}: {error.message}
          </div>
          {error.stack && (
            <pre style={{
              color: 'rgba(255,255,255,0.5)',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-all',
              margin: 0,
              lineHeight: 1.6,
              fontSize: 11,
            }}>
              {error.stack}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
