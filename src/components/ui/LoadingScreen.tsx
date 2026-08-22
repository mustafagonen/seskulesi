'use client';

import { motion, AnimatePresence } from 'framer-motion';
import React from 'react';

interface LoadingScreenProps {
  isVisible: boolean;
  message?: string;
}

export function LoadingScreen({ isVisible, message = 'Yükleniyor...' }: LoadingScreenProps) {
  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(10, 8, 7, 0.82)',
            backdropFilter: 'blur(14px) saturate(140%)',
            WebkitBackdropFilter: 'blur(14px)',
          }}
        >
          {/* Organik Turuncu/Amber Sprey Ambiyans Işığı (Merkezde Dağınık Sis) */}
          <div
            style={{
              position: 'absolute',
              width: 320,
              height: 320,
              borderRadius: '50%',
              background: 'radial-gradient(circle, rgba(245, 158, 11, 0.22) 0%, rgba(245, 158, 11, 0.06) 50%, transparent 70%)',
              pointerEvents: 'none',
              zIndex: 0,
              filter: 'blur(10px)',
            }}
          />

          {/* Çerçevesiz, Doğal Yükleme Grubu */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            style={{
              position: 'relative',
              zIndex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '20px',
            }}
          >
            {/* Kuleli Silüeti (Amber Parıltılı) */}
            <motion.div
              animate={{
                scale: [1, 1.03, 1],
                filter: [
                  'drop-shadow(0 0 16px rgba(245, 158, 11, 0.45))',
                  'drop-shadow(0 0 26px rgba(245, 158, 11, 0.65))',
                  'drop-shadow(0 0 16px rgba(245, 158, 11, 0.45))',
                ],
              }}
              transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 16,
              }}
            >
              <svg width="74" height="74" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
                <defs>
                  <linearGradient id="loadtowerGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#fcd34d" />
                    <stop offset="100%" stopColor="#d97706" />
                  </linearGradient>
                </defs>
                {/* Silüet Gövdesi */}
                <rect x="22" y="12" width="20" height="44" rx="2" fill="url(#loadtowerGrad)" />
                <rect x="6" y="30" width="11" height="26" rx="1.5" fill="url(#loadtowerGrad)" opacity="0.7" />
                <rect x="47" y="30" width="11" height="26" rx="1.5" fill="url(#loadtowerGrad)" opacity="0.7" />
                {/* Pencere Işıkları */}
                <motion.rect 
                  animate={{ opacity: [0.4, 1, 0.4] }}
                  transition={{ duration: 1.8, repeat: Infinity }}
                  x="26" y="20" width="5" height="7" rx="1.5" fill="#fffbeb" 
                />
                <motion.rect 
                  animate={{ opacity: [0.4, 1, 0.4] }}
                  transition={{ duration: 1.8, repeat: Infinity, delay: 0.4 }}
                  x="33" y="20" width="5" height="7" rx="1.5" fill="#fffbeb" 
                />
              </svg>
            </motion.div>

            {/* Metin & Ses Dalgası Ekolayzır Çubukları (Tek Eksen, Tam Simetrik ve Ortalı) */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 14,
            }}>
              {/* Sol Ekolayzır Çubukları */}
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 3.5,
                height: 24,
                flexShrink: 0,
              }}>
                {[0.5, 0.8, 1.1, 0.7].map((delay, i) => (
                  <motion.div
                    key={`left-${i}`}
                    animate={{ height: [6, 20, 10, 24, 6] }}
                    transition={{ duration: 1.1, repeat: Infinity, delay: i * 0.12, ease: "easeInOut" }}
                    style={{
                      width: 3.5,
                      background: 'var(--accent-primary)',
                      borderRadius: 99,
                      boxShadow: '0 0 10px rgba(245, 158, 11, 0.7)',
                    }}
                  />
                ))}
              </div>

              {/* Ortalanmış Yükleme Metni */}
              <h3 style={{ 
                fontFamily: 'Outfit, sans-serif', 
                fontSize: '1.05rem', 
                fontWeight: 800, 
                letterSpacing: '0.08em',
                color: 'var(--text-primary)',
                textTransform: 'uppercase',
                margin: 0,
                textAlign: 'center',
                whiteSpace: 'nowrap',
                lineHeight: 1,
                textShadow: '0 2px 16px rgba(0,0,0,0.8), 0 0 20px rgba(245, 158, 11, 0.3)',
              }}>
                {message}
              </h3>

              {/* Sağ Ekolayzır Çubukları */}
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 3.5,
                height: 24,
                flexShrink: 0,
              }}>
                {[0.7, 1.1, 0.8, 0.5].map((delay, i) => (
                  <motion.div
                    key={`right-${i}`}
                    animate={{ height: [24, 10, 20, 6, 24] }}
                    transition={{ duration: 1.1, repeat: Infinity, delay: i * 0.12, ease: "easeInOut" }}
                    style={{
                      width: 3.5,
                      background: 'var(--accent-primary)',
                      borderRadius: 99,
                      boxShadow: '0 0 10px rgba(245, 158, 11, 0.7)',
                    }}
                  />
                ))}
              </div>
            </div>

            {/* Alt Taramalı Amber Çizgisi */}
            <div style={{ 
              width: 130, 
              height: 2.5, 
              background: 'rgba(255, 255, 255, 0.1)', 
              borderRadius: 99,
              overflow: 'hidden',
              position: 'relative',
              marginTop: 18,
            }}>
              <motion.div
                animate={{ left: ['-100%', '100%'] }}
                transition={{ duration: 1.4, repeat: Infinity, ease: "linear" }}
                style={{
                  position: 'absolute',
                  top: 0,
                  width: '45%',
                  height: '100%',
                  background: 'linear-gradient(90deg, transparent, var(--accent-primary), transparent)',
                  boxShadow: '0 0 10px var(--accent-primary)',
                }}
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
