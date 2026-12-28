import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { NextRequest } from 'next/server';
import { startDb, stopDb, state, asAdmin, asRole } from './harness';
import Customer from '@/models/Customer';
import Product from '@/models/Product';
import Category from '@/models/Category';
import DeliveryChallan from '@/models/DeliveryChallan';

async function callDCReport(params: Record<string, string>) {
  const { GET } = await import('@/app/api/reports/delivery-challans/route');
  const qs = new URLSearchParams(params).toString();
  const req = new NextRequest(`http://localhost/api/reports/delivery-challans?${qs}`, { method: 'GET' });
  const res = await GET(req);
  const json = await res.json();
  return { status: res.status, json };
}

describe('Delivery Challan Reports API (/api/reports/delivery-challans)', () => {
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
      DeliveryChallan.deleteMany({}),
      Customer.deleteMany({}),
      Product.deleteMany({}),
      Category.deleteMany({}),
    ]);

    const cat = await Category.create({ name: 'Actuators', slug: 'actuators' });
    prod1 = await Product.create({
      name: 'Pneumatic Actuator 50mm',
      sku: 'ACT-050',
      category: cat._id,
      uom: 'pcs',
      hsnCode: '84123100',
      gstRate: 18,
      price: 2000,
    });
    prod2 = await Product.create({
      name: 'Solenoid Coil 24V',
      sku: 'SOL-024',
      category: cat._id,
      uom: 'pcs',
      hsnCode: '85059000',
      gstRate: 18,
      price: 500,
    });

    custA = await Customer.create({
      name: 'Orion Automation Pvt Ltd',
      code: 'CUST-OA',
      gstin: '27OOOOO0000O1Z5',
      billingAddress: 'Chakan MIDC',
      city: 'Pune',
      stateCode: '27',
    });
    custB = await Customer.create({
      name: 'Vortex Controls',
      code: 'CUST-VC',
      gstin: '29VVVVV1111V1Z2',
      billingAddress: 'Peenya',
      city: 'Bengaluru',
      stateCode: '29',
    });

    const soId = new mongoose.Types.ObjectId();
    await DeliveryChallan.create([
      // DC 1: INVOICED - Cust A
      {
        number: 'DC-2026-101',
        salesOrder: soId,
        soNumber: 'SO-2026-101',
        customer: custA._id,
        customerName: custA.name,
        date: new Date('2026-05-05T09:00:00.000Z'),
        reason: 'SUPPLY',
        placeOfSupply: '27',
        items: [
          { productId: prod1._id, description: prod1.name, quantity: 5, unitPrice: 2000, taxableValue: 10000 },
        ],
        totalTaxable: 10000,
        cogsValue: 6500,
        transporterName: 'SafeExpress',
        vehicleNo: 'MH12XY1001',
        lrNo: 'LR-501',
        status: 'INVOICED',
        invoiceNumber: 'INV-2026-101',
      },
      // DC 2: ISSUED (Pending Invoice) - Cust A
      {
        number: 'DC-2026-102',
        salesOrder: soId,
        soNumber: 'SO-2026-102',
        customer: custA._id,
        customerName: custA.name,
        date: new Date('2026-05-10T10:00:00.000Z'),
        reason: 'SUPPLY',
        placeOfSupply: '27',
        items: [
          { productId: prod1._id, description: prod1.name, quantity: 3, unitPrice: 2000, taxableValue: 6000 },
          { productId: prod2._id, description: prod2.name, quantity: 10, unitPrice: 500, taxableValue: 5000 },
        ],
        totalTaxable: 11000,
        cogsValue: 7000,
        transporterName: 'BlueDart',
        vehicleNo: 'MH14AB2002',
        lrNo: 'LR-502',
        status: 'ISSUED',
      },
      // DC 3: ISSUED (Pending Invoice, SALE_ON_APPROVAL) - Cust B
      {
        number: 'DC-2026-103',
        salesOrder: soId,
        soNumber: 'SO-2026-103',
        customer: custB._id,
        customerName: custB.name,
        date: new Date('2026-05-12T11:00:00.000Z'),
        reason: 'SALE_ON_APPROVAL',
        placeOfSupply: '29',
        items: [
          { productId: prod2._id, description: prod2.name, quantity: 6, unitPrice: 500, taxableValue: 3000 },
        ],
        totalTaxable: 3000,
        cogsValue: 1800,
        transporterName: 'VRL Logistics',
        vehicleNo: 'KA01ZZ9999',
        lrNo: 'LR-503',
        status: 'ISSUED',
      },
      // DC 4: CANCELLED - excluded by default
      {
        number: 'DC-2026-104',
        salesOrder: soId,
        soNumber: 'SO-2026-104',
        customer: custB._id,
        customerName: custB.name,
        date: new Date('2026-05-15T11:00:00.000Z'),
        reason: 'SUPPLY',
        placeOfSupply: '29',
        items: [
          { productId: prod1._id, description: prod1.name, quantity: 20, unitPrice: 2000, taxableValue: 40000 },
        ],
        totalTaxable: 40000,
        transporterName: 'VRL Logistics',
        vehicleNo: 'KA01ZZ9999',
        lrNo: 'LR-504',
        status: 'CANCELLED',
      },
    ]);
  });

  it('enforces authentication and invoice/dispatch view role permissions', async () => {
    state.user = null;
    expect((await callDCReport({ type: 'dc-register' })).status).toBe(401);

    asRole('QUALITY_INSPECTOR');
    expect((await callDCReport({ type: 'dc-register' })).status).toBe(403);

    asRole('SALES');
    expect((await callDCReport({ type: 'dc-register' })).status).toBe(200);
  });

  it('generates Delivery Challan Register and filters pending uninvoiced challans', async () => {
    const allActive = await callDCReport({
      type: 'dc-register',
      from: '2026-05-01',
      to: '2026-05-31',
    });
    expect(allActive.status).toBe(200);
    expect(allActive.json.company.legalName).toBeTruthy();
    expect(allActive.json.generatedBy).toBeTruthy();
    expect(allActive.json.summary.challanCount).toBe(3);
    expect(allActive.json.summary.pendingCount).toBe(2);
    expect(allActive.json.summary.invoicedCount).toBe(1);
    expect(allActive.json.summary.totalTaxable).toBe(24000);
    expect(allActive.json.summary.pendingTaxable).toBe(14000);

    const pendingOnly = await callDCReport({
      type: 'dc-register',
      from: '2026-05-01',
      to: '2026-05-31',
      pendingOnly: '1',
    });
    expect(pendingOnly.status).toBe(200);
    expect(pendingOnly.json.rows).toHaveLength(2);
    expect(pendingOnly.json.rows.every((r: { pendingInvoice: boolean }) => r.pendingInvoice)).toBe(true);
    expect(pendingOnly.json.summary.totalTaxable).toBe(14000);
  });

  it('generates Item-wise Delivery Challan Register tracking pending vs invoiced quantities', async () => {
    const { status, json } = await callDCReport({
      type: 'item-wise',
      from: '2026-05-01',
      to: '2026-05-31',
    });
    expect(status).toBe(200);
    expect(json.rows).toHaveLength(2);

    // SOL-024 has pendingTaxable 8000 > ACT-050 pendingTaxable 6000
    expect(json.rows[0].sku).toBe('SOL-024');
    expect(json.rows[0].totalQuantity).toBe(16);
    expect(json.rows[0].pendingQuantity).toBe(16);
    expect(json.rows[0].invoicedQuantity).toBe(0);
    expect(json.rows[0].pendingTaxable).toBe(8000);

    expect(json.rows[1].sku).toBe('ACT-050');
    expect(json.rows[1].totalQuantity).toBe(8);
    expect(json.rows[1].pendingQuantity).toBe(3);
    expect(json.rows[1].invoicedQuantity).toBe(5);
    expect(json.rows[1].pendingTaxable).toBe(6000);
    expect(json.rows[1].invoicedTaxable).toBe(10000);
  });

  it('generates Party-wise Delivery Challan Register with unbilled exposure per party', async () => {
    const { status, json } = await callDCReport({
      type: 'party-wise',
      from: '2026-05-01',
      to: '2026-05-31',
    });
    expect(status).toBe(200);
    expect(json.summary.partyCount).toBe(2);
    expect(json.rows[0].customerName).toBe('Orion Automation Pvt Ltd');
    expect(json.rows[0].challanCount).toBe(2);
    expect(json.rows[0].pendingCount).toBe(1);
    expect(json.rows[0].invoicedCount).toBe(1);
    expect(json.rows[0].pendingTaxable).toBe(11000);
    expect(json.rows[0].totalTaxable).toBe(21000);
    expect(json.rows[0].challans).toHaveLength(2);
  });
});
