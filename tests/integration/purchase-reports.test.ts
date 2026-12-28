import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { NextRequest } from 'next/server';
import { startDb, stopDb, state, asAdmin, asRole } from './harness';
import Supplier from '@/models/Supplier';
import Product from '@/models/Product';
import Category from '@/models/Category';
import Invoice from '@/models/Invoice';
import PurchaseReturn from '@/models/PurchaseReturn';
import Voucher from '@/models/Voucher';

async function callPurchaseReport(params: Record<string, string>) {
  const { GET } = await import('@/app/api/reports/purchase/route');
  const qs = new URLSearchParams(params).toString();
  const req = new NextRequest(`http://localhost/api/reports/purchase?${qs}`, { method: 'GET' });
  const res = await GET(req);
  const json = await res.json();
  return { status: res.status, json };
}

describe('Purchase Reports API (/api/reports/purchase)', () => {
  let supA: { _id: unknown; name: string };
  let supB: { _id: unknown; name: string };
  let mat1: { _id: unknown; name: string; hsnCode?: string };
  let mat2: { _id: unknown; name: string; hsnCode?: string };

  beforeAll(async () => {
    await startDb();
  });

  afterAll(stopDb);

  beforeEach(async () => {
    asAdmin();
    await Promise.all([
      Invoice.deleteMany({}),
      PurchaseReturn.deleteMany({}),
      Voucher.deleteMany({}),
      Supplier.deleteMany({}),
      Product.deleteMany({}),
      Category.deleteMany({}),
    ]);

    const cat = await Category.create({ name: 'Raw Metals', slug: 'raw-metals' });
    mat1 = await Product.create({
      name: 'SS 304 Rod 20mm',
      sku: 'RM-SS304-20',
      category: cat._id,
      uom: 'kg',
      hsnCode: '72222019',
      gstRate: 18,
      purchasePrice: 320,
    });
    mat2 = await Product.create({
      name: 'Brass Forging Blank',
      sku: 'RM-BFB-01',
      category: cat._id,
      uom: 'pcs',
      hsnCode: '74072110',
      gstRate: 18,
      purchasePrice: 150,
    });

    supA = await Supplier.create({
      name: 'Kalyani Steels Ltd',
      code: 'SUP-A',
      gstin: '27KKKKK0000K1Z5',
      address: 'Pune',
    });
    supB = await Supplier.create({
      name: 'Rajkot Brass Alloys',
      code: 'SUP-B',
      gstin: '24RRRRR1111R1Z2',
      address: 'Rajkot',
    });

    // Bill 1: May 05 - Sup A - mat1 + mat2
    await Invoice.create({
      invoiceNumber: 'BILL-2026-001',
      vendorBillNumber: 'KS/26-27/104',
      poNumber: 'PO-2026-001',
      grnRefs: ['GRN-2026-001'],
      type: 'PURCHASE',
      supplier: supA._id,
      date: new Date('2026-05-05T10:00:00.000Z'),
      dueDate: new Date('2026-06-04T10:00:00.000Z'),
      items: [
        {
          product: mat1._id,
          description: mat1.name,
          hsnCode: mat1.hsnCode,
          quantity: 100,
          returnedQty: 10,
          unitPrice: 300,
          taxableValue: 30000,
          cgstRate: 9,
          cgstAmount: 2700,
          sgstRate: 9,
          sgstAmount: 2700,
          totalAmount: 35400,
        },
        {
          product: mat2._id,
          description: mat2.name,
          hsnCode: mat2.hsnCode,
          quantity: 50,
          unitPrice: 150,
          taxableValue: 7500,
          cgstRate: 9,
          cgstAmount: 675,
          sgstRate: 9,
          sgstAmount: 675,
          totalAmount: 8850,
        },
      ],
      subTotal: 37500,
      totalCGST: 3375,
      totalSGST: 3375,
      totalIGST: 0,
      totalAmount: 44250,
      amountPaid: 20000,
      creditedAmount: 3540,
      status: 'PARTIAL',
    });

    // Bill 2: May 08 - Sup B - mat1
    await Invoice.create({
      invoiceNumber: 'BILL-2026-002',
      vendorBillNumber: 'RBA-889',
      poNumber: 'PO-2026-002',
      grnRefs: ['GRN-2026-002'],
      type: 'PURCHASE',
      supplier: supB._id,
      date: new Date('2026-05-08T11:00:00.000Z'),
      dueDate: new Date('2026-06-07T11:00:00.000Z'),
      items: [
        {
          product: mat1._id,
          description: mat1.name,
          hsnCode: mat1.hsnCode,
          quantity: 40,
          unitPrice: 350,
          taxableValue: 14000,
          igstRate: 18,
          igstAmount: 2520,
          totalAmount: 16520,
        },
      ],
      subTotal: 14000,
      totalCGST: 0,
      totalSGST: 0,
      totalIGST: 2520,
      totalAmount: 16520,
      amountPaid: 16520,
      status: 'PAID',
    });

    // Cancelled bill excluded by default
    await Invoice.create({
      invoiceNumber: 'BILL-2026-003',
      type: 'PURCHASE',
      supplier: supA._id,
      date: new Date('2026-05-09T11:00:00.000Z'),
      dueDate: new Date('2026-06-08T11:00:00.000Z'),
      items: [{ product: mat1._id, quantity: 999, unitPrice: 300, taxableValue: 299700, totalAmount: 299700 }],
      subTotal: 299700,
      totalAmount: 299700,
      status: 'CANCELLED',
    });

    // PurchaseReturn (RTV) linked to a DEBIT_NOTE (must not double-count the linked DN)
    const linkedDn = await Voucher.create({
      number: 'DN-2026-001',
      type: 'DEBIT_NOTE',
      date: new Date('2026-05-12T10:00:00.000Z'),
      partyType: 'SUPPLIER',
      partyId: supA._id,
      partyName: supA.name,
      refDoc: { kind: 'INVOICE', number: 'BILL-2026-001' },
      noteDetails: { reason: 'PURCHASE_RETURN' },
      taxableAmount: 3000,
      gstPercent: 18,
      gstAmount: 540,
      amount: 3540,
      status: 'POSTED',
    });

    await PurchaseReturn.create({
      number: 'RTV-2026-001',
      grn: new mongoose.Types.ObjectId(),
      grnNumber: 'GRN-2026-001',
      supplier: supA._id,
      items: [{ product: mat1._id, quantity: 10, unitPrice: 300, reason: 'Surface cracks' }],
      baseAmount: 3000,
      gstPercent: 18,
      gstAmount: 540,
      totalAmount: 3540,
      debitNote: linkedDn._id,
      debitNoteNumber: linkedDn.number,
      status: 'DISPATCHED',
      afterBilling: true,
      billNumber: 'BILL-2026-001',
      createdAt: new Date('2026-05-12T10:00:00.000Z'),
    });

    // Standalone DEBIT_NOTE (not from PurchaseReturn) e.g. rate difference
    await Voucher.create({
      number: 'DN-2026-002',
      type: 'DEBIT_NOTE',
      date: new Date('2026-05-14T10:00:00.000Z'),
      partyType: 'SUPPLIER',
      partyId: supB._id,
      partyName: supB.name,
      refDoc: { kind: 'INVOICE', number: 'BILL-2026-002' },
      noteDetails: {
        reason: 'RATE_DIFFERENCE',
        rateDiff: { quantity: 40, billedRate: 350, actualRate: 330 },
      },
      taxableAmount: 800,
      gstPercent: 18,
      gstAmount: 144,
      amount: 944,
      narration: 'Overcharged steel rate adjusted',
      status: 'POSTED',
    });
  });

  it('enforces authentication and purchase report role permissions', async () => {
    state.user = null;
    expect((await callPurchaseReport({ type: 'purchase-register' })).status).toBe(401);

    asRole('SALES');
    expect((await callPurchaseReport({ type: 'purchase-register' })).status).toBe(403);

    asRole('SUPPLY_CHAIN_MANAGER');
    expect((await callPurchaseReport({ type: 'purchase-register' })).status).toBe(200);
  });

  it('generates Purchase Register with supplier/bill/tax details and excludes cancelled bills', async () => {
    const { status, json } = await callPurchaseReport({
      type: 'purchase-register',
      from: '2026-05-01',
      to: '2026-05-31',
    });
    expect(status).toBe(200);
    expect(json.company.legalName).toBeTruthy();
    expect(json.generatedBy).toBeTruthy();
    expect(json.summary.billCount).toBe(2);
    expect(json.summary.lineCount).toBe(3);
    expect(json.summary.totalQuantity).toBe(190);
    expect(json.summary.lineTaxable).toBe(51500);
    expect(json.summary.lineTax).toBe(9270);
    expect(json.summary.billGrandTotal).toBe(60770);
  });

  it('generates Item-wise Purchase Register with rates, supplier count, and spend share', async () => {
    const { status, json } = await callPurchaseReport({
      type: 'item-wise',
      from: '2026-05-01',
      to: '2026-05-31',
    });
    expect(status).toBe(200);
    expect(json.rows).toHaveLength(2);
    expect(json.rows[0].sku).toBe('RM-SS304-20');
    expect(json.rows[0].billCount).toBe(2);
    expect(json.rows[0].supplierCount).toBe(2);
    expect(json.rows[0].totalQuantity).toBe(140);
    expect(json.rows[0].returnedQty).toBe(10);
    expect(json.rows[0].minRate).toBe(300);
    expect(json.rows[0].maxRate).toBe(350);
    expect(json.rows[0].totalAmount).toBe(51920);
  });

  it('generates Date-wise Purchase Register chronologically with payable balances', async () => {
    const { status, json } = await callPurchaseReport({
      type: 'date-wise',
      from: '2026-05-01',
      to: '2026-05-31',
    });
    expect(status).toBe(200);
    expect(json.rows.map((r: { billNumber: string }) => r.billNumber)).toEqual([
      'BILL-2026-001',
      'BILL-2026-002',
    ]);
    expect(json.rows[0].balanceDue).toBe(20710);
    expect(json.rows[1].balanceDue).toBe(0);
    expect(json.summary.balanceDue).toBe(20710);
  });

  it('generates Purchase Return Register combining RTVs and standalone debit notes without double-counting', async () => {
    const { status, json } = await callPurchaseReport({
      type: 'purchase-return',
      from: '2026-05-01',
      to: '2026-05-31',
    });
    expect(status).toBe(200);
    // Should include RTV-2026-001 (linked to DN-2026-001) + standalone DN-2026-002, total 2 rows
    expect(json.summary.returnCount).toBe(2);
    expect(json.summary.supplierCount).toBe(2);
    expect(json.summary.taxableAmount).toBe(3800);
    expect(json.summary.gstAmount).toBe(684);
    expect(json.summary.totalAmount).toBe(4484);

    const rtvOnly = await callPurchaseReport({
      type: 'purchase-return',
      from: '2026-05-01',
      to: '2026-05-31',
      reason: 'PURCHASE_RETURN',
    });
    expect(rtvOnly.status).toBe(200);
    expect(rtvOnly.json.rows).toHaveLength(1);
    expect(rtvOnly.json.rows[0].returnNumber).toBe('RTV-2026-001');
    expect(rtvOnly.json.rows[0].debitNoteNumber).toBe('DN-2026-001');
    expect(rtvOnly.json.rows[0].poNumber).toBe('PO-2026-001');
    expect(rtvOnly.json.rows[0].reasonLabel).toBe('Surface cracks');
  });

  it('generates Expense Purchase Register covering expense vouchers and non-stock/service bills with tax', async () => {
    const svcCat = await Category.create({ name: 'Industrial Services', slug: 'industrial-services' });
    const svcItem = await Product.create({
      name: 'CNC Spindle Calibration Service',
      sku: 'SVC-CAL-01',
      category: svcCat._id,
      uom: 'job',
      hsnCode: '998719',
      productType: 'SERVICE',
      stockType: 'NON_STOCK',
      gstRate: 18,
    });

    // Mixed bill: contains a stockable line (must be excluded) + a SERVICE line (must be included)
    await Invoice.create({
      invoiceNumber: 'BILL-2026-SVC1',
      vendorBillNumber: 'KS/SER/042',
      poNumber: 'PO-2026-009',
      type: 'PURCHASE',
      supplier: supA._id,
      date: new Date('2026-05-15T10:00:00.000Z'),
      dueDate: new Date('2026-06-14T10:00:00.000Z'),
      items: [
        {
          product: mat1._id,
          description: mat1.name,
          hsnCode: mat1.hsnCode,
          quantity: 10,
          unitPrice: 300,
          taxableValue: 3000,
          cgstRate: 9,
          cgstAmount: 270,
          sgstRate: 9,
          sgstAmount: 270,
          totalAmount: 3540,
        },
        {
          product: svcItem._id,
          description: svcItem.name,
          hsnCode: '998719',
          quantity: 1,
          unitPrice: 5000,
          taxableValue: 5000,
          cgstRate: 9,
          cgstAmount: 450,
          sgstRate: 9,
          sgstAmount: 450,
          totalAmount: 5900,
        },
      ],
      subTotal: 8000,
      totalCGST: 720,
      totalSGST: 720,
      totalIGST: 0,
      totalAmount: 9440,
      status: 'ISSUED',
    });

    // Posted EXPENSE voucher with GST and TDS
    await Voucher.create({
      number: 'EXP-2026-001',
      type: 'EXPENSE',
      date: new Date('2026-05-18T10:00:00.000Z'),
      partyType: 'SUPPLIER',
      partyId: supB._id,
      partyName: supB.name,
      taxableAmount: 10000,
      gstPercent: 18,
      gstAmount: 1800,
      tdsAmount: 200,
      amount: 11800,
      costCenter: 'CNC Shop',
      narration: 'Annual machine preventive maintenance',
      lines: [
        { accountCode: '5040', accountName: 'Factory Utility & Operating Expenses', debit: 10000, credit: 0 },
        { accountCode: '1060', accountName: 'Input GST Receivable', debit: 1800, credit: 0 },
        { accountCode: '2030', accountName: 'TDS Payable', debit: 0, credit: 200 },
        { accountCode: '1010', accountName: 'Factory HDFC Bank Account', debit: 0, credit: 11600 },
      ],
      status: 'POSTED',
    });

    // Voided EXPENSE voucher excluded under ACTIVE filter
    await Voucher.create({
      number: 'EXP-2026-VOID',
      type: 'EXPENSE',
      date: new Date('2026-05-19T10:00:00.000Z'),
      partyType: 'OTHER',
      partyName: 'Duplicate Entry',
      taxableAmount: 2000,
      gstPercent: 18,
      gstAmount: 360,
      amount: 2360,
      status: 'VOIDED',
    });

    const { status, json } = await callPurchaseReport({
      type: 'expense-purchase',
      from: '2026-05-01',
      to: '2026-05-31',
    });
    expect(status).toBe(200);
    expect(json.summary.entryCount).toBe(2);
    expect(json.summary.docCount).toBe(2);
    expect(json.summary.voucherCount).toBe(1);
    expect(json.summary.nonStockBillLineCount).toBe(1);
    expect(json.summary.taxableValue).toBe(15000);
    expect(json.summary.gstAmount).toBe(2700);
    expect(json.summary.tdsAmount).toBe(200);
    expect(json.summary.totalAmount).toBe(17700);
    expect(json.summary.netPayable).toBe(17500);

    const voucherOnly = await callPurchaseReport({
      type: 'expense-purchase',
      from: '2026-05-01',
      to: '2026-05-31',
      source: 'EXPENSE_VOUCHER',
    });
    expect(voucherOnly.status).toBe(200);
    expect(voucherOnly.json.rows).toHaveLength(1);
    expect(voucherOnly.json.rows[0].docNumber).toBe('EXP-2026-001');
    expect(voucherOnly.json.rows[0].paymentMode).toBe('Bank');

    const billOnly = await callPurchaseReport({
      type: 'expense-purchase',
      from: '2026-05-01',
      to: '2026-05-31',
      source: 'NON_STOCK_BILL',
    });
    expect(billOnly.status).toBe(200);
    expect(billOnly.json.rows).toHaveLength(1);
    expect(billOnly.json.rows[0].docNumber).toBe('BILL-2026-SVC1');
    expect(billOnly.json.rows[0].hsnOrSac).toBe('998719');
  });
});
