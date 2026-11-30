import { NextRequest, NextResponse } from 'next/server';
import dbConnect from '@/lib/mongodb';
import { verifyAuth } from '@/lib/auth';
import { canViewFinance } from '@/lib/accessRoles';
import { stockByItem } from '@/lib/stockSummary';
import { runFigures, categoryLabel } from '@/lib/oee';
import Invoice from '@/models/Invoice';
import PurchaseOrder from '@/models/PurchaseOrder';
import PurchaseIndent from '@/models/PurchaseIndent';
import SalesOrder from '@/models/SalesOrder';
import Quotation from '@/models/Quotation';
import Enquiry from '@/models/Enquiry';
import WorkOrder from '@/models/WorkOrder';
import MachineRun from '@/models/MachineRun';
import QualityCheck from '@/models/QualityCheck';
import NonConformance from '@/models/NonConformance';
import Worker from '@/models/Worker';
import AttendanceRecord from '@/models/AttendanceRecord';
import '@/models/Customer';
import '@/models/Supplier';
import '@/models/Product';
import '@/models/Machine';

export type AnalyticsRange = '30d' | '90d' | '6m' | '12m' | 'all';

const DAY = 86400000;
const r2 = (n: number) => Math.round((n || 0) * 100) / 100;
const r1 = (n: number) => Math.round((n || 0) * 10) / 10;

function parseRange(raw: string | null): { key: AnalyticsRange; start: Date | null; prevStart: Date | null; monthsBack: number } {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  switch (raw) {
    case '30d':
      return { key: '30d', start: new Date(today.getTime() - 30 * DAY), prevStart: new Date(today.getTime() - 60 * DAY), monthsBack: 2 };
    case '90d':
      return { key: '90d', start: new Date(today.getTime() - 90 * DAY), prevStart: new Date(today.getTime() - 180 * DAY), monthsBack: 3 };
    case '12m': {
      const start = new Date(now.getFullYear(), now.getMonth() - 11, 1);
      const prevStart = new Date(now.getFullYear(), now.getMonth() - 23, 1);
      return { key: '12m', start, prevStart, monthsBack: 12 };
    }
    case 'all':
      return { key: 'all', start: null, prevStart: null, monthsBack: 12 };
    case '6m':
    default: {
      const start = new Date(now.getFullYear(), now.getMonth() - 5, 1);
      const prevStart = new Date(now.getFullYear(), now.getMonth() - 11, 1);
      return { key: '6m', start, prevStart, monthsBack: 6 };
    }
  }
}

