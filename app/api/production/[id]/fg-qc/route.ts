import { NextRequest, NextResponse } from 'next/server';
import dbConnect from '@/lib/mongodb';
import { verifyAuth } from '@/lib/auth';
import { recordOutputToProduction } from '@/lib/productionOutput';
import { statusOf } from '@/lib/httpError';

// Quality-inspector endpoint retained for backward compatibility; shares domain logic with Output to Production.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await verifyAuth(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!['ADMIN', 'QUALITY_INSPECTOR'].includes(user.role)) {
      return NextResponse.json(
        { error: 'Only a quality inspector can sign off finished goods.' },
        { status: 403 }
      );
    }

    const { id } = await params;
    const b = await req.json();
    const signature = String(b.signature || '').trim();
    if (!signature) {
      return NextResponse.json(
        { error: 'Inspector digital signature (typed name) is required.' },
        { status: 400 }
      );
    }

    await dbConnect();
    const result = await recordOutputToProduction(
      {
        workOrderId: id,
        approvedQty: Number(b.approvedQty) || 0,
        scrapQty: Number(b.scrapQty) || 0,
        reason: b.reason,
        signature,
        checks: b.checks,
        actionLabel: 'Final FG QC',
      },
      { id: user.id, name: user.name, role: user.role }
    );

    return NextResponse.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to record finished goods QC.';
    return NextResponse.json({ error: message }, { status: statusOf(err) });
  }
}
