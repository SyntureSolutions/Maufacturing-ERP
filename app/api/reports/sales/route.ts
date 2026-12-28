import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import dbConnect from '@/lib/mongodb';
import { verifyAuth } from '@/lib/auth';
import { canViewInvoices } from '@/lib/accessRoles';
import Invoice from '@/models/Invoice';
import DeliveryChallan from '@/models/DeliveryChallan';
import SalesOrder from '@/models/SalesOrder';
import Voucher from '@/models/Voucher';
import Customer from '@/models/Customer';
import Product from '@/models/Product';
import CompanySettings from '@/models/CompanySettings';
import { stateName } from '@/lib/gst';
import {
  buildDailySalesReport,
  buildDateWiseSalesRegister,
  buildItemWiseSalesRegister,
  buildPartyWiseDCRegister,
  buildSalesRegister,
  buildSalesReturnRegister,
  buildSalesTaxSummary,
  buildSOZoomReport,
  SALES_REPORT_TYPES,
  type RawDeliveryChallan,
  type RawSalesInvoice,
  type RawSalesOrderDoc,
  type RawSalesReturnVoucher,
  type SalesReportType,
} from '@/lib/salesReports';

const startOfDay = (s?: string | null, fallback = '2000-01-01') => {
  const clean = s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : fallback;
  return new Date(`${clean}T00:00:00.000Z`);
};

