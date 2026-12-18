'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Bell, BellOff, BellRing, Download, Send, Smartphone } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const subscribeNoop = () => () => {};

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export default function PWAControls() {
  const isClient = useSyncExternalStore(subscribeNoop, () => true, () => false);
  const [openPanel, setOpenPanel] = useState<'push' | 'install' | null>(null);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  const [permissionOverride, setPermissionOverride] = useState<NotificationPermission | null>(null);
  const [subscription, setSubscription] = useState<PushSubscription | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const wrapRef = useRef<HTMLDivElement>(null);

  const isStandalone =
    installed ||
    (isClient &&
      (window.matchMedia('(display-mode: standalone)').matches ||
        Boolean((window.navigator as { standalone?: boolean }).standalone)));

  const isIOS =
    isClient &&
    /iPad|iPhone|iPod/.test(navigator.userAgent) &&
    !(window as unknown as { MSStream?: unknown }).MSStream;

  const pushSupported =
    isClient &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;

  const permission: NotificationPermission =
    permissionOverride ?? (pushSupported ? Notification.permission : 'default');

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setDeferredPrompt(null);
      setInstalled(true);
      setOpenPanel(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);

    if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) {
      navigator.serviceWorker.ready
        .then(reg => reg.pushManager.getSubscription())
        .then(sub => setSubscription(sub))
        .catch(() => {});
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpenPanel(null);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenPanel(null);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, []);

  const handleInstall = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setDeferredPrompt(null);
      }
      return;
    }
    setOpenPanel(p => (p === 'install' ? null : 'install'));
  };

  const subscribeToPush = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!publicKey) {
        setStatusMsg('Push notifications are not configured on this server.');
        return;
      }

      const perm = await Notification.requestPermission();
      setPermissionOverride(perm);
      if (perm !== 'granted') {
        setStatusMsg('Browser permission was not granted.');
        return;
      }

      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      const sub =
        existing ||
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        }));

      const res = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sub.toJSON()),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to save subscription');
      }

      setSubscription(sub);
      setStatusMsg('Push alerts enabled on this device.');
    } catch (err: unknown) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to enable push alerts.');
    } finally {
      setBusy(false);
    }
  };

  const unsubscribeFromPush = async () => {
    if (!subscription) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const endpoint = subscription.endpoint;
      await subscription.unsubscribe();
      await fetch('/api/push/subscribe', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint }),
      });
      setSubscription(null);
      setStatusMsg('Push alerts disabled on this device.');
    } catch (err: unknown) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to unsubscribe.');
    } finally {
      setBusy(false);
    }
  };

  const sendTestNotification = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Prodexa ERP',
          body: 'Push notifications are active for this device.',
          url: '/dashboard',
          tag: 'prodexa-test',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to send test alert');
      setStatusMsg(data.sent > 0 ? 'Test notification sent!' : 'No active subscription found on server.');
    } catch (err: unknown) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to send test notification.');
    } finally {
      setBusy(false);
    }
  };

  const showInstallBtn = !isStandalone && (Boolean(deferredPrompt) || isIOS);

  return (
    <div ref={wrapRef} className="relative flex items-center gap-1">
      {showInstallBtn && (
        <button
          type="button"
          className="px-iconbtn"
          onClick={handleInstall}
          title="Install Prodexa app"
          aria-label="Install Prodexa app"
        >
          <Download />
        </button>
      )}

      <button
        type="button"
        className="px-iconbtn relative"
        onClick={() => setOpenPanel(p => (p === 'push' ? null : 'push'))}
        title={subscription ? 'Push notifications enabled' : 'Push notifications'}
        aria-label="Push notifications"
        aria-expanded={openPanel === 'push'}
      >
        {subscription ? <BellRing /> : permission === 'denied' ? <BellOff /> : <Bell />}
        {subscription && (
          <span
            aria-hidden="true"
            className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-emerald-400 ring-1 ring-[#16243f]"
          />
        )}
      </button>

      {openPanel === 'install' && isIOS && !isStandalone && (
        <div className="px-drop" style={{ right: 0, width: 270, padding: 12 }}>
          <div className="flex items-center gap-2 font-semibold text-[#16243f] mb-1.5">
            <Smartphone className="h-4 w-4 text-[#1a86e8]" />
            <span>Install Prodexa on iOS</span>
          </div>
          <p className="text-xs text-[#66758a] leading-relaxed">
            Tap Safari&apos;s <strong>Share</strong> button and choose <strong>Add to Home Screen</strong> to install Prodexa as a standalone app.
          </p>
        </div>
      )}

      {openPanel === 'push' && (
        <div className="px-drop" style={{ right: 0, width: 280, padding: 12 }}>
          <div className="px-drop__head" style={{ padding: '0 0 6px' }}>Push Notifications</div>
          {!pushSupported ? (
            <p className="text-xs text-[#66758a]">
              Web Push is not supported in this browser{isIOS && !isStandalone ? ' until installed to Home Screen' : ''}.
            </p>
          ) : (
            <div className="space-y-2.5">
              <div className="text-xs text-[#66758a]">
                {subscription
                  ? 'Subscribed on this browser for ERP alerts.'
                  : permission === 'denied'
                    ? 'Notifications are blocked in your browser site settings.'
                    : 'Receive real-time alerts even when Prodexa is closed.'}
              </div>

              {subscription ? (
                <div className="flex flex-col gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={sendTestNotification}
                    className="px-drop__item"
                    style={{ background: 'var(--px-blue-soft)', color: 'var(--px-blue-dark)', fontWeight: 600 }}
                  >
                    <Send className="h-4 w-4" />
                    <span>{busy ? 'Sending...' : 'Send test alert'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={unsubscribeFromPush}
                    className="px-drop__item"
                  >
                    <BellOff className="h-4 w-4" />
                    <span>Disable on this device</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy || permission === 'denied'}
                  onClick={subscribeToPush}
                  className="px-drop__item"
                  style={{ background: 'var(--px-blue)', color: '#fff', fontWeight: 600, borderRadius: 6 }}
                >
                  <BellRing className="h-4 w-4" />
                  <span>{busy ? 'Enabling...' : 'Enable push alerts'}</span>
                </button>
              )}

              {statusMsg && (
                <p className="text-[11px] font-medium text-[#16243f] bg-[#eef2f7] rounded px-2 py-1.5">
                  {statusMsg}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