function monthKey(d: Date | string | undefined) {
  if (!d) return '';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '';
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(key: string) {
  const [y, m] = key.split('-').map(Number);
  if (!y || !m) return key;
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
}

function buildMonthBuckets(start: Date | null, monthsBack: number, extraKeys: string[] = []): string[] {
  const now = new Date();
  if (start) {
    const keys: string[] = [];
    const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
    const end = new Date(now.getFullYear(), now.getMonth(), 1);
    while (cursor <= end) {
      keys.push(monthKey(cursor));
      cursor.setMonth(cursor.getMonth() + 1);
    }
    return keys.length ? keys : [monthKey(now)];
  }
  const set = new Set<string>(extraKeys.filter(Boolean));
  if (set.size === 0) {
    for (let i = monthsBack - 1; i >= 0; i--) {
      set.add(monthKey(new Date(now.getFullYear(), now.getMonth() - i, 1)));
    }
  }
  return Array.from(set).sort();
}

export async function GET(req: NextRequest) {
  try {
    const user = await verifyAuth(req);
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const { key: range, start, prevStart, monthsBack } = parseRange(searchParams.get('range'));
    const money = canViewFinance(user.role);

    await dbConnect();

    const dateMatch = (field: string) => (start ? { [field]: { $gte: start } } : {});
    const prevOrRangeMatch = (field: string) => (prevStart ? { [field]: { $gte: prevStart } } : {});
    const liveInvoice = { status: { $nin: ['CANCELLED', 'DRAFT'] } };
    const now = new Date();

    const [
      invoices,
      unpaidInvoices,
      purchaseOrders,
      openIndentsCount,
      salesOrders,
      quotations,
      enquiries,
      workOrders,
      machineRuns,
      qualityChecks,
      nonConformances,
      stockRows,
      workers,
      attendanceRecords,
    ] = await Promise.all([
      Invoice.find({ ...liveInvoice, ...prevOrRangeMatch('date') })
        .populate('customer', 'name')
        .populate('supplier', 'name')
        .select('type date subTotal totalAmount amountPaid status customer supplier parties')
        .lean() as Promise<any[]>,
      money
        ? (Invoice.find({ status: { $in: ['ISSUED', 'PARTIAL'] } })
            .select('type dueDate totalAmount amountPaid')
            .lean() as Promise<any[]>)
        : Promise.resolve([]),
      PurchaseOrder.find({ status: { $ne: 'CANCELLED' }, ...dateMatch('orderDate') })
        .populate('supplier', 'name')
        .select('status totalAmount orderDate supplier sourceType')
        .lean() as Promise<any[]>,
      PurchaseIndent.countDocuments({ status: { $in: ['OPEN', 'PENDING', 'APPROVED', 'PARTIALLY_ORDERED'] } }),
      SalesOrder.find(dateMatch('createdAt'))
        .select('status orderType totalAmount createdAt')
        .lean() as Promise<any[]>,
      Quotation.find(dateMatch('createdAt'))
        .select('stage totalAmount orderType lossCategory createdAt')
        .lean() as Promise<any[]>,
      Enquiry.find(dateMatch('createdAt'))
        .select('status source region createdAt')
        .lean() as Promise<any[]>,
      WorkOrder.find(dateMatch('createdAt'))
        .select('status demandType priority quantity fgApprovedQty fgScrapQty fgReceivedQty plannedStartDate createdAt')
        .lean() as Promise<any[]>,
      MachineRun.find(start ? { day: { $gte: start.toISOString().slice(0, 10) } } : {})
        .populate('machine', 'name code')
        .select('day shift machine scheduledMinutes downtimes totalCount rejectCount idealRatePerHour')
        .lean() as Promise<any[]>,
      QualityCheck.find(dateMatch('checkedAt'))
        .select('type status checkedAt')
        .lean() as Promise<any[]>,
      NonConformance.find({ status: { $in: ['OPEN', 'IN_PROGRESS'] } })
        .select('severity type status')
        .lean() as Promise<any[]>,
      stockByItem(),
      Worker.find({ status: 'ACTIVE' }).select('department shift').lean() as Promise<any[]>,
      AttendanceRecord.find(dateMatch('date')).select('status overtimeHours date').lean() as Promise<any[]>,
    ]);

    const inCurrent = (d: Date | string | undefined) => {
      if (!start) return true;
      return d ? new Date(d) >= start : false;
    };
    const inPrevious = (d: Date | string | undefined) => {
      if (!start || !prevStart) return false;
      if (!d) return false;
      const dt = new Date(d);
      return dt >= prevStart && dt < start;
    };

    // 1. Finance & Revenue vs Procurement
    const salesInvCurrent = invoices.filter(i => i.type === 'SALES' && inCurrent(i.date));
    const salesInvPrev = invoices.filter(i => i.type === 'SALES' && inPrevious(i.date));
    const purchInvCurrent = invoices.filter(i => i.type === 'PURCHASE' && inCurrent(i.date));

    const invVal = (i: any) => Number(i.subTotal ?? i.totalAmount ?? 0);
    const totalRevenue = r2(salesInvCurrent.reduce((s, i) => s + invVal(i), 0));
    const prevRevenue = r2(salesInvPrev.reduce((s, i) => s + invVal(i), 0));
    const revenueChangePct = prevRevenue > 0 ? r1(((totalRevenue - prevRevenue) / prevRevenue) * 100) : null;

    const totalPOValue = r2(purchaseOrders.reduce((s, p) => s + Number(p.totalAmount || 0), 0));
    const totalPurchaseBilled = r2(purchInvCurrent.reduce((s, i) => s + invVal(i), 0));
    const totalSpend = totalPurchaseBilled > 0 ? totalPurchaseBilled : totalPOValue;

    const totalReceivables = r2(
      unpaidInvoices
        .filter(i => i.type === 'SALES')
        .reduce((s, i) => s + Math.max(0, Number(i.totalAmount || 0) - Number(i.amountPaid || 0)), 0)
    );
    const totalPayables = r2(
      unpaidInvoices
        .filter(i => i.type === 'PURCHASE')
        .reduce((s, i) => s + Math.max(0, Number(i.totalAmount || 0) - Number(i.amountPaid || 0)), 0)
    );

    const monthKeys = buildMonthBuckets(start, monthsBack, [
      ...salesInvCurrent.map(i => monthKey(i.date)),
      ...purchaseOrders.map(p => monthKey(p.orderDate)),
      ...workOrders.map(w => monthKey(w.plannedStartDate || w.createdAt)),
    ]);

    const revenueVsSpendSeries = monthKeys.map(mk => {
      const rev = money
        ? r2(salesInvCurrent.filter(i => monthKey(i.date) === mk).reduce((s, i) => s + invVal(i), 0))
        : 0;
      const poSpend = money
        ? r2(purchaseOrders.filter(p => monthKey(p.orderDate) === mk).reduce((s, p) => s + Number(p.totalAmount || 0), 0))
        : 0;
      const billedSpend = money
        ? r2(purchInvCurrent.filter(i => monthKey(i.date) === mk).reduce((s, i) => s + invVal(i), 0))
        : 0;
      const procurement = billedSpend > 0 ? billedSpend : poSpend;
      return {
        month: mk,
        label: monthLabel(mk),
        revenue: rev,
        procurement,
        netSpread: r2(rev - procurement),
        invoiceCount: salesInvCurrent.filter(i => monthKey(i.date) === mk).length,
        poCount: purchaseOrders.filter(p => monthKey(p.orderDate) === mk).length,
      };
    });

    // Top 5 Customers by Invoiced Revenue
    const customerMap = new Map<string, { name: string; value: number; count: number }>();
    for (const i of salesInvCurrent) {
      const name = i.customer?.name || i.parties?.buyer?.name || 'Walk-in / Unlinked';
      const cur = customerMap.get(name) || { name, value: 0, count: 0 };
      cur.value = r2(cur.value + invVal(i));
      cur.count += 1;
      customerMap.set(name, cur);
    }
    const topCustomers = Array.from(customerMap.values())
      .sort((a, b) => (money ? b.value - a.value : b.count - a.count))
      .slice(0, 5)
      .map(c => ({ name: c.name, value: money ? c.value : c.count, count: c.count }));

    // Top 5 Suppliers by PO Spend
    const supplierMap = new Map<string, { name: string; value: number; count: number }>();
    for (const po of purchaseOrders) {
      const name = po.supplier?.name || 'Unknown Supplier';
      const cur = supplierMap.get(name) || { name, value: 0, count: 0 };
      cur.value = r2(cur.value + Number(po.totalAmount || 0));
      cur.count += 1;
      supplierMap.set(name, cur);
    }
    const topSuppliers = Array.from(supplierMap.values())
      .sort((a, b) => (money ? b.value - a.value : b.count - a.count))
      .slice(0, 5)
      .map(s => ({ name: s.name, value: money ? s.value : s.count, count: s.count }));

    // AR / AP Ageing
    const ageingBuckets = [
      { bucket: 'Current', receivables: 0, payables: 0 },
      { bucket: '1–30 Days', receivables: 0, payables: 0 },
      { bucket: '31–60 Days', receivables: 0, payables: 0 },
      { bucket: '60+ Days', receivables: 0, payables: 0 },
    ];
    if (money) {
      for (const inv of unpaidInvoices) {
        const due = Math.max(0, Number(inv.totalAmount || 0) - Number(inv.amountPaid || 0));
        if (due <= 0) continue;
        const overdueDays = inv.dueDate ? Math.floor((now.getTime() - new Date(inv.dueDate).getTime()) / DAY) : 0;
        const idx = overdueDays <= 0 ? 0 : overdueDays <= 30 ? 1 : overdueDays <= 60 ? 2 : 3;
        if (inv.type === 'SALES') ageingBuckets[idx].receivables = r2(ageingBuckets[idx].receivables + due);
        else ageingBuckets[idx].payables = r2(ageingBuckets[idx].payables + due);
      }
    }

    // 2. Sales & CRM Funnel
    const wonQuotes = quotations.filter(q => q.stage === 'PO_RECEIVED').length;
    const closedQuotes = quotations.filter(q => q.stage === 'PO_RECEIVED' || q.stage === 'LOST_DECLINED').length;
    const quoteWinRate = closedQuotes > 0 ? r1((wonQuotes / closedQuotes) * 100) : null;

    const salesFunnel = [
      { stage: 'Enquiries', count: enquiries.length },
      { stage: 'Quotations', count: quotations.length },
      { stage: 'Sales Orders', count: salesOrders.filter(s => s.status !== 'CANCELLED').length },
      { stage: 'Tax Invoices', count: salesInvCurrent.length },
    ];

    const soStatusLabels: Record<string, string> = {
      DRAFT: 'Draft',
      APPROVED: 'Approved',
      IN_FULFILLMENT: 'In Fulfillment',
      FULFILLED: 'Fulfilled',
      ON_HOLD: 'On Hold',
      CANCELLED: 'Cancelled',
    };
    const soStatusCounts = Object.entries(soStatusLabels)
      .map(([k, label]) => ({
        status: k,
        name: label,
        count: salesOrders.filter(s => s.status === k).length,
      }))
      .filter(x => x.count > 0);

    const quotationStages = [
      { stage: 'ENQUIRY_RECEIVED', name: 'Enquiry Received' },
      { stage: 'QUOTATION_SENT', name: 'Quotation Sent' },
      { stage: 'UNDER_REVIEW', name: 'Under Review' },
      { stage: 'PO_RECEIVED', name: 'Won (PO Received)' },
      { stage: 'LOST_DECLINED', name: 'Lost / Declined' },
    ]
      .map(s => ({
        name: s.name,
        count: quotations.filter(q => q.stage === s.stage).length,
      }))
      .filter(x => x.count > 0);

    // 3. Production & OEE
    const woStatusLabels: Record<string, string> = {
      PLANNED: 'Planned',
      IN_PROGRESS: 'In Progress',
      COMPLETED: 'Completed',
      ON_HOLD: 'On Hold',
      CANCELLED: 'Cancelled',
    };
    const woStatusBreakdown = Object.entries(woStatusLabels)
      .map(([k, label]) => ({
        status: k,
        name: label,
        count: workOrders.filter(w => w.status === k).length,
      }))
      .filter(x => x.count > 0);

    const activeWorkOrders = workOrders.filter(w => w.status === 'PLANNED' || w.status === 'IN_PROGRESS').length;
    const totalApprovedFG = workOrders.reduce((s, w) => s + Number(w.fgApprovedQty || 0), 0);
    const totalReceivedFG = workOrders.reduce((s, w) => s + Number(w.fgReceivedQty || 0), 0);
    const firstPassYield = totalReceivedFG > 0 ? r1((totalApprovedFG / totalReceivedFG) * 100) : null;

    const productionTrend = monthKeys.map(mk => {
      const wos = workOrders.filter(w => monthKey(w.plannedStartDate || w.createdAt) === mk);
      return {
        month: mk,
        label: monthLabel(mk),
        planned: r2(wos.reduce((s, w) => s + Number(w.quantity || 0), 0)),
        approved: r2(wos.reduce((s, w) => s + Number(w.fgApprovedQty || 0), 0)),
        scrap: r2(wos.reduce((s, w) => s + Number(w.fgScrapQty || 0), 0)),
      };
    });

    // OEE aggregation across machine runs
    let oeePlanned = 0;
    let oeeRuntime = 0;
    let oeeIdeal = 0;
    let oeeEff = 0;
    let oeeCount = 0;
    let oeeGood = 0;
    const downtimeByCategory = new Map<string, number>();

    for (const run of machineRuns) {
      const fig = runFigures(run);
      oeePlanned += fig.plannedProduction;
      oeeRuntime += fig.runtime;
      oeeIdeal += fig.ideal;
      oeeEff += fig.effCount;
      oeeCount += fig.count;
      oeeGood += fig.good;
      for (const dt of run.downtimes || []) {
        const label = categoryLabel(dt.category);
        downtimeByCategory.set(label, (downtimeByCategory.get(label) || 0) + Number(dt.minutes || 0));
      }
    }

    const availability = oeePlanned > 0 ? r1((oeeRuntime / oeePlanned) * 100) : null;
    const performance = oeeIdeal > 0 ? r1((oeeEff / oeeIdeal) * 100) : null;
    const oeeQuality = oeeCount > 0 ? r1((oeeGood / oeeCount) * 100) : null;
    const overallOEE =
      availability !== null && performance !== null && oeeQuality !== null
        ? r1(((availability / 100) * (performance / 100) * (oeeQuality / 100)) * 100)
        : null;

    const downtimeBreakdown = Array.from(downtimeByCategory.entries())
      .map(([category, minutes]) => ({ category, minutes: Math.round(minutes) }))
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 6);

    // 4. Inventory & Procurement
    const activeStock = stockRows.filter(s => s.isActive);
    const totalStockValue = money ? r2(activeStock.reduce((s, r) => s + Number(r.value || 0), 0)) : null;
    const lowStockCount = activeStock.filter(
      s => s.reorderLevel > 0 && ['OUT', 'NOT_RELEASED', 'ALL_RESERVED', 'BELOW_REORDER'].includes(s.status)
    ).length;

    const stockHealthLabels: Record<string, string> = {
      OK: 'Healthy',
      BELOW_REORDER: 'Below Reorder',
      ALL_RESERVED: 'All Reserved',
      NOT_RELEASED: 'QC / Quarantine',
      OUT: 'Out of Stock',
    };
    const stockHealth = Object.entries(stockHealthLabels)
      .map(([k, label]) => ({
        status: k,
        name: label,
        count: activeStock.filter(s => s.status === k).length,
      }))
      .filter(x => x.count > 0);

    const typeMap = new Map<string, { type: string; items: number; onHand: number; value: number }>();
    for (const row of activeStock) {
      const t = row.productType || 'OTHER';
      const cur = typeMap.get(t) || { type: t.replace(/_/g, ' '), items: 0, onHand: 0, value: 0 };
      cur.items += 1;
      cur.onHand = r2(cur.onHand + Number(row.onHand || 0));
      cur.value = r2(cur.value + Number(row.value || 0));
      typeMap.set(t, cur);
    }
    const inventoryByType = Array.from(typeMap.values()).map(x => ({
      ...x,
      value: money ? x.value : x.items,
    }));

    const poStatusLabels: Record<string, string> = {
      DRAFT: 'Draft',
      PENDING_APPROVAL: 'Pending Approval',
      ORDERED: 'Ordered',
      PARTIALLY_RECEIVED: 'Partially Received',
      RECEIVED: 'Received',
    };
    const poStatusBreakdown = Object.entries(poStatusLabels)
      .map(([k, label]) => ({
        status: k,
        name: label,
        count: purchaseOrders.filter(p => p.status === k).length,
      }))
      .filter(x => x.count > 0);

    // 5. Quality & Workforce
    const qcTypes = ['INCOMING', 'IN_PROCESS', 'FINAL'] as const;
    const qualityByType = qcTypes.map(t => ({
      type: t.replace(/_/g, ' '),
      passed: qualityChecks.filter(q => q.type === t && q.status === 'PASSED').length,
      failed: qualityChecks.filter(q => q.type === t && q.status === 'FAILED').length,
      pending: qualityChecks.filter(q => q.type === t && q.status === 'PENDING').length,
    }));
    const qcCompleted = qualityChecks.filter(q => q.status === 'PASSED' || q.status === 'FAILED');
    const qcPassed = qcCompleted.filter(q => q.status === 'PASSED').length;
    const qcPassRate = qcCompleted.length > 0 ? r1((qcPassed / qcCompleted.length) * 100) : null;

    const deptMap = new Map<string, number>();
    for (const w of workers) {
      const dept = w.department || 'General';
      deptMap.set(dept, (deptMap.get(dept) || 0) + 1);
    }
    const workforceByDept = Array.from(deptMap.entries())
      .map(([department, count]) => ({ department, count }))
      .sort((a, b) => b.count - a.count);

    const attendanceSummary = [
      { status: 'Present', count: attendanceRecords.filter(a => a.status === 'PRESENT').length },
      { status: 'Half Day', count: attendanceRecords.filter(a => a.status === 'HALF_DAY').length },
      { status: 'Leave', count: attendanceRecords.filter(a => a.status === 'LEAVE').length },
      { status: 'Absent', count: attendanceRecords.filter(a => a.status === 'ABSENT').length },
    ].filter(x => x.count > 0);
    const totalOvertimeHours = r1(attendanceRecords.reduce((s, a) => s + Number(a.overtimeHours || 0), 0));

    return NextResponse.json({
      generatedAt: now.toISOString(),
      range,
      canViewFinance: money,
      kpis: {
        revenue: money ? totalRevenue : null,
        revenueChangePct: money ? revenueChangePct : null,
        procurementSpend: money ? totalSpend : null,
        openPOsCount: purchaseOrders.filter(p => ['DRAFT', 'PENDING_APPROVAL', 'ORDERED', 'PARTIALLY_RECEIVED'].includes(p.status)).length,
        openIndentsCount,
        pendingSOsCount: salesOrders.filter(s => ['DRAFT', 'APPROVED', 'IN_FULFILLMENT', 'ON_HOLD'].includes(s.status)).length,
        activeWorkOrders,
        firstPassYield,
        overallOEE,
        stockValue: totalStockValue,
        activeItemsCount: activeStock.length,
        lowStockCount,
        qcPassRate,
        openNCRs: nonConformances.length,
        receivables: money ? totalReceivables : null,
        payables: money ? totalPayables : null,
        activeWorkers: workers.length,
        quoteWinRate,
      },
      charts: {
        revenueVsSpend: revenueVsSpendSeries,
        salesFunnel,
        soStatusCounts,
        quotationStages,
        topCustomers,
        topSuppliers,
        ageingBuckets,
        woStatusBreakdown,
        productionTrend,
        oeeMetrics: {
          runsCount: machineRuns.length,
          overallOEE,
          availability,
          performance,
          quality: oeeQuality,
          downtimeBreakdown,
        },
        stockHealth,
        inventoryByType,
        poStatusBreakdown,
        qualityByType,
        ncrSummary: {
          totalOpen: nonConformances.length,
          critical: nonConformances.filter(n => n.severity === 'CRITICAL').length,
          major: nonConformances.filter(n => n.severity === 'MAJOR').length,
          minor: nonConformances.filter(n => n.severity === 'MINOR').length,
        },
        workforceByDept,
        attendanceSummary,
        totalOvertimeHours,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to compute analytics' }, { status: 500 });
  }
}
