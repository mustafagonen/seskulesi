import type { Metadata } from 'next';
import { TowerProvider } from '@/providers/TowerProvider';
import { AppLayoutClient } from '@/components/layout/AppLayoutClient';
import { VoiceProvider } from '@/providers/VoiceProvider';
import { MusicProvider } from '@/providers/MusicProvider';

export const metadata: Metadata = {
  title: 'Ses Kulesi',
};

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <TowerProvider>
      <VoiceProvider>
        <MusicProvider>
          <AppLayoutClient>{children}</AppLayoutClient>
        </MusicProvider>
      </VoiceProvider>
    </TowerProvider>
  );
}
