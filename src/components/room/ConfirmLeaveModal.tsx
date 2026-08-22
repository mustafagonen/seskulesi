'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { PhoneOff } from 'lucide-react';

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
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15, ease: 'easeOut' }}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
      onClick={onCancel}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 10 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        style={{
          background: 'var(--bg-surface)',
          border: 'none',
          borderRadius: 24,
          padding: '32px 28px 26px',
          width: '100%',
          maxWidth: 390,
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.8), 0 0 45px rgba(239, 68, 68, 0.22)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          position: 'relative',
          overflow: 'hidden',
          willChange: 'transform, opacity',
          transform: 'translateZ(0)',
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* İkon */}
        <div style={{
          width: 60,
          height: 60,
          borderRadius: 18,
          background: 'rgba(239, 68, 68, 0.15)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 18,
          boxShadow: '0 0 20px rgba(239, 68, 68, 0.25)',
          position: 'relative',
          zIndex: 1,
        }}>
          <PhoneOff size={26} color="#EF4444" />
        </div>

        <h3 style={{ 
          margin: '0 0 8px 0', 
          fontSize: '1.3rem', 
          fontWeight: 800, 
          color: 'var(--text-primary)',
          fontFamily: 'Outfit, sans-serif',
          letterSpacing: '-0.02em'
        }}>
          {title}
        </h3>
        
        <p style={{ 
          margin: '0 0 24px 0', 
          fontSize: '0.9rem', 
          lineHeight: 1.5,
          color: 'var(--text-secondary)',
          fontWeight: 500
        }}>
          {description}
        </p>

        <div style={{ 
          display: 'flex', 
          gap: 10, 
          width: '100%',
        }}>
          <button
            onClick={onCancel}
            className="btn btn-ghost"
            style={{ 
              flex: 1, 
              height: 44,
              borderRadius: 12,
              fontWeight: 700, 
              fontSize: 13,
            }}
          >
            Vazgeç
          </button>
          <button
            onClick={onConfirm}
            style={{ 
              flex: 1.2, 
              height: 44,
              borderRadius: 12,
              fontWeight: 800, 
              fontSize: 13.5,
              background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
              color: '#ffffff',
              border: 'none',
              cursor: 'pointer',
              boxShadow: '0 4px 14px rgba(239, 68, 68, 0.35)',
              transition: 'transform 0.1s ease',
            }}
          >
            Ayrıl
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
