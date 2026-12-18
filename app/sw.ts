import { defaultCache } from '@serwist/turbopack/worker';
import { NetworkOnly, Serwist, type PrecacheEntry, type RuntimeCaching, type SerwistGlobalConfig } from 'serwist';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

interface SWPushEvent extends Event {
  waitUntil: (f: Promise<unknown>) => void;
  data: {
    json: () => {
      title?: string;
      body?: string;
      icon?: string;
      badge?: string;
      url?: string;
      tag?: string;
      data?: Record<string, unknown>;
    };
    text: () => string;
  } | null;
}

interface SWNotificationEvent extends Event {
  waitUntil: (f: Promise<unknown>) => void;
  notification: Notification & { data?: Record<string, unknown> };
}

interface SWClient {
  url: string;
  focus: () => Promise<unknown>;
  navigate?: (url: string) => Promise<unknown>;
}

interface SWClients {
  matchAll: (options?: { type?: 'window' | 'worker' | 'sharedworker' | 'all'; includeUncontrolled?: boolean }) => Promise<SWClient[]>;
  openWindow: (url: string) => Promise<unknown>;
}

interface SWRegistration {
  showNotification: (title: string, options?: NotificationOptions & { vibrate?: number[]; renotify?: boolean }) => Promise<void>;
}

interface SWScope extends EventTarget {
  __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  registration: SWRegistration;
  clients: SWClients;
  location: Location;
}

const sw = self as unknown as SWScope;

const erpNetworkOnlyRoutes: RuntimeCaching[] = [
  {
    matcher: ({ url: { pathname }, sameOrigin }) =>
      sameOrigin &&
      (pathname.startsWith('/api/auth/') ||
        pathname.startsWith('/api/push/') ||
        pathname.startsWith('/api/cron/') ||
        pathname.startsWith('/api/seed/') ||
        pathname.startsWith('/serwist/')),
    handler: new NetworkOnly({ networkTimeoutSeconds: 10 }),
  },
];

const serwist = new Serwist({
  precacheEntries: sw.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [...erpNetworkOnlyRoutes, ...defaultCache],
  fallbacks: {
    entries: [
      {
        url: '/~offline',
        matcher({ request }) {
          return request.destination === 'document';
        },
      },
    ],
  },
});

serwist.addEventListeners();

sw.addEventListener('push', (event: Event) => {
  const pushEvent = event as unknown as SWPushEvent;
  if (!pushEvent.data) return;

  let payload: {
    title?: string;
    body?: string;
    icon?: string;
    badge?: string;
    url?: string;
    tag?: string;
    data?: Record<string, unknown>;
  } = {};

  try {
    payload = pushEvent.data.json();
  } catch {
    payload = { title: 'Prodexa ERP', body: pushEvent.data.text() };
  }

  const title = payload.title || 'Prodexa ERP';
  const options: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = {
    body: payload.body || '',
    icon: payload.icon || '/icons/icon-192x192.png',
    badge: payload.badge || '/icons/badge-72x72.png',
    tag: payload.tag || 'prodexa-notification',
    renotify: Boolean(payload.tag),
    vibrate: [100, 50, 100],
    data: {
      url: payload.url || '/dashboard',
      ...(payload.data || {}),
    },
  };

  pushEvent.waitUntil(sw.registration.showNotification(title, options));
});

sw.addEventListener('notificationclick', (event: Event) => {
  const notifEvent = event as unknown as SWNotificationEvent;
  notifEvent.notification.close();

  const rawUrl = typeof notifEvent.notification.data?.url === 'string'
    ? notifEvent.notification.data.url
    : '/dashboard';
  const targetUrl = new URL(rawUrl, sw.location.origin).href;

  notifEvent.waitUntil(
    sw.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      for (const client of clientList) {
        if (client.url.startsWith(sw.location.origin)) {
          await client.focus();
          if (client.navigate) {
            await client.navigate(targetUrl).catch(() => {});
          }
          return;
        }
      }
      return sw.clients.openWindow(targetUrl);
    })
  );
});
