'use client';

import React from 'react';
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
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.7)',
        backdropFilter: 'blur(10px)',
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
          borderRadius: 28,
          padding: '40px 32px 32px',
          width: '100%',
          maxWidth: 420,
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          position: 'relative',
          overflow: 'hidden',
          animation: 'slideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1)'
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* Glow behind icon */}
        <div style={{
          position: 'absolute',
          top: -40,
          width: 200,
          height: 200,
          background: color,
          filter: 'blur(80px)',
          opacity: 0.1,
          pointerEvents: 'none'
        }} />

        <div style={{
          width: 64,
          height: 64,
          borderRadius: 20,
          background: `${color}15`,
          border: `1px solid ${color}33`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 24,
          boxShadow: `0 0 20px ${color}20`,
          position: 'relative',
          zIndex: 1
        }}>
          <Icon size={32} color={color} />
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
          marginBottom: 36, 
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
              height: 52,
              borderRadius: 16,
              fontWeight: 700, 
              fontSize: 14,
              border: '1px solid var(--border-subtle)'
            }}
          >
            {cancelText}
          </button>
          <button
            onClick={onConfirm}
            style={{ 
              flex: 1, 
              height: 52,
              borderRadius: 16,
              fontWeight: 800, 
              fontSize: 14,
              backgroundColor: variant === 'ghost' ? 'transparent' : color,
              color: variant === 'ghost' ? color : (variant === 'primary' ? 'black' : 'white'),
              border: variant === 'ghost' ? `1px solid ${color}` : 'none',
              cursor: 'pointer',
              transition: 'all 0.2s'
            }}
          >
            {confirmText}
          </button>
        </div>
      </div>

      <style dangerouslySetInnerHTML={{__html: `
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes slideUp {
          from { opacity: 0; transform: translateY(30px) scale(0.95); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}} />
    </div>
  );
}
