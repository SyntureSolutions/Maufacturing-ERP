import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import dbConnect from '@/lib/mongodb';
import { verifyAuth } from '@/lib/auth';
import { canViewInvoices } from '@/lib/accessRoles';
import DeliveryChallan from '@/models/DeliveryChallan';
import Customer from '@/models/Customer';
import Product from '@/models/Product';
import CompanySettings from '@/models/CompanySettings';
import { stateName } from '@/lib/gst';
import {
  buildDCItemWiseReport,
  buildDCPartyWiseReport,
  buildDCRegister,
  DC_REPORT_TYPES,
  type DCReportType,
  type ProductMeta,
  type RawDC,
} from '@/lib/deliveryChallanReports';

const startOfDay = (s?: string | null, fallback = '2000-01-01') => {
  const clean = s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : fallback;
  return new Date(`${clean}T00:00:00.000Z`);
};

const endOfDay = (s?: string | null) => {
  if (s && /^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(`${s}T23:59:59.999Z`);
  return new Date();
};

const VALID_TYPES = new Set<DCReportType>(DC_REPORT_TYPES.map(t => t.id));

export async function GET(req: NextRequest) {
  try {
    const user = await verifyAuth(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!canViewInvoices(user.role)) {
      return NextResponse.json({ error: 'Forbidden: your role cannot view delivery challan reports.' }, { status: 403 });
    }

    const sp = req.nextUrl.searchParams;
    const rawType = (sp.get('type') || 'dc-register') as DCReportType;
    if (!VALID_TYPES.has(rawType)) {
      return NextResponse.json({ error: `Unsupported report type: ${rawType}` }, { status: 400 });
    }

    const from = startOfDay(sp.get('from'));
    const to = endOfDay(sp.get('to'));
    const customerId = sp.get('customerId')?.trim() || '';
    const productId = sp.get('productId')?.trim() || '';
    const status = sp.get('status')?.trim().toUpperCase() || 'ACTIVE';
    const reason = sp.get('reason')?.trim().toUpperCase() || 'ALL';
    const pendingOnly = sp.get('pendingOnly') === '1' || sp.get('pendingOnly') === 'true';
    const q = sp.get('q')?.trim() || '';

    if (customerId && !mongoose.Types.ObjectId.isValid(customerId)) {
      return NextResponse.json({ error: 'Invalid customer filter.' }, { status: 400 });
    }
    if (productId && !mongoose.Types.ObjectId.isValid(productId)) {
      return NextResponse.json({ error: 'Invalid product filter.' }, { status: 400 });
    }

    await dbConnect();

    const [customersList, productsList, companyDoc] = await Promise.all([
      Customer.find({ isActive: true }).select('name code').sort({ name: 1 }).lean(),
      Product.find({ isActive: true }).select('name sku uom hsnCode').sort({ name: 1 }).lean(),
      CompanySettings.findOne({ key: 'company' }).lean(),
    ]);

    const c = (companyDoc || {}) as {
      legalName?: string;
      gstin?: string;
      pan?: string;
      address1?: string;
      address2?: string;
      city?: string;
      pincode?: string;
      stateCode?: string;
      phone?: string;
      email?: string;
    };

    const company = {
      legalName: c.legalName || 'Prodexa Manufacturing ERP',
      gstin: c.gstin || '',
      pan: c.pan || '',
      address: [
        c.address1,
        c.address2,
        [c.city, c.pincode].filter(Boolean).join(' - '),
        c.stateCode ? `${c.stateCode}-${stateName(c.stateCode)}` : '',
      ]
        .filter(Boolean)
        .join(', '),
      phone: c.phone || '',
      email: c.email || '',
    };
    const generatedBy = String(user.name || user.email || 'Authorized User');

    const productMap = new Map<string, ProductMeta>();
    const products = productsList.map((p: { _id: unknown; name?: string; sku?: string; uom?: string; hsnCode?: string }) => {
      const id = String(p._id);
      productMap.set(id, {
        name: String(p.name || ''),
        sku: String(p.sku || ''),
        uom: String(p.uom || ''),
        hsnCode: String(p.hsnCode || ''),
      });
      return { _id: id, name: String(p.name || ''), sku: String(p.sku || '') };
    });

    const filterOptions = {
      customers: customersList.map((cu: { _id: unknown; name?: string; code?: string }) => ({
        _id: String(cu._id),
        name: String(cu.name || ''),
        code: String(cu.code || ''),
      })),
      products,
    };

    const dcQuery: Record<string, unknown> = {
      date: { $gte: from, $lte: to },
    };
    if (customerId) dcQuery.customer = customerId;
    if (pendingOnly) dcQuery.status = 'ISSUED';
    else if (status === 'ACTIVE') dcQuery.status = { $ne: 'CANCELLED' };
    else if (status !== 'ALL') dcQuery.status = status;

    const challans = (await DeliveryChallan.find(dcQuery)
      .populate('customer', 'name code gstin city stateCode')
      .sort({ date: -1, number: -1 })
      .lean()) as unknown as RawDC[];

    let payload: unknown;
    const opts = {
      productMap,
      productId: productId || undefined,
      reason,
      pendingOnly,
      q,
    };

    if (rawType === 'dc-register') {
      payload = buildDCRegister(challans, opts);
    } else if (rawType === 'item-wise') {
      payload = buildDCItemWiseReport(challans, opts);
    } else {
      payload = buildDCPartyWiseReport(challans, opts);
    }

    return NextResponse.json({
      type: rawType,
      from: from.toISOString().slice(0, 10),
      to: to.toISOString().slice(0, 10),
      ...(payload as Record<string, unknown>),
      filterOptions,
      company,
      generatedBy,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load delivery challan report.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
