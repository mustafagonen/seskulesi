'use client';

import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';
import { Sun, Moon } from 'lucide-react';
import { cn } from '@/lib/utils';
import Tooltip from '@/components/ui/Tooltip';
import { useSession } from 'next-auth/react';
import { updateUserSettings } from '@/lib/user';
import { toast } from 'sonner';
import type { UserSettings } from '@/types';

export function ThemeToggle({ className, style }: { className?: string, style?: React.CSSProperties }) {
  const { theme, setTheme } = useTheme();
  const { data: session, update } = useSession();
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setMounted(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  if (!mounted) {
    return (
      <div
        className={cn('btn btn-icon btn-ghost skeleton', className)}
        style={{ ...style, height: 36 }}
      />
    );
  }

  const isDark = theme === 'dark';

  const handleToggle = async () => {
    const newTheme = isDark ? 'light' : 'dark';
    setTheme(newTheme);

    // Oturum açıksa veritabanını ve session'ı da güncelle
    if (session?.user?.id) {
        try {
            const currentSettings = (session.user as { settings?: Partial<UserSettings> }).settings || {};
            const newSettings: Partial<UserSettings> = { ...currentSettings, theme: newTheme };
            
            await updateUserSettings(session.user.id, newSettings);
            await update({ settings: newSettings });
        } catch (error) {
            console.error('Tema kaydedilemedi:', error);
            // Hata sessizce konsola basılabilir, yerel tema zaten değişti
        }
    }
  };

  return (
    <Tooltip content={isDark ? 'Aydınlık moda geç' : 'Karanlık moda geç'} position="top" style={style}>
      <button
        onClick={handleToggle}
        className={cn('btn btn-icon btn-ghost', className)}
        aria-label="Tema değiştir"
        style={{ width: '100%', height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      >
        {isDark ? (
          <Sun size={16} color="#fbbf24" fill="rgba(251,191,36,0.2)" />
        ) : (
          <Moon size={16} color="#d97706" fill="rgba(217,119,6,0.2)" />
        )}
      </button>
    </Tooltip>
  );
}
