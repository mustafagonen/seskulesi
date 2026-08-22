'use client';

import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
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
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
      onClick={onCancel}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.92, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.92, y: 16 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        style={{
          background: 'var(--bg-surface)',
          border: 'none',
          borderRadius: 28,
          padding: '36px 28px 28px',
          width: '100%',
          maxWidth: 400,
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.7), 0 0 40px 6px rgba(239, 68, 68, 0.16), 0 0 80px 16px rgba(239, 68, 68, 0.07)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          position: 'relative',
          overflow: 'hidden',
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* İkon */}
        <div style={{
          width: 64,
          height: 64,
          borderRadius: 20,
          background: 'rgba(239, 68, 68, 0.15)',
          border: '1px solid rgba(239, 68, 68, 0.3)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 20,
          boxShadow: '0 0 24px rgba(239, 68, 68, 0.25)',
          position: 'relative',
          zIndex: 1,
        }}>
          <PhoneOff size={28} color="#EF4444" />
        </div>

        <h3 style={{ 
          margin: '0 0 10px 0', 
          fontSize: '1.35rem', 
          fontWeight: 900, 
          color: 'var(--text-primary)',
          fontFamily: 'Outfit, sans-serif',
          letterSpacing: '-0.02em'
        }}>
          {title}
        </h3>
        
        <p style={{ 
          margin: '0 0 28px 0', 
          fontSize: '0.92rem', 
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
              height: 46,
              borderRadius: 14,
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
              height: 46,
              borderRadius: 14,
              fontWeight: 800, 
              fontSize: 13.5,
              background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
              color: '#ffffff',
              border: 'none',
              cursor: 'pointer',
              boxShadow: '0 4px 16px rgba(239, 68, 68, 0.4)',
              transition: 'transform 0.15s ease',
            }}
          >
            Ayrıl
          </button>
        </div>
      </motion.div>
    </div>
  );
}
