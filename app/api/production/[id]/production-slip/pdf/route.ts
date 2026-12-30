import { NextRequest, NextResponse } from 'next/server';
import dbConnect from '@/lib/mongodb';
import { verifyAuth } from '@/lib/auth';
import { buildProductionSlipPdf, getProductionSlipData } from '@/lib/productionSlipPdf';
import { safeFileName } from '@/lib/documentPdf';

const ROLES = [
  'ADMIN',
  'MANAGER',
  'PRODUCTION_MANAGER',
  'SUPPLY_CHAIN_MANAGER',
  'STAFF',
  'QUALITY_INSPECTOR',
  'VIEWER',
];

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await verifyAuth(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!ROLES.includes(user.role)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const { id } = await context.params;
    await dbConnect();

    const data = await getProductionSlipData(id);
    if (!data) {
      return NextResponse.json({ error: 'Work order not found.' }, { status: 404 });
    }

    const pdf = await buildProductionSlipPdf(data);
    const isDownload = req.nextUrl.searchParams.get('download') === '1';
    const disposition = isDownload ? 'attachment' : 'inline';

    return new NextResponse(Buffer.from(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `${disposition}; filename="${safeFileName(`ProductionSlip_${data.voucherNo || data.woNumber}`)}"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to generate Production Slip PDF.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
