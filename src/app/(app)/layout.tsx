import type { Metadata } from 'next';
import { TowerProvider } from '@/providers/TowerProvider';
import { AppLayoutClient } from '@/components/layout/AppLayoutClient';

export const metadata: Metadata = {
  title: 'Lobiye Giriş — Ses Kulesi',
};

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <TowerProvider>
      <AppLayoutClient>{children}</AppLayoutClient>
    </TowerProvider>
  );
}
