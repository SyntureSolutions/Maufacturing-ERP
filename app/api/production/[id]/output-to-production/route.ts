import { NextRequest, NextResponse } from 'next/server';
import dbConnect from '@/lib/mongodb';
import { verifyAuth } from '@/lib/auth';
import { getOutputToProductionView, recordOutputToProduction } from '@/lib/productionOutput';
import { statusOf } from '@/lib/httpError';

const OUTPUT_ROLES = ['ADMIN', 'MANAGER', 'PRODUCTION_MANAGER', 'QUALITY_INSPECTOR', 'STAFF'];

type Ctx = { params: Promise<{ id: string }> };

// GET: Full Output to Production view (ready/pending units, approved/scrapped quantities, created FG/SFG batches, BOM scrap & by-products)
export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const user = await verifyAuth(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const { id } = await params;
    await dbConnect();
    return NextResponse.json(await getOutputToProductionView(id));
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load Output to Production details.';
    return NextResponse.json({ error: msg }, { status: statusOf(err) });
  }
}

// POST: Record Output to Production after stage processing (moves WIP to FG/SFG store & books scrap/costing)
export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const user = await verifyAuth(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!OUTPUT_ROLES.includes(user.role)) {
      return NextResponse.json({ error: 'Your role cannot record Output to Production.' }, { status: 403 });
    }

    const { id } = await params;
    const b = await req.json();
    const signature = String(b.signature || b.recordedBy || user.name || '').trim();

    await dbConnect();
    const result = await recordOutputToProduction(
      {
        workOrderId: id,
        approvedQty: Number(b.approvedQty) || 0,
        scrapQty: Number(b.scrapQty) || 0,
        reason: b.reason,
        signature,
        checks: b.checks,
        actionLabel: 'Output to Production',
      },
      { id: user.id, name: user.name, role: user.role }
    );

    const view = await getOutputToProductionView(id);
    return NextResponse.json({ ...result, outputView: view });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to record Output to Production.';
    return NextResponse.json({ error: msg }, { status: statusOf(err) });
  }
}
