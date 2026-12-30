import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import dbConnect from '@/lib/mongodb';
import WorkOrder from '@/models/WorkOrder';
import MaterialRequisition from '@/models/MaterialRequisition';
import Product from '@/models/Product';
import { verifyAuth } from '@/lib/auth';
import { assertPeriodOpen } from '@/lib/accounting';
import { createMrnForWorkOrder, releaseMrn, reserveMore, takeReservedStock } from '@/lib/mrn';
import { postMaterialIssue } from '@/lib/costing';
import { getInputToProductionView } from '@/lib/productionOutput';
import { statusOf } from '@/lib/httpError';

const ROLES = ['ADMIN', 'MANAGER', 'PRODUCTION_MANAGER', 'SUPPLY_CHAIN_MANAGER', 'STAFF'];

type Ctx = { params: Promise<{ id: string }> };

// GET: Full Input to Production picture for a Work Order (BOM requirements, MRN reservations, issued batches, SFG inputs, WIP material cost)
export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const user = await verifyAuth(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const { id } = await params;
    await dbConnect();
    return NextResponse.json(await getInputToProductionView(id));
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load Input to Production details.';
    return NextResponse.json({ error: msg }, { status: statusOf(err) });
  }
}

// POST: Execute Input to Production steps (create_mrn | reserve_more | issue_materials | cancel_mrn)
export async function POST(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  try {
    const user = await verifyAuth(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!ROLES.includes(user.role)) {
      return NextResponse.json({ error: 'You do not have permission to manage production inputs.' }, { status: 403 });
    }
    if (!mongoose.isValidObjectId(id)) {
      return NextResponse.json({ error: 'Work order not found.' }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body.action || '').trim();

    await dbConnect();
    const wo = await WorkOrder.findById(id);
    if (!wo) return NextResponse.json({ error: 'Work order not found.' }, { status: 404 });

    if (action === 'create_mrn') {
      await createMrnForWorkOrder(wo, user.name, body.remarks);
      return NextResponse.json(await getInputToProductionView(id), { status: 201 });
    }

    const mrnQuery: Record<string, unknown> = body.mrnId
      ? { _id: body.mrnId, workOrder: wo._id }
      : { workOrder: wo._id, status: { $ne: 'CANCELLED' } };

    const targetMrn = await MaterialRequisition.findOne(mrnQuery).sort({ createdAt: -1 });
    if (!targetMrn) {
      return NextResponse.json({ error: 'No active Material Requisition found for this Work Order.' }, { status: 404 });
    }

    const mrnId = String(targetMrn._id);
    const locked = await MaterialRequisition.findOneAndUpdate(
      { _id: mrnId, issueLock: { $ne: true } },
      { $set: { issueLock: true } },
      { returnDocument: 'before' }
    );
    if (!locked) {
      return NextResponse.json(
        { error: 'This input requisition is being updated by someone else. Try again in a moment.' },
        { status: 409 }
      );
    }

    try {
      const mrn = await MaterialRequisition.findById(mrnId);
      if (!mrn) return NextResponse.json({ error: 'MRN not found.' }, { status: 404 });
      if (['ISSUED', 'CANCELLED'].includes(mrn.status)) {
        return NextResponse.json({ error: `Requisition ${mrn.number} is already ${mrn.status}.` }, { status: 409 });
      }

      if (action === 'reserve_more') {
        await reserveMore(mrn);
      } else if (action === 'cancel_mrn') {
        if (mrn.status !== 'RESERVED') {
          return NextResponse.json({ error: 'Only an unissued requisition can be cancelled.' }, { status: 409 });
        }
        await releaseMrn(mrn);
      } else if (action === 'issue_materials') {
        await assertPeriodOpen('INVENTORY');
        await assertPeriodOpen('ACCOUNTING');

        type ScanProduct = { _id: unknown; sku?: string; barcode?: string; name?: string };
        const products = (await Product.find({
          _id: { $in: mrn.items.map((i: { product: unknown }) => i.product) },
        })
          .select('sku barcode name')
          .lean()) as unknown as ScanProduct[];

        const scanned = new Set(
          (Array.isArray(body.scans) ? body.scans : [])
            .map((s: unknown) => String(s).trim().toUpperCase())
            .filter(Boolean)
        );
        const missing = mrn.items
          .filter((i: { reservedQty: number; issuedQty: number }) => i.reservedQty - i.issuedQty > 0)
          .map((i: { product: unknown }) => products.find(p => String(p._id) === String(i.product)))
          .filter(
            (p: ScanProduct | undefined): p is ScanProduct =>
              Boolean(p) &&
              !scanned.has(String(p?.sku || '').toUpperCase()) &&
              !(p?.barcode && scanned.has(String(p.barcode).toUpperCase()))
          );
        if (missing.length) {
          return NextResponse.json(
            { error: `Scan SKU/barcode to confirm issue: ${missing.map((p: ScanProduct) => p.name).join(', ')}` },
            { status: 400 }
          );
        }

        const { takes, rollback } = await takeReservedStock(mrn);
        try {
          await postMaterialIssue(
            { _id: wo._id, woNumber: wo.woNumber },
            takes,
            mrn.number,
            user.id
          );
        } catch (err) {
          await rollback();
          throw err;
        }
        mrn.status = mrn.items.every((i: { issuedQty: number; requiredQty: number }) => i.issuedQty >= i.requiredQty)
          ? 'ISSUED'
          : 'PARTIALLY_ISSUED';
        await mrn.save();
      } else {
        return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
      }
    } finally {
      await MaterialRequisition.updateOne({ _id: mrnId }, { $set: { issueLock: false } });
    }

    return NextResponse.json(await getInputToProductionView(id));
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to process Input to Production action.';
    return NextResponse.json({ error: msg }, { status: statusOf(err) });
  }
}
