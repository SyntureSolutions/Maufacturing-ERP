import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { startDb, stopDb, call, state, asAdmin, asRole } from './harness';
import PushSubscriptionModel from '@/models/PushSubscription';

const { sendNotificationMock, setVapidDetailsMock } = vi.hoisted(() => ({
  sendNotificationMock: vi.fn(),
  setVapidDetailsMock: vi.fn(),
}));

vi.mock('web-push', () => ({
  default: {
    sendNotification: sendNotificationMock,
    setVapidDetails: setVapidDetailsMock,
  },
  sendNotification: sendNotificationMock,
  setVapidDetails: setVapidDetailsMock,
}));

describe('Web Push subscription and delivery APIs', () => {
  beforeAll(async () => {
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'test-vapid-public-key';
    process.env.VAPID_PRIVATE_KEY = 'test-vapid-private-key';
    process.env.VAPID_SUBJECT = 'mailto:test@prodexa.local';
    await startDb();
  });

  afterAll(stopDb);

  beforeEach(async () => {
    asAdmin();
    sendNotificationMock.mockReset();
    sendNotificationMock.mockResolvedValue({ statusCode: 201 });
    await PushSubscriptionModel.deleteMany({});
  });

  it('rejects unauthenticated requests with 401', async () => {
    const subRoute = await import('@/app/api/push/subscribe/route');
    const sendRoute = await import('@/app/api/push/send/route');
    state.user = null;

    expect((await call(subRoute.GET, 'GET')).status).toBe(401);
    expect((await call(subRoute.POST, 'POST', {})).status).toBe(401);
    expect((await call(subRoute.DELETE, 'DELETE', {})).status).toBe(401);
    expect((await call(sendRoute.POST, 'POST', { body: 'hi' })).status).toBe(401);
  });

  it('subscribes, checks status, sends push, and unsubscribes', async () => {
    const subRoute = await import('@/app/api/push/subscribe/route');
    const sendRoute = await import('@/app/api/push/send/route');

    const endpoint = 'https://push.example.com/sub/12345';
    const subRes = await call(subRoute.POST, 'POST', {
      endpoint,
      keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
    });
    expect(subRes.status).toBe(200);
    expect(subRes.json.success).toBe(true);

    const statusRes = await call(subRoute.GET, 'GET', undefined, undefined, `?endpoint=${encodeURIComponent(endpoint)}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.json.subscribed).toBe(true);
    expect(statusRes.json.count).toBe(1);

    const sendRes = await call(sendRoute.POST, 'POST', {
      title: 'PO Alert',
      body: 'PO-101 approved',
      url: '/dashboard/transactions/purchase-orders',
    });
    expect(sendRes.status).toBe(200);
    expect(sendRes.json.sent).toBe(1);
    expect(sendNotificationMock).toHaveBeenCalledTimes(1);

    const delRes = await call(subRoute.DELETE, 'DELETE', { endpoint });
    expect(delRes.status).toBe(200);
    expect(await PushSubscriptionModel.countDocuments({})).toBe(0);
  });

  it('rejects invalid payloads and restricts broadcasts to ADMIN/MANAGER', async () => {
    const subRoute = await import('@/app/api/push/subscribe/route');
    const sendRoute = await import('@/app/api/push/send/route');

    const badSub = await call(subRoute.POST, 'POST', { endpoint: 'not-a-url' });
    expect(badSub.status).toBe(400);

    asRole('VIEWER');
    const forbidden = await call(sendRoute.POST, 'POST', {
      body: 'Broadcast attempt',
      broadcast: true,
    });
    expect(forbidden.status).toBe(403);
  });

  it('prunes expired (410) push subscriptions automatically', async () => {
    const subRoute = await import('@/app/api/push/subscribe/route');
    const sendRoute = await import('@/app/api/push/send/route');

    await call(subRoute.POST, 'POST', {
      endpoint: 'https://push.example.com/sub/expired',
      keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
    });

    sendNotificationMock.mockRejectedValueOnce({ statusCode: 410 });

    const sendRes = await call(sendRoute.POST, 'POST', {
      body: 'Test expired cleanup',
    });
    expect(sendRes.status).toBe(200);
    expect(sendRes.json.pruned).toBe(1);
    expect(sendRes.json.failed).toBe(1);
    expect(await PushSubscriptionModel.countDocuments({})).toBe(0);
  });
});
