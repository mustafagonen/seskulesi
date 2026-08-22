'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Mic, MicOff, AlertTriangle, ShieldAlert, Sparkles, X, RefreshCw, Lock, HelpCircle, Volume2 } from 'lucide-react';
import { toast } from 'sonner';

interface MicPermissionBannerProps {
  micPermission: 'unknown' | 'granted' | 'denied' | 'prompt';
  onRequestPermission: () => Promise<boolean>;
  onRefreshDevices: () => Promise<void>;
}

export function MicPermissionBanner({
  micPermission,
  onRequestPermission,
  onRefreshDevices,
}: MicPermissionBannerProps) {
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [isRequesting, setIsRequesting] = useState(false);

  // İzin zaten verildiyse gösterme
  if (micPermission === 'granted') return null;

  const handleRequest = async () => {
    setIsRequesting(true);
    try {
      const ok = await onRequestPermission();
      if (ok) {
        toast.success('🎉 Mikrofon izni başarıyla verildi!');
      } else {
        // Tarayıcı engellediyse adım adım kılavuz modalını aç
        setShowGuideModal(true);
      }
    } catch {
      setShowGuideModal(true);
    } finally {
      setIsRequesting(false);
    }
  };

  const handleCheckAgain = async () => {
    setIsRequesting(true);
    try {
      const ok = await onRequestPermission();
      await onRefreshDevices();
      if (ok) {
        toast.success('Mikrofon aktif edildi!');
        setShowGuideModal(false);
      } else {
        toast.error('Mikrofon izni henüz verilmemiş görünüyor.');
      }
    } catch {
      toast.error('İzin kontrol edilirken bir sorun oluştu.');
    } finally {
      setIsRequesting(false);
    }
  };

  return (
    <>
      {/* Ortalanmış, Yüksek Vurgulu & Derli Toplu Mikrofon Hero Kartı */}
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 12 }}
        transition={{ duration: 0.3, ease: 'easeOut' }}
        style={{
          width: '100%',
          maxWidth: 520,
          margin: '20px auto',
          padding: '28px 24px',
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-default)',
          borderRadius: 24,
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.6)',
          textAlign: 'center',
          position: 'relative',
          overflow: 'hidden',
          zIndex: 30,
        }}
      >
        {/* Animasyonlu Mikrofon İkonu */}
        <div style={{
          width: 68,
          height: 68,
          borderRadius: 22,
          background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.2) 0%, rgba(245, 158, 11, 0.15) 100%)',
          border: '1px solid rgba(239, 68, 68, 0.45)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          margin: '0 auto 16px',
          color: '#ef4444',
          boxShadow: '0 0 24px rgba(239, 68, 68, 0.35)',
          position: 'relative',
        }}>
          <MicOff size={30} className="animate-pulse" />
        </div>

        {/* Durum Rozeti */}
        <div style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          padding: '3px 12px',
          borderRadius: 99,
          background: 'rgba(239, 68, 68, 0.15)',
          border: '1px solid rgba(239, 68, 68, 0.3)',
          color: '#f87171',
          fontSize: 11,
          fontWeight: 800,
          textTransform: 'uppercase',
          letterSpacing: 0.6,
          marginBottom: 10,
        }}>
          <Lock size={12} /> Ses İletimi Kilitli
        </div>

        {/* Başlık */}
        <h3 style={{
          fontFamily: 'Outfit, sans-serif',
          fontSize: '1.35rem',
          fontWeight: 800,
          color: 'var(--text-primary)',
          margin: '0 0 8px 0',
          letterSpacing: '-0.02em',
        }}>
          Mikrofon İzni Gerekli
        </h3>

        {/* Açıklama Metni */}
        <p style={{
          fontSize: 13,
          color: 'var(--text-secondary)',
          lineHeight: 1.55,
          maxWidth: 420,
          margin: '0 auto 22px auto',
        }}>
          Ses Kulesi&apos;nde odadaki arkadaşlarınızla konuşabilmek ve sesinizi iletebilmek için tarayıcınızın mikrofon erişimine izin vermelisiniz.
        </p>

        {/* Butonlar: Metnin Altında ve Ortalanmış */}
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 10,
          maxWidth: 340,
          margin: '0 auto',
          width: '100%',
        }}>
          <button
            onClick={handleRequest}
            disabled={isRequesting}
            style={{
              width: '100%',
              height: 44,
              borderRadius: 14,
              background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
              color: '#ffffff',
              border: 'none',
              fontSize: 13.5,
              fontWeight: 800,
              cursor: isRequesting ? 'wait' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              boxShadow: '0 6px 20px rgba(239, 68, 68, 0.4)',
              transition: 'transform 0.15s ease, box-shadow 0.15s ease',
            }}
          >
            {isRequesting ? (
              <>
                <RefreshCw size={16} className="animate-spin" />
                İzin İsteniyor...
              </>
            ) : (
              <>
                <Mic size={17} />
                Mikrofon İznini Aç
              </>
            )}
          </button>

          <button
            onClick={() => setShowGuideModal(true)}
            className="btn btn-ghost"
            style={{
              width: '100%',
              height: 36,
              fontSize: 12,
              fontWeight: 700,
              color: 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              borderRadius: 10,
            }}
          >
            <HelpCircle size={14} />
            İzin Nasıl Açılır? (Tarayıcı Ayarları)
          </button>
        </div>
      </motion.div>

      {/* Tarayıcı İzin Kılavuzu Modalı */}
      <AnimatePresence>
        {showGuideModal && (
          <div style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
            background: 'rgba(0,0,0,0.75)',
            backdropFilter: 'blur(10px)',
          }}>
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 16 }}
              style={{
                width: '100%',
                maxWidth: 480,
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 24,
                padding: '28px 24px',
                boxShadow: '0 24px 64px rgba(0,0,0,0.6)',
                position: 'relative',
              }}
            >
              {/* Kapat Butonu */}
              <button
                onClick={() => setShowGuideModal(false)}
                className="btn btn-ghost btn-icon"
                style={{ position: 'absolute', top: 16, right: 16, width: 32, height: 32 }}
              >
                <X size={18} />
              </button>

              {/* Başlık */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                <div style={{
                  width: 44, height: 44, borderRadius: 14,
                  background: 'rgba(245, 158, 11, 0.15)',
                  color: 'var(--accent-primary)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <Lock size={22} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, fontFamily: 'Outfit, sans-serif' }}>
                    Mikrofon İznini Etkinleştirme
                  </h3>
                  <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
                    Tarayıcınız mikrofon erişimini engellemişse aşağıdaki 3 adımı uygulayın:
                  </p>
                </div>
              </div>

              {/* Adım Adım Açıklama Kartları */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, margin: '20px 0' }}>
                <div style={{
                  display: 'flex', gap: 12, padding: '12px 14px', borderRadius: 14,
                  background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)',
                }}>
                  <div style={{ width: 24, height: 24, borderRadius: 8, background: 'var(--accent-primary)', color: '#000', fontWeight: 900, fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    1
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-primary)', lineHeight: 1.5 }}>
                    Tarayıcının üst kısmındaki <strong>Adres Çubuğunun</strong> solunda yer alan <strong>🔒 Kilit</strong> veya <strong>🎙️ İzinler</strong> simgesine tıklayın.
                  </div>
                </div>

                <div style={{
                  display: 'flex', gap: 12, padding: '12px 14px', borderRadius: 14,
                  background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)',
                }}>
                  <div style={{ width: 24, height: 24, borderRadius: 8, background: 'var(--accent-primary)', color: '#000', fontWeight: 900, fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    2
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-primary)', lineHeight: 1.5 }}>
                    Açılan menüde <strong>Mikrofon</strong> seçeneğini bulun ve yanındaki butonu <strong>&quot;İzin Ver&quot; (Allow)</strong> yapın.
                  </div>
                </div>

                <div style={{
                  display: 'flex', gap: 12, padding: '12px 14px', borderRadius: 14,
                  background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)',
                }}>
                  <div style={{ width: 24, height: 24, borderRadius: 8, background: 'var(--accent-primary)', color: '#000', fontWeight: 900, fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    3
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-primary)', lineHeight: 1.5 }}>
                    Aşağıdaki <strong>&quot;İzni Yeniden Kontrol Et&quot;</strong> butonuna tıklayın veya sayfayı yenileyin.
                  </div>
                </div>
              </div>

              {/* Alt Butonlar */}
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  onClick={() => setShowGuideModal(false)}
                  className="btn btn-ghost"
                  style={{ flex: 1, height: 42, borderRadius: 12 }}
                >
                  Kapat
                </button>
                <button
                  onClick={handleCheckAgain}
                  disabled={isRequesting}
                  className="btn btn-primary"
                  style={{ flex: 1.6, height: 42, borderRadius: 12, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
                >
                  <RefreshCw size={15} className={isRequesting ? 'animate-spin' : ''} />
                  İzni Yeniden Kontrol Et
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
