import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import dbConnect from '@/lib/mongodb';
import { verifyAuth } from '@/lib/auth';
import PushSubscriptionModel from '@/models/PushSubscription';
import { getVapidPublicKey, isPushConfigured } from '@/lib/webpush';

const SubscriptionSchema = z.object({
  endpoint: z.string().url(),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

export async function GET(req: NextRequest) {
  try {
    const user = await verifyAuth(req);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await dbConnect();
    const userId = String(user.id || user.email);
    const endpoint = req.nextUrl.searchParams.get('endpoint');

    const count = await PushSubscriptionModel.countDocuments({ userId });
    const subscribed = endpoint
      ? Boolean(await PushSubscriptionModel.exists({ userId, endpoint }))
      : count > 0;

    return NextResponse.json({
      configured: isPushConfigured(),
      publicKey: getVapidPublicKey(),
      subscribed,
      count,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to read push status';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await verifyAuth(req);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const parsed = SubscriptionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid push subscription payload', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    await dbConnect();
    const userId = String(user.id || user.email);

    await PushSubscriptionModel.findOneAndUpdate(
      { endpoint: parsed.data.endpoint },
      {
        $set: {
          userId,
          email: String(user.email || ''),
          role: String(user.role || 'VIEWER'),
          endpoint: parsed.data.endpoint,
          expirationTime: parsed.data.expirationTime ?? null,
          keys: parsed.data.keys,
          userAgent: req.headers.get('user-agent') || undefined,
          lastUsedAt: new Date(),
        },
      },
      { upsert: true, returnDocument: 'after' }
    );

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to save subscription';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await verifyAuth(req);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await dbConnect();
    const userId = String(user.id || user.email);

    let endpoint = req.nextUrl.searchParams.get('endpoint') || undefined;
    if (!endpoint) {
      const body = await req.json().catch(() => null);
      if (body && typeof body.endpoint === 'string') {
        endpoint = body.endpoint;
      }
    }

    if (endpoint) {
      await PushSubscriptionModel.deleteOne({ userId, endpoint });
    } else {
      await PushSubscriptionModel.deleteMany({ userId });
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to remove subscription';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
