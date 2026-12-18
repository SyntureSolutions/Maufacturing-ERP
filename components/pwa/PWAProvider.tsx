'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { SerwistProvider } from '@serwist/turbopack/react';
import { WifiOff } from 'lucide-react';

export default function PWAProvider({ children }: { children: ReactNode }) {
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    const syncStatus = () => setIsOffline(!navigator.onLine);
    syncStatus();
    window.addEventListener('online', syncStatus);
    window.addEventListener('offline', syncStatus);
    return () => {
      window.removeEventListener('online', syncStatus);
      window.removeEventListener('offline', syncStatus);
    };
  }, []);

  return (
    <SerwistProvider swUrl="/serwist/sw.js" cacheOnNavigation reloadOnOnline={false}>
      {isOffline && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-3 right-3 z-[90] flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-950 shadow-md"
        >
          <WifiOff className="h-4 w-4 text-amber-700 shrink-0" />
          <span>Offline mode — showing cached screens. Changes require connectivity.</span>
        </div>
      )}
      {children}
    </SerwistProvider>
  );
}