const endOfDay = (s?: string | null) => {
  if (s && /^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(`${s}T23:59:59.999Z`);
  return new Date();
};

const VALID_TYPES = new Set<SalesReportType>(SALES_REPORT_TYPES.map(t => t.id));

export async function GET(req: NextRequest) {
  try {
    const user = await verifyAuth(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!canViewInvoices(user.role)) {
      return NextResponse.json({ error: 'Forbidden: your role cannot view sales reports.' }, { status: 403 });
    }

    const sp = req.nextUrl.searchParams;
    const rawType = (sp.get('type') || 'sales-register') as SalesReportType;
    if (!VALID_TYPES.has(rawType)) {
      return NextResponse.json({ error: `Unsupported report type: ${rawType}` }, { status: 400 });
    }

    const from = startOfDay(sp.get('from'));
    const to = endOfDay(sp.get('to'));
    const customerId = sp.get('customerId')?.trim() || '';
    const productId = sp.get('productId')?.trim() || '';
    const status = sp.get('status')?.trim().toUpperCase() || 'ACTIVE';
    const reason = sp.get('reason')?.trim().toUpperCase() || 'ALL';
    const soId = sp.get('soId')?.trim() || '';
    const supplyType = sp.get('supplyType')?.trim().toUpperCase() || 'ALL';
    const taxRateParam = sp.get('taxRate')?.trim() || '';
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
      Product.find({ isActive: true }).select('name sku').sort({ name: 1 }).lean(),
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
      address: [c.address1, c.address2, [c.city, c.pincode].filter(Boolean).join(' - '), c.stateCode ? `${c.stateCode}-${stateName(c.stateCode)}` : ''].filter(Boolean).join(', '),
      phone: c.phone || '',
      email: c.email || '',
    };
    const generatedBy = String(user.name || user.email || 'Authorized User');

    const filterOptions = {
      customers: customersList.map((c: { _id: unknown; name?: string; code?: string }) => ({
        _id: String(c._id),
        name: String(c.name || ''),
        code: String(c.code || ''),
      })),
      products: productsList.map((p: { _id: unknown; name?: string; sku?: string }) => ({
        _id: String(p._id),
        name: String(p.name || ''),
        sku: String(p.sku || ''),
      })),
    };

    if (rawType === 'so-zoom') {
      const soQuery: Record<string, unknown> = {
        createdAt: { $gte: from, $lte: to },
      };
      if (customerId) soQuery.customer = customerId;
      if (productId) soQuery['items.product'] = productId;
      if (status === 'ACTIVE') soQuery.status = { $nin: ['CANCELLED', 'DRAFT'] };
      else if (status !== 'ALL') soQuery.status = status;

      const orders = (await SalesOrder.find(soQuery)
        .populate('customer', 'name code gstin city address phone email')
        .populate('items.product', 'name sku uom hsnCode')
        .sort({ createdAt: -1, soNumber: -1 })
        .lean()) as unknown as RawSalesOrderDoc[];

      const soIds = orders.map(o => o._id);
      const soNumbers = orders.map(o => o.soNumber).filter(Boolean);
      const soFilter =
        soIds.length || soNumbers.length
          ? { $or: [...(soIds.length ? [{ salesOrder: { $in: soIds } }] : []), ...(soNumbers.length ? [{ soNumber: { $in: soNumbers } }] : [])] }
          : null;

      const [challansForSos, invoicesForSos] = soFilter
        ? await Promise.all([
            DeliveryChallan.find({ ...soFilter, status: { $ne: 'CANCELLED' } })
              .select('number date salesOrder soNumber status vehicleNo')
              .sort({ date: -1 })
              .lean() as unknown as Promise<(RawDeliveryChallan & { salesOrder?: unknown })[]>,
            Invoice.find({ type: 'SALES', status: { $ne: 'CANCELLED' }, ...soFilter })
              .select('invoiceNumber date salesOrder soNumber totalAmount status')
              .sort({ date: -1 })
              .lean() as unknown as Promise<(RawSalesInvoice & { salesOrder?: unknown })[]>,
          ])
        : [[], []];

      const result = buildSOZoomReport(orders, challansForSos, invoicesForSos, {
        productId: productId || undefined,
        q,
        soId: soId || undefined,
      });

      return NextResponse.json({
        type: rawType,
        from: from.toISOString().slice(0, 10),
        to: to.toISOString().slice(0, 10),
        ...result,
        filterOptions,
        company,
        generatedBy,
      });
    }

    if (rawType === 'dc-party-wise') {
      const dcQuery: Record<string, unknown> = {
        date: { $gte: from, $lte: to },
      };
      if (customerId) dcQuery.customer = customerId;
      if (status === 'ACTIVE') dcQuery.status = { $ne: 'CANCELLED' };
      else if (status !== 'ALL') dcQuery.status = status;

      const challans = (await DeliveryChallan.find(dcQuery)
        .populate('customer', 'name code gstin city stateCode')
        .sort({ date: -1, number: -1 })
        .lean()) as unknown as RawDeliveryChallan[];

      const result = buildPartyWiseDCRegister(challans, q);
      return NextResponse.json({
        type: rawType,
        from: from.toISOString().slice(0, 10),
        to: to.toISOString().slice(0, 10),
        ...result,
        filterOptions,
        company,
        generatedBy,
      });
    }

    if (rawType === 'sales-return') {
      const vQuery: Record<string, unknown> = {
        type: 'CREDIT_NOTE',
        date: { $gte: from, $lte: to },
      };
      if (status === 'ACTIVE') vQuery.status = 'POSTED';
      else if (status !== 'ALL') vQuery.status = status;

      const vouchers = (await Voucher.find(vQuery)
        .sort({ date: -1, number: -1 })
        .lean()) as unknown as RawSalesReturnVoucher[];

      const refNumbers = Array.from(
        new Set(vouchers.map(v => String(v.refDoc?.number || '').trim()).filter(Boolean))
      );

      const linkedInvoices = refNumbers.length
        ? ((await Invoice.find({ type: 'SALES', invoiceNumber: { $in: refNumbers } })
            .populate('customer', 'name code gstin city stateCode')
            .populate('items.product', 'name sku uom hsnCode')
            .lean()) as unknown as RawSalesInvoice[])
        : [];

      const invoicesByNumber = new Map<string, RawSalesInvoice>(
        linkedInvoices.map(inv => [inv.invoiceNumber, inv])
      );

      const result = buildSalesReturnRegister(vouchers, invoicesByNumber, {
        customerId: customerId || undefined,
        productId: productId || undefined,
        reason,
        q,
      });

      return NextResponse.json({
        type: rawType,
        from: from.toISOString().slice(0, 10),
        to: to.toISOString().slice(0, 10),
        ...result,
        filterOptions,
        company,
        generatedBy,
      });
    }

    const invQuery: Record<string, unknown> = {
      type: 'SALES',
      date: { $gte: from, $lte: to },
    };
    if (customerId) invQuery.customer = customerId;
    if (productId) invQuery['items.product'] = productId;
    if (status === 'ACTIVE') invQuery.status = { $nin: ['CANCELLED', 'DRAFT'] };
    else if (status !== 'ALL') invQuery.status = status;

    const invoices = (await Invoice.find(invQuery)
      .populate('customer', 'name code gstin city stateCode')
      .populate('items.product', 'name sku uom hsnCode')
      .sort({ date: -1, invoiceNumber: -1 })
      .lean()) as unknown as RawSalesInvoice[];

    let payload: unknown;
    if (rawType === 'sales-register') {
      payload = buildSalesRegister(invoices, { productId: productId || undefined, q });
    } else if (rawType === 'daily-sales') {
      payload = buildDailySalesReport(invoices, q);
    } else if (rawType === 'date-wise') {
      payload = buildDateWiseSalesRegister(invoices, q);
    } else if (rawType === 'sales-tax') {
      const cnQuery: Record<string, unknown> = {
        type: 'CREDIT_NOTE',
        status: 'POSTED',
        date: { $gte: from, $lte: to },
      };
      if (customerId) cnQuery.partyId = customerId;
      const creditNotes = (await Voucher.find(cnQuery)
        .sort({ date: -1, number: -1 })
        .lean()) as unknown as RawSalesReturnVoucher[];
      const parsedTaxRate = taxRateParam !== '' && taxRateParam !== 'ALL' ? Number(taxRateParam) : undefined;
      payload = buildSalesTaxSummary(invoices, creditNotes, {
        productId: productId || undefined,
        taxRate: parsedTaxRate,
        supplyType,
        q,
      });
    } else {
      payload = buildItemWiseSalesRegister(invoices, { productId: productId || undefined, q });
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
    const message = err instanceof Error ? err.message : 'Failed to load sales report.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
