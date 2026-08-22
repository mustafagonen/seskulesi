'use client';

import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { LucideIcon, AlertCircle } from 'lucide-react';

interface ConfirmModalProps {
  isOpen: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  title: string;
  description: string;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'warning' | 'primary' | 'ghost';
  icon?: LucideIcon;
}

export function ConfirmModal({
  isOpen,
  onConfirm,
  onCancel,
  title,
  description,
  confirmText = 'Onayla',
  cancelText = 'Vazgeç',
  variant = 'primary',
  icon: Icon = AlertCircle
}: ConfirmModalProps) {
  if (!isOpen) return null;

  const getVariantColor = () => {
    switch (variant) {
      case 'danger': return '#EF4444';
      case 'warning': return '#F59E0B';
      default: return 'var(--accent-primary)';
    }
  };

  const color = getVariantColor();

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
          border: '1px solid var(--border-default)',
          borderRadius: 24,
          padding: '32px 28px 26px',
          width: '100%',
          maxWidth: 400,
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.8)',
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
        {/* Glow behind icon */}
        <div style={{
          position: 'absolute',
          top: -40,
          width: 220,
          height: 140,
          background: `radial-gradient(circle, ${color}33 0%, transparent 70%)`,
          pointerEvents: 'none',
        }} />

        <div style={{
          width: 64,
          height: 64,
          borderRadius: 20,
          background: `${color}18`,
          border: `1px solid ${color}33`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 20,
          boxShadow: `0 0 24px ${color}22`,
          position: 'relative',
          zIndex: 1,
        }}>
          <Icon size={28} color={color} />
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
            {cancelText}
          </button>
          <button
            onClick={onConfirm}
            style={{ 
              flex: 1.2, 
              height: 46,
              borderRadius: 14,
              fontWeight: 800, 
              fontSize: 13.5,
              backgroundColor: variant === 'ghost' ? 'transparent' : color,
              color: variant === 'ghost' ? color : (variant === 'primary' ? 'black' : 'white'),
              border: variant === 'ghost' ? `1px solid ${color}` : 'none',
              cursor: 'pointer',
              boxShadow: `0 4px 16px ${color}40`,
              transition: 'transform 0.15s ease',
            }}
          >
            {confirmText}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
