'use client';

import { motion, AnimatePresence } from 'framer-motion';
import React from 'react';

interface LoadingScreenProps {
  isVisible: boolean;
  message?: string;
}

/**
 * Global yükleme katmanı.
 * Her şeyin üstünü hafifçe karartır; arka plan bulanık ve yarı saydam
 * görünmeye devam eder. Ortada kompakt, cam efektli bir kart bulunur.
 */
export function LoadingScreen({ isVisible, message = 'Yükleniyor...' }: LoadingScreenProps) {
  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          key="loading-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.18 } }}
          transition={{ duration: 0.16 }}
          className="loading-overlay"
          role="status"
          aria-live="polite"
          aria-label={message}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 6, transition: { duration: 0.16 } }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="loading-card"
          >
            {/* Dönen halka + kule simgesi */}
            <div className="loading-emblem">
              <motion.span
                className="loading-ring"
                animate={{ rotate: 360 }}
                transition={{ duration: 1.1, repeat: Infinity, ease: 'linear' }}
              />
              <span className="loading-tile">
                <svg width="22" height="22" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
                  <rect x="22" y="10" width="20" height="46" rx="3" fill="#fff" />
                  <rect x="6" y="30" width="11" height="26" rx="2" fill="#fff" opacity="0.72" />
                  <rect x="47" y="30" width="11" height="26" rx="2" fill="#fff" opacity="0.72" />
                  <motion.rect
                    animate={{ opacity: [0.35, 1, 0.35] }}
                    transition={{ duration: 1.4, repeat: Infinity }}
                    x="26" y="18" width="5" height="7" rx="1.5" fill="#d97706"
                  />
                  <motion.rect
                    animate={{ opacity: [0.35, 1, 0.35] }}
                    transition={{ duration: 1.4, repeat: Infinity, delay: 0.35 }}
                    x="33" y="18" width="5" height="7" rx="1.5" fill="#d97706"
                  />
                </svg>
              </span>
            </div>

            <div className="loading-text">
              <div className="loading-message">{message}</div>
              <div className="loading-bars" aria-hidden>
                {[0, 1, 2, 3, 4].map((i) => (
                  <motion.span
                    key={i}
                    animate={{ scaleY: [0.35, 1, 0.5, 0.9, 0.35] }}
                    transition={{ duration: 1.05, repeat: Infinity, delay: i * 0.1, ease: 'easeInOut' }}
                  />
                ))}
              </div>
            </div>

            {/* Kartın alt kenarında kayan ince ışık çizgisi */}
            <span className="loading-track" aria-hidden>
              <motion.span
                animate={{ x: ['-120%', '260%'] }}
                transition={{ duration: 1.3, repeat: Infinity, ease: 'easeInOut' }}
              />
            </span>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
