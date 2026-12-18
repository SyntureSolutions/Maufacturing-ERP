import { sendNotification, setVapidDetails } from 'web-push';
import dbConnect from '@/lib/mongodb';
import PushSubscriptionModel from '@/models/PushSubscription';

export interface WebPushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  icon?: string;
  badge?: string;
  data?: Record<string, unknown>;
}

export interface WebPushTarget {
  userId?: string;
  email?: string;
  roles?: string[];
  broadcast?: boolean;
}

export interface WebPushResult {
  configured: boolean;
  total: number;
  sent: number;
  failed: number;
  pruned: number;
}

let vapidInitialized = false;

export function getVapidPublicKey(): string {
  return process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || '';
}

export function isPushConfigured(): boolean {
  return Boolean(
    getVapidPublicKey() &&
      process.env.VAPID_PRIVATE_KEY?.trim()
  );
}

function ensureVapidConfigured(): boolean {
  if (!isPushConfigured()) return false;
  if (!vapidInitialized) {
    const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:admin@prodexa.local';
    setVapidDetails(
      subject,
      getVapidPublicKey(),
      process.env.VAPID_PRIVATE_KEY!.trim()
    );
    vapidInitialized = true;
  }
  return true;
}

/**
 * Sends a Web Push notification to matching subscribed devices and prunes expired endpoints (404/410).
 * Never throws on individual delivery failures so callers (e.g. ERP workflows) are not disrupted.
 */
export async function sendWebPush(
  target: WebPushTarget,
  payload: WebPushPayload
): Promise<WebPushResult> {
  if (!ensureVapidConfigured()) {
    return { configured: false, total: 0, sent: 0, failed: 0, pruned: 0 };
  }

  await dbConnect();

  const filter: Record<string, unknown> = {};
  if (target.userId) filter.userId = target.userId;
  else if (target.email) filter.email = target.email;
  else if (target.roles?.length) filter.role = { $in: target.roles };
  else if (!target.broadcast) {
    return { configured: true, total: 0, sent: 0, failed: 0, pruned: 0 };
  }

interface LeanPushSubscription {
  _id: unknown;
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
}

  const subscriptions = (await PushSubscriptionModel.find(filter).lean()) as unknown as LeanPushSubscription[];
  if (!subscriptions.length) {
    return { configured: true, total: 0, sent: 0, failed: 0, pruned: 0 };
  }

  const serializedPayload = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || '/dashboard',
    tag: payload.tag || 'prodexa-notification',
    icon: payload.icon || '/icons/icon-192x192.png',
    badge: payload.badge || '/icons/badge-72x72.png',
    data: payload.data,
  });

  let sent = 0;
  let failed = 0;
  const expiredIds: unknown[] = [];
  const succeededIds: unknown[] = [];

  await Promise.allSettled(
    subscriptions.map(async (sub) => {
      try {
        await sendNotification(
          {
            endpoint: sub.endpoint,
            expirationTime: sub.expirationTime ?? null,
            keys: {
              p256dh: sub.keys.p256dh,
              auth: sub.keys.auth,
            },
          },
          serializedPayload
        );
        sent += 1;
        succeededIds.push(sub._id);
      } catch (err: unknown) {
        failed += 1;
        const pushErr = err as { statusCode?: number; message?: string };
        const statusCode = pushErr?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          expiredIds.push(sub._id);
        } else {
          console.warn('Web push delivery error:', statusCode || pushErr?.message);
        }
      }
    })
  );

  if (expiredIds.length) {
    await PushSubscriptionModel.deleteMany({ _id: { $in: expiredIds } }).catch(() => {});
  }
  if (succeededIds.length) {
    await PushSubscriptionModel.updateMany(
      { _id: { $in: succeededIds } },
      { $set: { lastUsedAt: new Date() } }
    ).catch(() => {});
  }

  return {
    configured: true,
    total: subscriptions.length,
    sent,
    failed,
    pruned: expiredIds.length,
  };
}
