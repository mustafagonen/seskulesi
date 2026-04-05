'use client';

import React, { useMemo } from 'react';

interface KuleliWaveSilhouetteProps {
  color?: string;
  shadowColor?: string;
  height?: string;
  opacityMultiplier?: number;
}

export function KuleliWaveSilhouette({ 
  color = 'var(--accent-primary)',
  shadowColor = 'rgba(245, 158, 11, 0.25)',
  height = '280px',
  opacityMultiplier = 1
}: KuleliWaveSilhouetteProps) {
  // Precision mapping for Kuleli Military High School silhouette
  // Refinement: Wider spacing (yayvan) and better visibility
  const barCount = 160; 
  
  const bars = useMemo(() => {
    return Array.from({ length: barCount }, (_, i) => {
      const x = i / (barCount - 1);
      let heightPercent = 10; // Ground floor

      // LEFT TOWER (Center around 0.12 - Move further left for "yayvan")
      if (x > 0.05 && x < 0.22) {
        const dist = Math.abs(x - 0.12);
        if (dist < 0.05) {
          heightPercent = 42; // Square body
          if (dist < 0.018) {
             // The spire peak
             heightPercent = 45 + (0.018 - dist) * 2200; 
          }
        } else if (dist < 0.07) {
          heightPercent = 10 + (0.07 - dist) * 450;
        }
      }
      // RIGHT TOWER (Center around 0.88 - Move further right)
      else if (x > 0.78 && x < 0.95) {
        const dist = Math.abs(x - 0.88);
        if (dist < 0.05) {
          heightPercent = 42;
          if (dist < 0.018) {
             heightPercent = 45 + (0.018 - dist) * 2200; 
          }
        } else if (dist < 0.07) {
          heightPercent = 10 + (0.07 - dist) * 450;
        }
      }
      // MAIN FACADE (Centered building)
      else if (x >= 0.22 && x <= 0.78) {
        heightPercent = 20; 
        
        const centerDist = Math.abs(x - 0.5);
        if (centerDist < 0.06) {
          heightPercent = 28;
          if (centerDist < 0.008) {
            heightPercent = 38; 
          }
        }
      }

      const finalHeight = Math.max(8, heightPercent) + Math.sin(i * 0.8) * 1.5;
      
      return {
        height: finalHeight,
        // Increased visibility as requested
        opacity: (0.04 + (finalHeight / 100) * 0.1) * opacityMultiplier, 
      };
    });
  }, [opacityMultiplier]);

  return (
    <div
      aria-hidden="true"
      className="absolute bottom-0 left-0 w-full flex items-end justify-center gap-[1px] pointer-events-none"
      style={{
        height,
        zIndex: 0,
        maskImage: 'linear-gradient(to top, black 20%, transparent 100%)',
        WebkitMaskImage: 'linear-gradient(to top, black 20%, transparent 100%)',
      }}
    >
      {bars.map((bar, i) => (
        <div
          key={i}
          className="kuleli-wave-bar"
          style={{
            flex: '1',
            maxWidth: '3px', // Thicker bars for more visibility
            height: `${bar.height}%`,
            background: color,
            opacity: bar.opacity,
            borderRadius: '1px 1px 0 0',
            // Soft neon glow for better visibility
            boxShadow: bar.height > 60 ? `0 0 10px ${shadowColor}` : 'none',
            // Steady elegant flicker
            animation: `neonFlicker ${3 + Math.sin(i) * 1.5}s ease-in-out infinite`,
            animationDelay: `${i * 0.02}s`,
            '--custom-base-opacity': bar.opacity,
          } as React.CSSProperties}
        />
      ))}
      <style jsx>{`
        @keyframes neonFlicker {
          0%, 100% { opacity: var(--custom-base-opacity); }
          50% { opacity: calc(var(--custom-base-opacity) * 1.6); }
        }
      `}</style>
    </div>
  );
}
