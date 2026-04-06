'use client';

import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, Check } from 'lucide-react';
import { cn } from '@/lib/utils';

interface SelectOption {
  value: string;
  label: string;
  icon?: React.ReactNode;
}

interface CustomSelectProps {
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  icon?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

export function CustomSelect({ 
  options, 
  value, 
  onChange, 
  placeholder = 'Seçiniz...', 
  label, 
  icon,
  className,
  style 
}: CustomSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  
  const selectedOption = options.find(opt => opt.value === value);

  // Close when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div 
      ref={containerRef} 
      className={cn('custom-select-container', className)} 
      style={{ position: 'relative', width: '100%', ...style }}
    >
      {label && (
        <label style={{ 
          display: 'flex', 
          alignItems: 'center', 
          gap: 8, 
          fontSize: 12, 
          fontWeight: 800, 
          color: 'var(--text-muted)', 
          marginBottom: 10, 
          textTransform: 'uppercase',
          letterSpacing: 0.5
        }}>
          {icon} {label}
        </label>
      )}
      
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={cn('input', isOpen && 'active')}
        style={{
          width: '100%',
          height: 52,
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) auto',
          alignItems: 'center',
          gap: 12,
          padding: '0 16px',
          borderRadius: 14,
          background: 'var(--bg-elevated)',
          border: isOpen ? '1px solid var(--accent-primary)' : '1px solid var(--border-subtle)',
          cursor: 'pointer',
          textAlign: 'left',
          transition: 'all 0.2s ease',
          fontSize: 14,
          color: selectedOption ? 'var(--text-primary)' : 'var(--text-muted)',
          minWidth: 0,
          overflow: 'hidden'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, overflow: 'hidden', flex: 1, minWidth: 0 }}>
          {selectedOption?.icon || icon}
          <span style={{ 
            textOverflow: 'ellipsis', 
            whiteSpace: 'nowrap', 
            overflow: 'hidden',
            fontWeight: selectedOption ? 600 : 400
          }}>
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </div>
        <motion.div
            animate={{ rotate: isOpen ? 180 : 0 }}
            transition={{ duration: 0.2 }}
        >
            <ChevronDown size={18} color="var(--text-muted)" />
        </motion.div>
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            style={{
              position: 'absolute',
              top: 'calc(100% + 8px)',
              left: 0,
              right: 0,
              zIndex: 1000,
              background: 'var(--bg-surface)',
              backdropFilter: 'blur(16px) saturate(180%)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 16,
              padding: 6,
              boxShadow: '0 20px 40px rgba(0,0,0,0.5)',
              maxHeight: 280,
              overflowY: 'auto'
            }}
            className="custom-scrollbar"
          >
            {options.length === 0 ? (
              <div style={{ padding: '12px 16px', color: 'var(--text-muted)', fontSize: 13, textAlign: 'center' }}>
                Kullanılabilir cihaz bulunamadı.
              </div>
            ) : (
              options.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => {
                    onChange(option.value);
                    setIsOpen(false);
                  }}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    borderRadius: 10,
                    border: 'none',
                    background: value === option.value ? 'var(--accent-primary-muted)' : 'transparent',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                    textAlign: 'left'
                  }}
                  className="select-option-item"
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, overflow: 'hidden', flex: 1, minWidth: 0 }}>
                    {option.icon}
                    <span style={{ 
                      fontSize: 13, 
                      fontWeight: value === option.value ? 700 : 500,
                      color: value === option.value ? 'var(--accent-primary)' : 'var(--text-primary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis'
                    }}>
                      {option.label}
                    </span>
                  </div>
                  {value === option.value && <Check size={14} color="var(--accent-primary)" />}
                </button>
              ))
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
