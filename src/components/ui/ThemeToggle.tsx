'use client';

import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';
import { Sun, Moon } from 'lucide-react';
import { cn } from '@/lib/utils';
import Tooltip from '@/components/ui/Tooltip';

export function ThemeToggle({ className, style }: { className?: string, style?: React.CSSProperties }) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => { setMounted(true); }, []);

  if (!mounted) {
    return (
      <div
        className={cn('btn btn-icon btn-ghost skeleton', className)}
        style={{ ...style, height: 36 }}
      />
    );
  }

  const isDark = theme === 'dark';

  return (
    <Tooltip content={isDark ? 'Aydınlık moda geç' : 'Karanlık moda geç'} position="top" style={style}>
      <button
        onClick={() => setTheme(isDark ? 'light' : 'dark')}
        className={cn('btn btn-icon btn-ghost', className)}
        aria-label="Tema değiştir"
        style={{ width: '100%' }}
      >
        {isDark ? (
          <Sun size={16} color="#fbbf24" />
        ) : (
          <Moon size={16} color="#d97706" />
        )}
      </button>
    </Tooltip>
  );
}
