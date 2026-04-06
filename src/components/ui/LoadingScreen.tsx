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
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(12, 10, 9, 0.4)',
            backdropFilter: 'blur(8px) saturate(150%)',
          }}
        >
          {/* Glowing Background Pulse */}
          <motion.div
            animate={{
              scale: [1, 1.2, 1],
              opacity: [0.1, 0.2, 0.1],
            }}
            transition={{
              duration: 4,
              repeat: Infinity,
              ease: "easeInOut"
            }}
            style={{
              position: 'absolute',
              width: 400,
              height: 400,
              borderRadius: '50%',
              background: 'radial-gradient(circle, var(--accent-primary) 0%, transparent 70%)',
              filter: 'blur(60px)',
              pointerEvents: 'none',
              zIndex: -1
            }}
          />

          <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            
            {/* Visualizer Bars - Left Side */}
            <div style={{ 
              position: 'absolute', 
              left: -40, 
              bottom: 20, 
              display: 'flex', 
              alignItems: 'flex-end', 
              gap: 4,
              height: 40 
            }}>
              {[0.6, 1, 0.8, 1.2].map((delay, i) => (
                <motion.div
                  key={`left-${i}`}
                  animate={{ height: [8, 24, 12, 28, 8] }}
                  transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.1, ease: "easeInOut" }}
                  style={{
                    width: 3,
                    background: 'var(--accent-primary)',
                    borderRadius: 2,
                    opacity: 0.6
                  }}
                />
              ))}
            </div>

            {/* Kuleli Silhouette Miniature */}
            <motion.div
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ duration: 0.6, ease: "easeOut" }}
              style={{ filter: 'drop-shadow(0 0 15px var(--accent-primary-glow))' }}
            >
              <svg width="80" height="80" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
                <defs>
                   <linearGradient id="loadtowerGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#fcd34d" />
                    <stop offset="100%" stopColor="#92400e" />
                  </linearGradient>
                </defs>
                {/* Simplified Silhouette */}
                <rect x="22" y="12" width="20" height="44" rx="1.5" fill="url(#loadtowerGrad)" />
                <rect x="6" y="30" width="11" height="26" rx="1" fill="url(#loadtowerGrad)" opacity="0.6" />
                <rect x="47" y="30" width="11" height="26" rx="1" fill="url(#loadtowerGrad)" opacity="0.6" />
                {/* Window Glows */}
                <motion.rect 
                  animate={{ opacity: [0.4, 1, 0.4] }}
                  transition={{ duration: 2, repeat: Infinity }}
                  x="26" y="20" width="5" height="7" rx="1.5" fill="#fff8dc" 
                />
                <motion.rect 
                  animate={{ opacity: [0.4, 1, 0.4] }}
                  transition={{ duration: 2, repeat: Infinity, delay: 0.5 }}
                  x="33" y="20" width="5" height="7" rx="1.5" fill="#fff8dc" 
                />
              </svg>
            </motion.div>

            {/* Visualizer Bars - Right Side */}
            <div style={{ 
              position: 'absolute', 
              right: -40, 
              bottom: 20, 
              display: 'flex', 
              alignItems: 'flex-end', 
              gap: 4,
              height: 40 
            }}>
              {[1.2, 0.8, 1, 0.6].map((delay, i) => (
                <motion.div
                  key={`right-${i}`}
                  animate={{ height: [12, 28, 8, 24, 12] }}
                  transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.1, ease: "easeInOut" }}
                  style={{
                    width: 3,
                    background: 'var(--accent-primary)',
                    borderRadius: 2,
                    opacity: 0.6
                  }}
                />
              ))}
            </div>

            {/* Loading Message */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.3 }}
              style={{
                marginTop: 24,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 8
              }}
            >
              <h3 style={{ 
                fontFamily: 'Outfit, sans-serif', 
                fontSize: 16, 
                fontWeight: 800, 
                letterSpacing: '0.1em',
                color: 'var(--text-primary)',
                textTransform: 'uppercase'
              }}>
                {message}
              </h3>
              <div style={{ 
                width: 100, 
                height: 2, 
                background: 'rgba(255,255,255,0.1)', 
                borderRadius: 1,
                overflow: 'hidden',
                position: 'relative'
              }}>
                <motion.div
                  animate={{ left: ['-100%', '100%'] }}
                  transition={{ duration: 1.5, repeat: Infinity, ease: "linear" }}
                  style={{
                    position: 'absolute',
                    top: 0,
                    width: '30%',
                    height: '100%',
                    background: 'var(--accent-primary)',
                    boxShadow: '0 0 10px var(--accent-primary)'
                  }}
                />
              </div>
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
