'use client';

import React from 'react';
import { PhoneOff, AlertTriangle } from 'lucide-react';

interface ConfirmLeaveModalProps {
  onConfirm: () => void;
  onCancel: () => void;
  title?: string;
  description?: string;
}

export function ConfirmLeaveModal({
  onConfirm,
  onCancel,
  title = 'Odadan Ayrıl',
  description = 'Şu an sesli odadasınız. Çıkmak istediğinize emin misiniz?'
}: ConfirmLeaveModalProps) {
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.7)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
        animation: 'fadeIn 0.2s ease-out',
      }}
      onClick={onCancel}
    >
      <div
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-default)',
          borderRadius: 32,
          padding: '48px 32px 32px',
          width: '100%',
          maxWidth: 420,
          boxShadow: '0 32px 64px -12px rgba(0, 0, 0, 0.6), 0 0 0 1px rgba(255,255,255,0.05) inset',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          position: 'relative',
          overflow: 'hidden',
          animation: 'slideUp 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
          willChange: 'transform, opacity',
          backfaceVisibility: 'hidden',
          transform: 'translateZ(0)'
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* Decorative background glow */}
        <div style={{
          position: 'absolute',
          top: -100,
          width: 300,
          height: 300,
          background: 'var(--color-danger)',
          filter: 'blur(100px)',
          opacity: 0.1,
          pointerEvents: 'none'
        }} />

        <div style={{
          width: 72,
          height: 72,
          borderRadius: 24,
          background: 'rgba(239, 68, 68, 0.12)',
          border: '1px solid rgba(239, 68, 68, 0.2)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 28,
          boxShadow: '0 0 30px rgba(239, 68, 68, 0.15)',
          position: 'relative',
          zIndex: 1
        }}>
          <PhoneOff size={32} color="#EF4444" />
        </div>

        <h3 style={{ 
          margin: 0, 
          fontSize: '1.5rem', 
          fontWeight: 900, 
          color: 'var(--text-primary)',
          fontFamily: 'Outfit, sans-serif',
          letterSpacing: '-0.02em'
        }}>
          {title}
        </h3>
        
        <p style={{ 
          marginTop: 16, 
          marginBottom: 40, 
          fontSize: '1rem', 
          lineHeight: 1.6,
          color: 'var(--text-secondary)',
          fontWeight: 500
        }}>
          {description}
        </p>

        <div style={{ 
          display: 'flex', 
          gap: 12, 
          width: '100%',
          marginTop: 'auto'
        }}>
          <button
            onClick={onCancel}
            className="btn btn-ghost"
            style={{ 
              flex: 1, 
              height: 56,
              borderRadius: 16,
              fontWeight: 700, 
              fontSize: 14,
              border: '1px solid var(--border-subtle)'
            }}
          >
            Vazgeç
          </button>
          <button
            onClick={onConfirm}
            className="btn btn-danger"
            style={{ 
              flex: 1, 
              height: 56,
              borderRadius: 16,
              fontWeight: 800, 
              fontSize: 14,
              boxShadow: '0 8px 20px rgba(239, 68, 68, 0.2)'
            }}
          >
            Ayrıl
          </button>
        </div>
      </div>

      <style dangerouslySetInnerHTML={{__html: `
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes slideUp {
          from { opacity: 0; transform: translateY(40px) scale(0.95); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}} />
    </div>
  );
}

