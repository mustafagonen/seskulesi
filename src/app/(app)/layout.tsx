import type { Metadata } from 'next';
import { Sidebar } from '@/components/layout/Sidebar';
import { TowerSidebar } from '@/components/layout/TowerSidebar';
import { TowerProvider } from '@/providers/TowerProvider';

export const metadata: Metadata = {
  title: 'Lobiye Giriş — Ses Kulesi',
};

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <TowerProvider>
      <div className="app-layout" style={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>
        <TowerSidebar />
        <Sidebar />
        <div className="main-content" style={{ flex: 1, overflow: 'hidden', position: 'relative' }}>
          {children}
        </div>
      </div>
    </TowerProvider>
  );
}
