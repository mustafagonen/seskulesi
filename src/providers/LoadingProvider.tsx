'use client';

import React, { createContext, useContext, useState, useMemo, useCallback } from 'react';
import { LoadingScreen } from '@/components/ui/LoadingScreen';

interface LoadingContextType {
  showLoading: (message?: string) => void;
  hideLoading: () => void;
  isLoading: boolean;
}

const LoadingContext = createContext<LoadingContextType | undefined>(undefined);

export function LoadingProvider({ children }: { children: React.ReactNode }) {
  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState('Yükleniyor...');

  const showLoading = useCallback((msg?: string) => {
    if (msg) setMessage(msg);
    setIsLoading(true);
  }, []);

  const hideLoading = useCallback(() => {
    setIsLoading(false);
  }, []);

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
