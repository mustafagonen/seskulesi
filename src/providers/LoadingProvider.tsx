'use client';

import React, { createContext, useContext, useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { LoadingScreen } from '@/components/ui/LoadingScreen';

export interface ShowLoadingOptions {
  /**
   * Sayfa yolu (pathname) değişir değişmez katmanı otomatik gizle.
   * Sabit süreli setTimeout'lara gerek kalmaz; geçiş biter bitmez kapanır.
   * Güvenlik için yol hiç değişmezse 1.5 sn sonra kendiliğinden kapanır.
   */
  hideOnRouteChange?: boolean;
}

interface LoadingContextType {
  showLoading: (message?: string, options?: ShowLoadingOptions) => void;
  hideLoading: () => void;
  isLoading: boolean;
}

const LoadingContext = createContext<LoadingContextType | undefined>(undefined);

/** Katman göz kırpması yapmasın diye en az bu kadar görünür kalır */
const MIN_VISIBLE_MS = 280;
/** hideOnRouteChange için emniyet süresi */
const ROUTE_FALLBACK_MS = 1500;

export function LoadingProvider({ children }: { children: React.ReactNode }) {
  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState('Yükleniyor...');
  const pathname = usePathname();

  const shownAtRef = useRef(0);
  const hideOnRouteRef = useRef(false);
  const routeAtShowRef = useRef<string | null>(null);
  const pendingHideRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fallbackRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = () => {
    if (pendingHideRef.current) { clearTimeout(pendingHideRef.current); pendingHideRef.current = null; }
    if (fallbackRef.current) { clearTimeout(fallbackRef.current); fallbackRef.current = null; }
  };

  const hideLoading = useCallback(() => {
    clearTimers();
    hideOnRouteRef.current = false;
    const elapsed = Date.now() - shownAtRef.current;
    if (elapsed >= MIN_VISIBLE_MS) {
      setIsLoading(false);
    } else {
      pendingHideRef.current = setTimeout(() => setIsLoading(false), MIN_VISIBLE_MS - elapsed);
    }
  }, []);

  const showLoading = useCallback((msg?: string, options?: ShowLoadingOptions) => {
    clearTimers();
    if (msg) setMessage(msg);
    shownAtRef.current = Date.now();
    hideOnRouteRef.current = !!options?.hideOnRouteChange;
    routeAtShowRef.current = typeof window !== 'undefined' ? window.location.pathname : null;
    setIsLoading(true);
    if (options?.hideOnRouteChange) {
      fallbackRef.current = setTimeout(() => {
        if (hideOnRouteRef.current) hideLoading();
      }, ROUTE_FALLBACK_MS);
    }
  }, [hideLoading]);

  // Yol değişince, "hideOnRouteChange" ile açılmış katmanı kapat.
  // Not: yeni sayfa kendi showLoading'ini çağırdıysa ref sıfırlanmış olur
  // ve katman kesintisiz şekilde yeni mesajla görünmeye devam eder.
  useEffect(() => {
    if (!hideOnRouteRef.current) return;
    if (routeAtShowRef.current !== null && routeAtShowRef.current === pathname) return;
    // Yeni sayfanın kendi showLoading çağrısı (varsa) önce işlensin diye bir tick bekle
    const t = setTimeout(() => { if (hideOnRouteRef.current) hideLoading(); }, 0);
    return () => clearTimeout(t);
  }, [pathname, hideLoading]);

  const value = useMemo(() => ({
    showLoading,
    hideLoading,
    isLoading
  }), [isLoading, showLoading, hideLoading]);

  return (
    <LoadingContext.Provider value={value}>
      {children}
      <LoadingScreen isVisible={isLoading} message={message} />
    </LoadingContext.Provider>
  );
}

export function useLoading() {
  const context = useContext(LoadingContext);
  if (context === undefined) {
    throw new Error('useLoading must be used within a LoadingProvider');
  }
  return context;
}
