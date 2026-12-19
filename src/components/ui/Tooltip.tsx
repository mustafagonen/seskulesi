'use client';

import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';

interface TooltipProps {
  content: string | React.ReactNode;
  children: React.ReactNode;
  position?: 'top' | 'bottom' | 'left' | 'right';
  delay?: number;
  style?: React.CSSProperties;
}

export default function Tooltip({ 
  content, 
  children, 
  position = 'top', 
  delay = 200,
  style
}: TooltipProps) {
  const [isVisible, setIsVisible] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0 });
  const [mounted, setMounted] = useState(false);
  const triggerRef = useRef<HTMLDivElement>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setMounted(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const updateCoords = () => {
    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      let top = 0;
      let left = 0;

      if (position === 'top') {
        top = rect.top + window.scrollY - 30; // approx height
        left = rect.left + rect.width / 2;
      } else if (position === 'bottom') {
        top = rect.bottom + window.scrollY + 8;
        left = rect.left + rect.width / 2;
      } else if (position === 'left') {
        top = rect.top + rect.height / 2 + window.scrollY;
        left = rect.left - 8;
      } else if (position === 'right') {
        top = rect.top + rect.height / 2 + window.scrollY;
        left = rect.right + 8;
      }

      setCoords({ top, left });
    }
  };

  const handleMouseEnter = () => {
    updateCoords();
    timeoutRef.current = setTimeout(() => {
      setIsVisible(true);
    }, delay);
  };

  const handleMouseLeave = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    setIsVisible(false);
  };

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  const getMotionProps = () => {
    if (position === 'bottom') return { initial: { opacity: 0, y: -5 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -5 } };
    if (position === 'left') return { initial: { opacity: 0, x: 5 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: 5 } };
    if (position === 'right') return { initial: { opacity: 0, x: -5 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -5 } };
    return { initial: { opacity: 0, y: 5 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: 5 } };
  };

  const getArrowStyles = (): React.CSSProperties => {
    const base: React.CSSProperties = {
      position: 'absolute',
      width: '6px',
      height: '6px',
      backgroundColor: '#0c0a09',
      transform: 'rotate(45deg)',
      zIndex: -1,
      border: '1px solid rgba(255,255,255,0.08)',
    };
    if (position === 'bottom') return { ...base, top: -3, left: 'calc(50% - 3px)', borderBottom: 'none', borderRight: 'none' };
    if (position === 'left') return { ...base, right: -3, top: 'calc(50% - 3px)', borderBottom: 'none', borderLeft: 'none' };
    if (position === 'right') return { ...base, left: -3, top: 'calc(50% - 3px)', borderTop: 'none', borderRight: 'none' };
    return { ...base, bottom: -3, left: 'calc(50% - 3px)', borderTop: 'none', borderLeft: 'none' };
  };

  return (
    <div 
      ref={triggerRef}
      className="inline-flex items-center justify-center"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      style={style}
    >
      {children}
      
      {mounted && createPortal(
        <AnimatePresence>
          {isVisible && (
            <motion.div
              {...getMotionProps()}
              transition={{ duration: 0.15 }}
              style={{
                position: 'fixed',
                top: coords.top,
                left: coords.left,
                zIndex: 99999,
                pointerEvents: 'none',
                transform: position === 'top' || position === 'bottom' ? 'translateX(-50%)' : 'translateY(-50%)',
              }}
            >
              <div
                style={{
                  backgroundColor: '#0c0a09',
                  color: '#ffffff',
                  padding: '6px 12px',
                  borderRadius: '8px',
                  fontSize: '11px',
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                  boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.5)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  letterSpacing: '0.02em',
                  fontFamily: 'Outfit, sans-serif',
                  position: 'relative'
                }}
              >
                {content}
                <div style={getArrowStyles()} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </div>
  );
}
