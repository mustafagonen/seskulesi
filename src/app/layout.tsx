import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ThemeProvider } from '@/providers/ThemeProvider';
import { AuthProvider } from '@/providers/AuthProvider';
import { LoadingProvider } from '@/providers/LoadingProvider';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { Toaster } from 'sonner';

export const metadata: Metadata = {
  title: 'Ses Kulesi | Oyun İçin Kesintisiz Sesli Sohbet',
  description:
    'Oyuncular için tasarlanmış Türkiye\'nin en kaliteli ve hızlı sesli sohbet platformu. Oyunda konuş, odanı hemen oluştur ve gürültü bastırma ile net iletişimin keyfini çıkar.',
  keywords: [
    'sesli sohbet', 
    'oyun için sesli sohbet', 
    'oyunda konuş', 
    'oyuncu sesli sohbet', 
    'oyun sohbet odası', 
    'voice chat', 
    'Türkiye', 
    'ses kulesi', 
    'discord alternatifi',
    'kesintisiz sesli sohbet'
  ],
  authors: [{ name: 'Ses Kulesi' }],
  creator: 'Ses Kulesi',
  metadataBase: new URL('https://seskulesi.netlify.app'),
  openGraph: {
    type: 'website',
    locale: 'tr_TR',
    url: 'https://seskulesi.netlify.app',
    title: 'Ses Kulesi | Oyun İçin Kesintisiz Sesli Sohbet',
    description: 'Oyuncular için tasarlanmış, gürültü engellemeli ve hızlı sesli sohbet platformu. Hemen ücretsiz dene.',
    siteName: 'Ses Kulesi',
  },
  manifest: '/manifest.json',
  // Next.js App Router automatically uses /app/icon.svg and /app/apple-icon.tsx so icons object is removed.
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="tr" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* Font CSS'i erken ön-yükle: globals.css indirilmeden paralel başlar (App Router kök layout'u — tüm sayfalar için geçerli) */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="preload"
          as="style"
          href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700;800;900&family=Inter:wght@300;400;500;600;700&display=swap"
        />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700;800;900&family=Inter:wght@300;400;500;600;700&display=swap"
        />
      </head>
      <body suppressHydrationWarning>
        <ThemeProvider>
          <AuthProvider>
            <LoadingProvider>
              {children}
            </LoadingProvider>
            <Toaster
              position="top-right"
              theme="dark"
              closeButton
              offset={16}
              toastOptions={{ duration: 3200 }}
            />
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
