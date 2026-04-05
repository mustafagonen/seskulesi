'use client';

// Pre-computed deterministic values to avoid hydration mismatch (Math.random()
// produces different results on server vs client).
const WAVE_BARS = [
  { height: 28, duration: 1.4, delay: 0.3 },
  { height: 42, duration: 0.9, delay: 1.1 },
  { height: 18, duration: 1.7, delay: 0.6 },
  { height: 35, duration: 1.2, delay: 0.0 },
  { height: 50, duration: 0.8, delay: 0.9 },
  { height: 22, duration: 1.5, delay: 1.4 },
  { height: 38, duration: 1.0, delay: 0.2 },
  { height: 14, duration: 1.9, delay: 0.7 },
  { height: 45, duration: 0.8, delay: 1.0 },
  { height: 30, duration: 1.3, delay: 0.4 },
  { height: 12, duration: 1.6, delay: 1.3 },
  { height: 48, duration: 0.9, delay: 0.1 },
  { height: 25, duration: 1.1, delay: 0.8 },
  { height: 40, duration: 1.4, delay: 1.2 },
  { height: 16, duration: 1.8, delay: 0.5 },
  { height: 44, duration: 0.8, delay: 0.3 },
  { height: 20, duration: 1.5, delay: 1.0 },
  { height: 36, duration: 1.0, delay: 0.6 },
  { height: 10, duration: 2.0, delay: 1.5 },
  { height: 47, duration: 0.9, delay: 0.2 },
  { height: 32, duration: 1.2, delay: 0.9 },
  { height: 15, duration: 1.7, delay: 1.1 },
  { height: 43, duration: 0.8, delay: 0.4 },
  { height: 27, duration: 1.4, delay: 0.0 },
  { height: 50, duration: 1.0, delay: 0.7 },
  { height: 19, duration: 1.6, delay: 1.3 },
  { height: 37, duration: 0.9, delay: 0.5 },
  { height: 11, duration: 1.9, delay: 0.8 },
  { height: 46, duration: 0.8, delay: 1.2 },
  { height: 24, duration: 1.3, delay: 0.3 },
  { height: 41, duration: 1.1, delay: 1.4 },
  { height: 13, duration: 1.8, delay: 0.1 },
  { height: 49, duration: 0.9, delay: 0.6 },
  { height: 29, duration: 1.5, delay: 1.0 },
  { height: 17, duration: 1.6, delay: 0.4 },
  { height: 39, duration: 1.0, delay: 0.9 },
  { height: 23, duration: 1.2, delay: 1.5 },
  { height: 45, duration: 0.8, delay: 0.2 },
  { height: 31, duration: 1.4, delay: 0.7 },
  { height: 10, duration: 1.9, delay: 1.1 },
];

export function WaveVisualizer() {
  return (
    <div
      aria-hidden="true"
      className="flex items-end gap-[3px] h-16 opacity-60"
    >
      {WAVE_BARS.map((bar, i) => (
        <div
          key={i}
          className="wave-bar"
          style={{
            height: `${bar.height}px`,
            '--duration': `${bar.duration}s`,
            '--delay': `${bar.delay}s`,
          } as React.CSSProperties}
        />
      ))}
    </div>
  );
}
