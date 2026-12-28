import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { NextRequest } from 'next/server';
import { startDb, stopDb, state, asAdmin, asRole } from './harness';
import Customer from '@/models/Customer';
import Product from '@/models/Product';
import Category from '@/models/Category';
import Invoice from '@/models/Invoice';
import DeliveryChallan from '@/models/DeliveryChallan';
import SalesOrder from '@/models/SalesOrder';
import Voucher from '@/models/Voucher';

async function callSalesReport(params: Record<string, string>) {
  const { GET } = await import('@/app/api/reports/sales/route');
  const qs = new URLSearchParams(params).toString();
  const req = new NextRequest(`http://localhost/api/reports/sales?${qs}`, { method: 'GET' });
  const res = await GET(req);
  const json = await res.json();
  return { status: res.status, json };
}

describe('Sales Reports API (/api/reports/sales)', () => {
  let custA: { _id: unknown; name: string };
  let custB: { _id: unknown; name: string };
  let prod1: { _id: unknown; name: string; hsnCode?: string };
  let prod2: { _id: unknown; name: string; hsnCode?: string };

  beforeAll(async () => {
    await startDb();
  });

  afterAll(stopDb);

  beforeEach(async () => {
    asAdmin();
    await Promise.all([
      Invoice.deleteMany({}),
      DeliveryChallan.deleteMany({}),
      SalesOrder.deleteMany({}),
      Voucher.deleteMany({}),
      Customer.deleteMany({}),
      Product.deleteMany({}),
      Category.deleteMany({}),
    ]);

    const cat = await Category.create({ name: 'Valves', slug: 'valves' });
    prod1 = await Product.create({
      name: 'Brass Ball Valve 1"',
      sku: 'BBV-001',
      category: cat._id,
      uom: 'pcs',
      hsnCode: '84818030',
      gstRate: 18,
      price: 500,
    });
    prod2 = await Product.create({
      name: 'SS Check Valve 2"',
      sku: 'SCV-002',
      category: cat._id,
      uom: 'pcs',
      hsnCode: '84813000',
      gstRate: 18,
      price: 1200,
    });

    custA = await Customer.create({
      name: 'Apex Precision Works',
      code: 'CUST-A',
      gstin: '27AAAAA0000A1Z5',
      billingAddress: 'Pune MIDC',
      city: 'Pune',
      stateCode: '27',
    });
    custB = await Customer.create({
      name: 'Zenith Fluid Systems',
      code: 'CUST-B',
      gstin: '24BBBBB1111B1Z2',
      billingAddress: 'Ahmedabad GIDC',
      city: 'Ahmedabad',
      stateCode: '24',
    });

    // Invoice 1: Day 1 - Cust A - Prod 1 & Prod 2
    await Invoice.create({
      invoiceNumber: 'INV-2026-001',
      type: 'SALES',
      customer: custA._id,
      soNumber: 'SO-2026-001',
      dcRef: 'DC-2026-001',
      date: new Date('2026-05-10T10:00:00.000Z'),
      dueDate: new Date('2026-06-09T10:00:00.000Z'),
      items: [
        {
          product: prod1._id,
          description: prod1.name,
          hsnCode: prod1.hsnCode,
          quantity: 10,
          unitPrice: 500,
          taxableValue: 5000,
          cgstRate: 9,
          cgstAmount: 450,
          sgstRate: 9,
          sgstAmount: 450,
          totalAmount: 5900,
        },
        {
          product: prod2._id,
          description: prod2.name,
          hsnCode: prod2.hsnCode,
          quantity: 2,
          unitPrice: 1200,
          taxableValue: 2400,
          cgstRate: 9,
          cgstAmount: 216,
          sgstRate: 9,
          sgstAmount: 216,
          totalAmount: 2832,
        },
      ],
      subTotal: 7400,
      totalCGST: 666,
      totalSGST: 666,
      totalIGST: 0,
      totalAmount: 8732,
      amountPaid: 8732,
      status: 'PAID',
    });

    // Invoice 2: Day 1 - Cust B - Prod 1
    await Invoice.create({
      invoiceNumber: 'INV-2026-002',
      type: 'SALES',
      customer: custB._id,
      soNumber: 'SO-2026-002',
      date: new Date('2026-05-10T15:00:00.000Z'),
      dueDate: new Date('2026-06-09T15:00:00.000Z'),
      items: [
        {
          product: prod1._id,
          description: prod1.name,
          hsnCode: prod1.hsnCode,
          quantity: 4,
          unitPrice: 550,
          taxableValue: 2200,
          igstRate: 18,
          igstAmount: 396,
          totalAmount: 2596,
        },
      ],
      subTotal: 2200,
      totalCGST: 0,
      totalSGST: 0,
      totalIGST: 396,
      totalAmount: 2596,
      amountPaid: 1000,
      status: 'PARTIAL',
    });

    // Invoice 3: Day 2 - Cust A - Prod 2 (ISSUED)
    await Invoice.create({
      invoiceNumber: 'INV-2026-003',
      type: 'SALES',
      customer: custA._id,
      date: new Date('2026-05-12T09:00:00.000Z'),
      dueDate: new Date('2026-06-11T09:00:00.000Z'),
      items: [
        {
          product: prod2._id,
          description: prod2.name,
          hsnCode: prod2.hsnCode,
          quantity: 5,
          unitPrice: 1200,
          taxableValue: 6000,
          cgstRate: 9,
          cgstAmount: 540,
          sgstRate: 9,
          sgstAmount: 540,
          totalAmount: 7080,
        },
      ],
      subTotal: 6000,
      totalCGST: 540,
      totalSGST: 540,
      totalIGST: 0,
      totalAmount: 7080,
      amountPaid: 0,
      status: 'ISSUED',
    });

    // Cancelled invoice should be excluded by default ACTIVE filter
    await Invoice.create({
      invoiceNumber: 'INV-2026-004',
      type: 'SALES',
      customer: custB._id,
      date: new Date('2026-05-12T12:00:00.000Z'),
      dueDate: new Date('2026-06-11T12:00:00.000Z'),
      items: [
        {
          product: prod1._id,
          description: prod1.name,
          quantity: 99,
          unitPrice: 500,
          taxableValue: 49500,
          totalAmount: 49500,
        },
      ],
      subTotal: 49500,
      totalAmount: 49500,
      status: 'CANCELLED',
    });

    // Delivery Challans
    const dummySo = new mongoose.Types.ObjectId();
    await DeliveryChallan.create([
      {
        number: 'DC-2026-001',
        salesOrder: dummySo,
        soNumber: 'SO-2026-001',
        customer: custA._id,
        customerName: custA.name,
        date: new Date('2026-05-10T08:00:00.000Z'),
        reason: 'SUPPLY',
        placeOfSupply: '27',
        items: [{ productId: prod1._id, quantity: 10, taxableValue: 5000 }, { productId: prod2._id, quantity: 2, taxableValue: 2400 }],
        totalTaxable: 7400,
        transporterName: 'SafeExpress',
        vehicleNo: 'MH12AB1234',
        lrNo: 'LR-101',
        status: 'INVOICED',
        invoiceNumber: 'INV-2026-001',
      },
      {
        number: 'DC-2026-002',
        salesOrder: dummySo,
        soNumber: 'SO-2026-003',
        customer: custA._id,
        customerName: custA.name,
        date: new Date('2026-05-14T11:00:00.000Z'),
        reason: 'SUPPLY',
        placeOfSupply: '27',
        items: [{ productId: prod2._id, quantity: 3, taxableValue: 3600 }],
        totalTaxable: 3600,
        transporterName: 'BlueDart',
        vehicleNo: 'MH14CD9988',
        lrNo: 'LR-102',
        status: 'ISSUED',
      },
      {
        number: 'DC-2026-003',
        salesOrder: dummySo,
        soNumber: 'SO-2026-002',
        customer: custB._id,
        customerName: custB.name,
        date: new Date('2026-05-11T10:00:00.000Z'),
        reason: 'SUPPLY',
        placeOfSupply: '24',
        items: [{ productId: prod1._id, quantity: 4, taxableValue: 2200 }],
        totalTaxable: 2200,
        transporterName: 'TCI Freight',
        vehicleNo: 'GJ01XY4567',
        lrNo: 'LR-103',
        status: 'ISSUED',
      },
    ]);
  });

  it('enforces authentication and invoice view role permissions', async () => {
    state.user = null;
    expect((await callSalesReport({ type: 'sales-register' })).status).toBe(401);

    asRole('QUALITY_INSPECTOR');
    expect((await callSalesReport({ type: 'sales-register' })).status).toBe(403);

    asRole('SALES');
    expect((await callSalesReport({ type: 'sales-register' })).status).toBe(200);
  });

  it('generates Sales Register Report with line details and excludes cancelled invoices by default', async () => {
    const { status, json } = await callSalesReport({
      type: 'sales-register',
      from: '2026-05-01',
      to: '2026-05-31',
    });
    expect(status).toBe(200);
    expect(json.company.legalName).toBeTruthy();
    expect(json.generatedBy).toBeTruthy();
    expect(json.summary.invoiceCount).toBe(3);
    expect(json.summary.lineCount).toBe(4);
    expect(json.summary.totalQuantity).toBe(21);
    expect(json.summary.lineTaxable).toBe(15600);
    expect(json.summary.lineTax).toBe(2808);
    expect(json.summary.invoiceGrandTotal).toBe(18408);
  });

  it('generates Daily Sales Report grouped by date', async () => {
    const { status, json } = await callSalesReport({
      type: 'daily-sales',
      from: '2026-05-01',
      to: '2026-05-31',
    });
    expect(status).toBe(200);
    expect(json.rows).toHaveLength(2);
    expect(json.rows[0].date).toBe('2026-05-10');
    expect(json.rows[0].invoiceCount).toBe(2);
    expect(json.rows[0].customerCount).toBe(2);
    expect(json.rows[0].totalAmount).toBe(11328);
    expect(json.rows[1].date).toBe('2026-05-12');
    expect(json.rows[1].totalAmount).toBe(7080);
  });

  it('generates Date-wise Sales Register in chronological order with balance due', async () => {
    const { status, json } = await callSalesReport({
      type: 'date-wise',
      from: '2026-05-01',
      to: '2026-05-31',
    });
    expect(status).toBe(200);
    expect(json.rows.map((r: { invoiceNumber: string }) => r.invoiceNumber)).toEqual([
      'INV-2026-001',
      'INV-2026-002',
      'INV-2026-003',
    ]);
    expect(json.rows[1].balanceDue).toBe(1596);
    expect(json.summary.balanceDue).toBe(8676);
  });

  it('generates Item-wise Sales Register with quantities, rates, and frequency', async () => {
    const { status, json } = await callSalesReport({
      type: 'item-wise',
      from: '2026-05-01',
      to: '2026-05-31',
    });
    expect(status).toBe(200);
    expect(json.rows).toHaveLength(2);
    // SS Check Valve (9912) > Brass Ball Valve (8496)
    expect(json.rows[0].sku).toBe('SCV-002');
    expect(json.rows[0].totalQuantity).toBe(7);
    expect(json.rows[0].invoiceCount).toBe(2);
    expect(json.rows[0].avgRate).toBe(1200);

    expect(json.rows[1].sku).toBe('BBV-001');
    expect(json.rows[1].totalQuantity).toBe(14);
    expect(json.rows[1].minRate).toBe(500);
    expect(json.rows[1].maxRate).toBe(550);
  });

  it('generates Party-wise Delivery Challan Register grouped by customer', async () => {
    const { status, json } = await callSalesReport({
      type: 'dc-party-wise',
      from: '2026-05-01',
      to: '2026-05-31',
    });
    expect(status).toBe(200);
    expect(json.summary.partyCount).toBe(2);
    expect(json.summary.challanCount).toBe(3);
    expect(json.rows[0].customerName).toBe('Apex Precision Works');
    expect(json.rows[0].challanCount).toBe(2);
    expect(json.rows[0].issuedCount).toBe(1);
    expect(json.rows[0].invoicedCount).toBe(1);
    expect(json.rows[0].totalTaxable).toBe(11000);
    expect(json.rows[0].challans).toHaveLength(2);
  });

  it('generates Sales Return Register with returned products, linked docs, and financial impact', async () => {
    await Voucher.create([
      {
        number: 'CN-2026-001',
        type: 'CREDIT_NOTE',
        date: new Date('2026-05-15T10:00:00.000Z'),
        partyType: 'CUSTOMER',
        partyId: custB._id,
        partyName: custB.name,
        refDoc: { kind: 'INVOICE', number: 'INV-2026-002', date: new Date('2026-05-10T15:00:00.000Z') },
        noteDetails: {
          reason: 'SALES_RETURN',
          originalDate: new Date('2026-05-10T15:00:00.000Z'),
          partyNoteNo: 'CDN-88',
        },
        taxableAmount: 1100,
        gstPercent: 18,
        gstAmount: 198,
        amount: 1298,
        narration: 'Damaged valve returned by customer',
        status: 'POSTED',
      },
      {
        number: 'CN-2026-002',
        type: 'CREDIT_NOTE',
        date: new Date('2026-05-18T10:00:00.000Z'),
        partyType: 'CUSTOMER',
        partyId: custA._id,
        partyName: custA.name,
        refDoc: { kind: 'INVOICE', number: 'INV-2026-003', date: new Date('2026-05-12T09:00:00.000Z') },
        noteDetails: {
          reason: 'RATE_DIFFERENCE',
          originalDate: new Date('2026-05-12T09:00:00.000Z'),
          rateDiff: { quantity: 5, billedRate: 1200, actualRate: 1100 },
        },
        taxableAmount: 500,
        gstPercent: 18,
        gstAmount: 90,
        amount: 590,
        status: 'POSTED',
      },
      {
        number: 'CN-2026-003',
        type: 'CREDIT_NOTE',
        date: new Date('2026-05-19T10:00:00.000Z'),
        partyType: 'CUSTOMER',
        partyId: custA._id,
        partyName: custA.name,
        refDoc: { kind: 'INVOICE', number: 'INV-2026-001', date: new Date('2026-05-10T10:00:00.000Z') },
        noteDetails: { reason: 'SALES_RETURN' },
        taxableAmount: 9999,
        gstPercent: 18,
        gstAmount: 1799.82,
        amount: 11798.82,
        status: 'VOIDED',
      },
    ]);

    const { status, json } = await callSalesReport({
      type: 'sales-return',
      from: '2026-05-01',
      to: '2026-05-31',
    });
    expect(status).toBe(200);
    expect(json.summary.returnCount).toBe(2);
    expect(json.summary.customerCount).toBe(2);
    expect(json.summary.taxableAmount).toBe(1600);
    expect(json.summary.gstAmount).toBe(288);
    expect(json.summary.totalAmount).toBe(1888);

    // Filter to SALES_RETURN reason only
    const filtered = await callSalesReport({
      type: 'sales-return',
      from: '2026-05-01',
      to: '2026-05-31',
      reason: 'SALES_RETURN',
    });
    expect(filtered.status).toBe(200);
    expect(filtered.json.rows).toHaveLength(1);
    expect(filtered.json.rows[0].returnNumber).toBe('CN-2026-001');
    expect(filtered.json.rows[0].soNumber).toBe('SO-2026-002');
    expect(filtered.json.rows[0].partyNoteNo).toBe('CDN-88');
    expect(filtered.json.rows[0].productsSummary).toContain('Brass Ball Valve');
    expect(filtered.json.rows[0].quantity).toBe(2);
    expect(filtered.json.rows[0].totalAmount).toBe(1298);
  });

  it('generates Sales Order Zoom-In with customer, line fulfillment, linked DCs, and tax invoices', async () => {
    const so = await SalesOrder.create({
      soNumber: 'SO-2026-001',
      customer: custA._id,
      customerName: custA.name,
      poNumber: 'CUST-PO-900',
      quotationRef: 'QTN-2026-011',
      status: 'IN_FULFILLMENT',
      taxInvoiceStatus: 'PARTIAL',
      deliveryDate: new Date('2026-05-20T00:00:00.000Z'),
      items: [
        {
          product: prod1._id,
          quantity: 12,
          unitPrice: 500,
          totalPrice: 6000,
          dispatchedQty: 10,
          invoicedQty: 10,
        },
        {
          product: prod2._id,
          quantity: 5,
          unitPrice: 1200,
          totalPrice: 6000,
          dispatchedQty: 2,
          invoicedQty: 2,
        },
      ],
      totalAmount: 12000,
      createdAt: new Date('2026-05-08T09:00:00.000Z'),
    });

    await SalesOrder.create({
      soNumber: 'SO-2026-DRAFT',
      customer: custB._id,
      customerName: custB.name,
      status: 'DRAFT',
      items: [{ product: prod1._id, quantity: 10, unitPrice: 550, totalPrice: 5500 }],
      totalAmount: 5500,
      createdAt: new Date('2026-05-09T09:00:00.000Z'),
    });

    const { status, json } = await callSalesReport({
      type: 'so-zoom',
      from: '2026-01-01',
      to: '2027-12-31',
      soId: String(so._id),
    });
    expect(status).toBe(200);
    expect(json.summary.soCount).toBe(1);
    expect(json.selectedSo.soNumber).toBe('SO-2026-001');
    expect(json.selectedSo.customerName).toBe('Apex Precision Works');
    expect(json.selectedSo.customerPoNumber).toBe('CUST-PO-900');
    expect(json.selectedSo.dcNumbers).toContain('DC-2026-001');
    expect(json.selectedSo.invoiceNumbers).toContain('INV-2026-001');
    expect(json.selectedSo.orderedQty).toBe(17);
    expect(json.selectedSo.dispatchedQty).toBe(12);
    expect(json.selectedSo.pendingDispatchQty).toBe(5);
    expect(json.selectedSo.items).toHaveLength(2);
  });

  it('generates Sales Tax Summary grouped by applicable tax category and GST rate with CN reconciliation', async () => {
    await Invoice.create({
      invoiceNumber: 'INV-2026-005',
      type: 'SALES',
      customer: custA._id,
      date: new Date('2026-05-14T10:00:00.000Z'),
      dueDate: new Date('2026-06-13T10:00:00.000Z'),
      items: [
        {
          product: prod1._id,
          description: prod1.name,
          hsnCode: prod1.hsnCode,
          quantity: 2,
          unitPrice: 500,
          taxableValue: 1000,
          cgstRate: 2.5,
          cgstAmount: 25,
          sgstRate: 2.5,
          sgstAmount: 25,
          totalAmount: 1050,
        },
      ],
      subTotal: 1000,
      totalCGST: 25,
      totalSGST: 25,
      totalIGST: 0,
      totalAmount: 1050,
      status: 'PAID',
    });

    await Voucher.create({
      number: 'CN-2026-010',
      type: 'CREDIT_NOTE',
      date: new Date('2026-05-16T10:00:00.000Z'),
      partyType: 'CUSTOMER',
      partyId: custA._id,
      partyName: custA.name,
      refDoc: { kind: 'INVOICE', number: 'INV-2026-001' },
      noteDetails: { reason: 'SALES_RETURN' },
      taxableAmount: 500,
      gstPercent: 18,
      gstAmount: 90,
      amount: 590,
      status: 'POSTED',
    });

    const { status, json } = await callSalesReport({
      type: 'sales-tax',
      from: '2026-05-01',
      to: '2026-05-31',
    });
    expect(status).toBe(200);
    expect(json.summary.slabCount).toBe(3); // 18% Intra, 18% Inter, 5% Intra
    expect(json.summary.invoiceCount).toBe(4);
    expect(json.summary.taxableValue).toBe(16600);
    expect(json.summary.cgstAmount).toBe(1231); // 666 + 540 + 25
    expect(json.summary.sgstAmount).toBe(1231);
    expect(json.summary.igstAmount).toBe(396);
    expect(json.summary.totalTax).toBe(2858);
    expect(json.summary.creditNoteTax).toBe(90);
    expect(json.summary.netOutputTax).toBe(2768);
    expect(json.rows[0].gstRate).toBe(18);
    expect(json.rows[0].supplyType).toBe('INTRA_STATE');
    expect(json.rows[0].lines).toHaveLength(3);
    expect(json.detailRows).toHaveLength(5);

    const rate18 = await callSalesReport({
      type: 'sales-tax',
      from: '2026-05-01',
      to: '2026-05-31',
      taxRate: '18',
    });
    expect(rate18.status).toBe(200);
    expect(rate18.json.rows).toHaveLength(2); // 18% Intra + 18% Inter
    expect(rate18.json.detailRows).toHaveLength(4);
    expect(rate18.json.summary.totalTax).toBe(2808);
  });
});
