import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { startDb, stopDb, call, asRole, asAdmin } from './harness';

describe('platform dashboard analytics (/api/dashboard/analytics)', () => {
  const m: Record<string, any> = {};
  const oid = () => new mongoose.Types.ObjectId();

  beforeAll(async () => {
    await startDb();
    for (const n of ['Invoice', 'PurchaseOrder', 'SalesOrder', 'Quotation', 'Enquiry', 'WorkOrder', 'Product', 'Customer', 'Supplier']) {
      const mod: any = await import(/* @vite-ignore */ `@/models/${n}`);
      m[n] = mod.default || mod;
    }
    m.route = await import('@/app/api/dashboard/analytics/route');
  }, 120000);

  afterAll(stopDb);

  it('returns zeroed/null metrics when database has no records (never static dummy numbers)', async () => {
    asAdmin();
    const res = await call(m.route.GET, 'GET', undefined, undefined, '?range=6m');
    expect(res.status).toBe(200);
    expect(res.json.canViewFinance).toBe(true);
    expect(res.json.kpis.revenue).toBe(0);
    expect(res.json.kpis.openPOsCount).toBe(0);
    expect(res.json.kpis.pendingSOsCount).toBe(0);
    expect(res.json.kpis.activeWorkOrders).toBe(0);
    expect(res.json.charts.topCustomers).toEqual([]);
    expect(res.json.charts.topSuppliers).toEqual([]);
  });

  it('computes dynamic KPIs and chart series from MongoDB and gates finance data by role', async () => {
    const cust = await m.Customer.create({ code: 'CUST-A1', name: 'Acme Auto Ltd', email: 'acme@example.com', phone: '9999999999', billingAddress: 'Plot 1, Industrial Area' });
    const supp = await m.Supplier.create({ code: 'SUP-A1', name: 'Bharat Steel', contactPerson: 'Ravi', email: 'steel@example.com', phone: '8888888888', address: 'Plot 2, Steel Yard' });
    const prod = await m.Product.create({ name: 'Shaft Assembly', sku: 'FG-SHAFT-1', category: oid(), uom: 'pcs', productType: 'FINISHED_GOOD' });

    const now = new Date();
    const due = new Date(now.getTime() + 15 * 86400000);

    await m.Enquiry.create({ enquiryNumber: 'ENQ-A1', customerName: 'Acme Auto Ltd', source: 'DIRECT', items: [{ productName: 'Shaft Assembly', estimatedQuantity: 10 }] });
    await m.Quotation.create({ quoteNumber: 'QT-A1', customer: cust._id, customerName: 'Acme Auto Ltd', stage: 'PO_RECEIVED', totalAmount: 50000, items: [{ productName: 'Shaft Assembly', quantity: 10, unitPrice: 5000, totalPrice: 50000 }] });
    await m.SalesOrder.create({ soNumber: 'SO-A1', customer: cust._id, customerName: 'Acme Auto Ltd', status: 'IN_FULFILLMENT', totalAmount: 50000, items: [{ product: prod._id, quantity: 10, unitPrice: 5000, totalPrice: 50000 }] });
    await m.Invoice.create({ invoiceNumber: 'INV-A1', type: 'SALES', customer: cust._id, date: now, dueDate: due, subTotal: 50000, totalCGST: 4500, totalSGST: 4500, totalIGST: 0, totalAmount: 59000, amountPaid: 20000, status: 'PARTIAL', items: [{ product: prod._id, description: 'Shaft Assembly', quantity: 10, unitPrice: 5000, taxableValue: 50000, totalAmount: 59000 }] });
    await m.PurchaseOrder.create({ poNumber: 'PO-A1', supplier: supp._id, status: 'ORDERED', orderDate: now, totalAmount: 18000, items: [{ product: prod._id, quantity: 10, unitPrice: 1800, totalPrice: 18000 }] });
    await m.WorkOrder.create({ woNumber: 'WO-A1', product: prod._id, bom: oid(), quantity: 10, fgReceivedQty: 10, fgApprovedQty: 9, fgScrapQty: 1, demandType: 'MTO', status: 'IN_PROGRESS', plannedStartDate: now });

    asAdmin();
    const adminRes = await call(m.route.GET, 'GET', undefined, undefined, '?range=6m');
    expect(adminRes.status).toBe(200);
    expect(adminRes.json.kpis.revenue).toBe(50000);
    expect(adminRes.json.kpis.procurementSpend).toBe(18000);
    expect(adminRes.json.kpis.receivables).toBe(39000);
    expect(adminRes.json.kpis.openPOsCount).toBe(1);
    expect(adminRes.json.kpis.pendingSOsCount).toBe(1);
    expect(adminRes.json.kpis.activeWorkOrders).toBe(1);
    expect(adminRes.json.kpis.firstPassYield).toBe(90);
    expect(adminRes.json.kpis.quoteWinRate).toBe(100);
    expect(adminRes.json.charts.topCustomers[0]).toMatchObject({ name: 'Acme Auto Ltd', value: 50000 });
    expect(adminRes.json.charts.topSuppliers[0]).toMatchObject({ name: 'Bharat Steel', value: 18000 });

    // Non-finance role should not receive monetary figures
    asRole('PRODUCTION_MANAGER');
    const prodMgrRes = await call(m.route.GET, 'GET', undefined, undefined, '?range=6m');
    expect(prodMgrRes.status).toBe(200);
    expect(prodMgrRes.json.canViewFinance).toBe(false);
    expect(prodMgrRes.json.kpis.revenue).toBeNull();
    expect(prodMgrRes.json.kpis.receivables).toBeNull();
    expect(prodMgrRes.json.kpis.activeWorkOrders).toBe(1);
  });
});
