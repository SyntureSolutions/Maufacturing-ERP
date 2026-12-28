import { NextRequest, NextResponse } from 'next/server';
import mongoose from 'mongoose';
import dbConnect from '@/lib/mongodb';
import { verifyAuth } from '@/lib/auth';
import { canViewPurchaseReports } from '@/lib/accessRoles';
import Invoice from '@/models/Invoice';
import PurchaseReturn from '@/models/PurchaseReturn';
import Voucher from '@/models/Voucher';
import Supplier from '@/models/Supplier';
import Product from '@/models/Product';
import CompanySettings from '@/models/CompanySettings';
import { stateName } from '@/lib/gst';
import {
  buildDateWisePurchaseRegister,
  buildExpensePurchaseRegister,
  buildItemWisePurchaseRegister,
  buildPurchaseRegister,
  buildPurchaseReturnRegister,
  PURCHASE_REPORT_TYPES,
  type PurchaseReportType,
  type RawExpenseVoucher,
  type RawPurchaseBill,
  type RawPurchaseDebitNote,
  type RawPurchaseReturnDoc,
} from '@/lib/purchaseReports';

const startOfDay = (s?: string | null, fallback = '2000-01-01') => {
  const clean = s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : fallback;
  return new Date(`${clean}T00:00:00.000Z`);
};

