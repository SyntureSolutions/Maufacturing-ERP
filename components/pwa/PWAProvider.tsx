'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { SerwistProvider } from '@serwist/turbopack/react';
import { WifiOff } from 'lucide-react';
import InstallPromptDialog from '@/components/pwa/InstallPromptDialog';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface PWAInstallContextValue {
  isClient: boolean;
  isStandalone: boolean;
  isIOS: boolean;
  canPromptInstall: boolean;
  triggerInstallPrompt: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
}

const PWAInstallContext = createContext<PWAInstallContextValue>({
  isClient: false,
  isStandalone: false,
  isIOS: false,
  canPromptInstall: false,
  triggerInstallPrompt: async () => 'unavailable',
});

export function usePWAInstall() {
  return useContext(PWAInstallContext);
}

const subscribeNoop = () => () => {};

export default function PWAProvider({ children }: { children: ReactNode }) {
  const isClient = useSyncExternalStore(subscribeNoop, () => true, () => false);
  const [isOffline, setIsOffline] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  const isStandalone =
    installed ||
    (isClient &&
      (window.matchMedia('(display-mode: standalone)').matches ||
        Boolean((window.navigator as { standalone?: boolean }).standalone)));

  const isIOS =
    isClient &&
    /iPad|iPhone|iPod/.test(navigator.userAgent) &&
    !(window as unknown as { MSStream?: unknown }).MSStream;

  useEffect(() => {
    const syncStatus = () => setIsOffline(!navigator.onLine);
    syncStatus();

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setDeferredPrompt(null);
      setInstalled(true);
    };

    window.addEventListener('online', syncStatus);
    window.addEventListener('offline', syncStatus);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);

    return () => {
      window.removeEventListener('online', syncStatus);
      window.removeEventListener('offline', syncStatus);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const triggerInstallPrompt = useCallback(async () => {
    if (!deferredPrompt) return 'unavailable' as const;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setDeferredPrompt(null);
      setInstalled(true);
    }
    return choice.outcome;
  }, [deferredPrompt]);

  const installCtx = useMemo<PWAInstallContextValue>(
    () => ({
      isClient,
      isStandalone,
      isIOS,
      canPromptInstall: Boolean(deferredPrompt),
      triggerInstallPrompt,
    }),
    [isClient, isStandalone, isIOS, deferredPrompt, triggerInstallPrompt]
  );

  return (
    <SerwistProvider swUrl="/serwist/sw.js" cacheOnNavigation reloadOnOnline={false}>
      <PWAInstallContext.Provider value={installCtx}>
        {isOffline && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-[70px] md:bottom-3 right-3 left-3 md:left-auto z-[90] flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-950 shadow-md"
          >
            <WifiOff className="h-4 w-4 text-amber-700 shrink-0" />
            <span>Offline mode — showing cached screens. Changes require connectivity.</span>
          </div>
        )}
        <InstallPromptDialog />
        {children}
      </PWAInstallContext.Provider>
    </SerwistProvider>
  );
}
