import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyAuth } from '@/lib/auth';
import { sendWebPush } from '@/lib/webpush';

const SendPushSchema = z.object({
  title: z.string().min(1).max(120).default('Prodexa ERP'),
  body: z.string().min(1).max(500),
  url: z.string().max(300).optional(),
  tag: z.string().max(80).optional(),
  roles: z.array(z.string()).optional(),
  email: z.string().email().optional(),
  broadcast: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await verifyAuth(req);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const raw = await req.json();
    const parsed = SendPushSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid notification payload', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { title, body, url, tag, roles, email, broadcast } = parsed.data;
    const isAdminOrManager = user.role === 'ADMIN' || user.role === 'MANAGER';

    if ((roles?.length || email || broadcast) && !isAdminOrManager) {
      return NextResponse.json(
        { error: 'Only ADMIN or MANAGER roles can send targeted or broadcast push notifications' },
        { status: 403 }
      );
    }

    const target = broadcast
      ? { broadcast: true }
      : roles?.length
        ? { roles }
        : email
          ? { email }
          : { userId: String(user.id || user.email) };

    const result = await sendWebPush(target, { title, body, url, tag });

    if (!result.configured) {
      return NextResponse.json(
        { error: 'VAPID keys are not configured on the server' },
        { status: 503 }
      );
    }

    return NextResponse.json({ success: true, ...result });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to send push notification';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