const endOfDay = (s?: string | null) => {
  if (s && /^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(`${s}T23:59:59.999Z`);
  return new Date();
};

const VALID_TYPES = new Set<PurchaseReportType>(PURCHASE_REPORT_TYPES.map(t => t.id));

export async function GET(req: NextRequest) {
  try {
    const user = await verifyAuth(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (!canViewPurchaseReports(user.role)) {
      return NextResponse.json({ error: 'Forbidden: your role cannot view purchase reports.' }, { status: 403 });
    }

    const sp = req.nextUrl.searchParams;
    const rawType = (sp.get('type') || 'purchase-register') as PurchaseReportType;
    if (!VALID_TYPES.has(rawType)) {
      return NextResponse.json({ error: `Unsupported report type: ${rawType}` }, { status: 400 });
    }

    const from = startOfDay(sp.get('from'));
    const to = endOfDay(sp.get('to'));
    const supplierId = sp.get('supplierId')?.trim() || '';
    const productId = sp.get('productId')?.trim() || '';
    const status = sp.get('status')?.trim().toUpperCase() || 'ACTIVE';
    const reason = sp.get('reason')?.trim().toUpperCase() || 'ALL';
    const source = sp.get('source')?.trim().toUpperCase() || 'ALL';
    const q = sp.get('q')?.trim() || '';

    if (supplierId && !mongoose.Types.ObjectId.isValid(supplierId)) {
      return NextResponse.json({ error: 'Invalid supplier filter.' }, { status: 400 });
    }
    if (productId && !mongoose.Types.ObjectId.isValid(productId)) {
      return NextResponse.json({ error: 'Invalid product filter.' }, { status: 400 });
    }

    await dbConnect();

    const [suppliersList, productsList, companyDoc] = await Promise.all([
      Supplier.find({}).select('name code gstin isActive').sort({ name: 1 }).lean(),
      Product.find({ isActive: true }).select('name sku productType stockType').sort({ name: 1 }).lean(),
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

    const filterOptions = {
      suppliers: suppliersList
        .filter((s: { isActive?: boolean }) => s.isActive !== false)
        .map((s: { _id: unknown; name?: string; code?: string }) => ({
          _id: String(s._id),
          name: String(s.name || ''),
          code: String(s.code || ''),
        })),
      products: productsList.map(
        (p: { _id: unknown; name?: string; sku?: string; productType?: string; stockType?: string }) => ({
          _id: String(p._id),
          name: String(p.name || ''),
          sku: String(p.sku || ''),
          productType: p.productType || '',
          stockType: p.stockType || 'STOCKABLE',
        })
      ),
    };

    if (rawType === 'expense-purchase') {
      const voucherQuery: Record<string, unknown> = {
        type: 'EXPENSE',
        date: { $gte: from, $lte: to },
      };
      if (supplierId) voucherQuery.partyId = supplierId;

      const expBillQuery: Record<string, unknown> = {
        type: 'PURCHASE',
        date: { $gte: from, $lte: to },
      };
      if (supplierId) expBillQuery.supplier = supplierId;
      if (productId) expBillQuery['items.product'] = productId;

      const [expenseVouchers, purchaseBills] = await Promise.all([
        source === 'NON_STOCK_BILL'
          ? Promise.resolve([] as RawExpenseVoucher[])
          : (Voucher.find(voucherQuery)
              .sort({ date: -1, number: -1 })
              .lean() as unknown as Promise<RawExpenseVoucher[]>),
        source === 'EXPENSE_VOUCHER'
          ? Promise.resolve([] as RawPurchaseBill[])
          : (Invoice.find(expBillQuery)
              .populate('supplier', 'name code gstin city stateCode')
              .populate('items.product', 'name sku uom hsnCode productType stockType')
              .sort({ date: -1, invoiceNumber: -1 })
              .lean() as unknown as Promise<RawPurchaseBill[]>),
      ]);

      const supplierMetaById = new Map<string, { name?: string; code?: string; gstin?: string }>(
        suppliersList.map((s: { _id: unknown; name?: string; code?: string; gstin?: string }) => [
          String(s._id),
          { name: s.name, code: s.code, gstin: s.gstin },
        ])
      );

      const result = buildExpensePurchaseRegister(expenseVouchers, purchaseBills, supplierMetaById, {
        source,
        supplierId: supplierId || undefined,
        productId: productId || undefined,
        status,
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

    if (rawType === 'purchase-return') {
      const rtvQuery: Record<string, unknown> = {
        createdAt: { $gte: from, $lte: to },
      };
      if (supplierId) rtvQuery.supplier = supplierId;

      const dnQuery: Record<string, unknown> = {
        type: 'DEBIT_NOTE',
        date: { $gte: from, $lte: to },
      };

      const [returns, debitNotes] = await Promise.all([
        PurchaseReturn.find(rtvQuery)
          .populate('supplier', 'name code gstin')
          .populate('items.product', 'name sku uom hsnCode')
          .sort({ createdAt: -1 })
          .lean() as unknown as Promise<RawPurchaseReturnDoc[]>,
        Voucher.find(dnQuery).sort({ date: -1, number: -1 }).lean() as unknown as Promise<
          RawPurchaseDebitNote[]
        >,
      ]);

      const billNumbers = Array.from(
        new Set(
          [
            ...returns.map(r => String(r.billNumber || '').trim()),
            ...debitNotes
              .filter(d => d.refDoc?.kind === 'INVOICE')
              .map(d => String(d.refDoc?.number || '').trim()),
          ].filter(Boolean)
        )
      );

      const linkedBills = billNumbers.length
        ? ((await Invoice.find({ type: 'PURCHASE', invoiceNumber: { $in: billNumbers } })
            .populate('supplier', 'name code gstin city stateCode')
            .populate('items.product', 'name sku uom hsnCode')
            .lean()) as unknown as RawPurchaseBill[])
        : [];

      const billsByNumber = new Map<string, RawPurchaseBill>(
        linkedBills.map(b => [b.invoiceNumber, b])
      );

      const result = buildPurchaseReturnRegister(returns, debitNotes, billsByNumber, {
        supplierId: supplierId || undefined,
        productId: productId || undefined,
        reason,
        status,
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

    const billQuery: Record<string, unknown> = {
      type: 'PURCHASE',
      date: { $gte: from, $lte: to },
    };
    if (supplierId) billQuery.supplier = supplierId;
    if (productId) billQuery['items.product'] = productId;
    if (status === 'ACTIVE') billQuery.status = { $nin: ['CANCELLED', 'DRAFT'] };
    else if (status !== 'ALL') billQuery.status = status;

    const bills = (await Invoice.find(billQuery)
      .populate('supplier', 'name code gstin city stateCode')
      .populate('items.product', 'name sku uom hsnCode')
      .sort({ date: -1, invoiceNumber: -1 })
      .lean()) as unknown as RawPurchaseBill[];

    let payload: unknown;
    if (rawType === 'purchase-register') {
      payload = buildPurchaseRegister(bills, { productId: productId || undefined, q });
    } else if (rawType === 'item-wise') {
      payload = buildItemWisePurchaseRegister(bills, { productId: productId || undefined, q });
    } else {
      payload = buildDateWisePurchaseRegister(bills, q);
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
    const message = err instanceof Error ? err.message : 'Failed to load purchase report.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
