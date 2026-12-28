export type SalesReportType =
  | 'sales-register'
  | 'daily-sales'
  | 'date-wise'
  | 'item-wise'
  | 'dc-party-wise'
  | 'sales-return';

export const SALES_REPORT_TYPES: { id: SalesReportType; label: string; shortLabel: string; description: string }[] = [
  {
    id: 'sales-register',
    label: 'Sales Register Report',
    shortLabel: 'Sales Register',
    description: 'Line-level sales transactions with invoice number, date, customer, item, quantity, taxable value, tax, and total amount.',
  },
  {
    id: 'daily-sales',
    label: 'Daily Sales Report',
    shortLabel: 'Daily Sales',
    description: 'Day-by-day summary of revenue, transaction counts, quantities, and average invoice value.',
  },
  {
    id: 'date-wise',
    label: 'Date-wise Sales Register',
    shortLabel: 'Date-wise Register',
    description: 'Chronological list of sales invoices and billing activity for quick verification and drill-down.',
  },
  {
    id: 'item-wise',
    label: 'Item-wise Sales Register',
    shortLabel: 'Item-wise Register',
    description: 'Product-grouped quantities sold, rates, taxable values, taxes, and sales frequency to identify top demand items.',
  },
  {
    id: 'dc-party-wise',
    label: 'Party-wise Delivery Challan Register',
    shortLabel: 'Party-wise DC',
    description: 'Customer-grouped delivery challans tracking dispatches, transporters, vehicle numbers, and invoicing status.',
  },
  {
    id: 'sales-return',
    label: 'Sales Return Register',
    shortLabel: 'Sales Return',
    description: 'Lists products returned by customers and credit adjustments with quantities, values, return dates, linked invoices, and financial impact.',
  },
];

export interface RawInvoiceItem {
  product?: { _id?: unknown; name?: string; sku?: string; uom?: string; hsnCode?: string } | unknown;
  description?: string;
  hsnCode?: string;
  quantity?: number;
  unitPrice?: number;
  taxableValue?: number;
  cgstRate?: number;
  cgstAmount?: number;
  sgstRate?: number;
  sgstAmount?: number;
  igstRate?: number;
  igstAmount?: number;
  totalAmount?: number;
}

export interface RawSalesInvoice {
  _id: unknown;
  invoiceNumber: string;
  date: Date | string;
  dueDate?: Date | string;
  status: string;
  customer?: { _id?: unknown; name?: string; code?: string; gstin?: string; city?: string; stateCode?: string } | unknown;
  parties?: { buyer?: { name?: string; gstin?: string; city?: string; stateCode?: string } };
  soNumber?: string;
  dcRef?: string;
  placeOfSupply?: string;
  items?: RawInvoiceItem[];
  charges?: { label: string; amount: number }[];
  tcsAmount?: number;
  subTotal?: number;
  totalCGST?: number;
  totalSGST?: number;
  totalIGST?: number;
  totalAmount?: number;
  amountPaid?: number;
  irn?: string;
  ewayBillNumber?: string;
}

export interface RawDeliveryChallanItem {
  productId?: unknown;
  description?: string;
  hsnCode?: string;
  quantity?: number;
  uom?: string;
  unitPrice?: number;
  taxableValue?: number;
}

export interface RawDeliveryChallan {
  _id: unknown;
  number: string;
  date: Date | string;
  soNumber?: string;
  customer?: { _id?: unknown; name?: string; code?: string; gstin?: string; city?: string; stateCode?: string } | unknown;
  customerName?: string;
  reason?: string;
  placeOfSupply?: string;
  transporterName?: string;
  vehicleNo?: string;
  lrNo?: string;
  status: string;
  invoiceNumber?: string;
  totalTaxable?: number;
  cogsValue?: number;
  items?: RawDeliveryChallanItem[];
}

export const r2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

function isoDay(d: Date | string): string {
  const dt = d instanceof Date ? d : new Date(d);
  return Number.isNaN(dt.getTime()) ? '' : dt.toISOString().slice(0, 10);
}

function resolveCustomer(inv: Pick<RawSalesInvoice, 'customer' | 'parties'>) {
  const c = inv.customer && typeof inv.customer === 'object' ? (inv.customer as Record<string, unknown>) : null;
  const buyer = inv.parties?.buyer;
  return {
    customerId: c?._id ? String(c._id) : '',
    customerName: String(c?.name || buyer?.name || 'Walk-in / Unlinked'),
    customerCode: String(c?.code || ''),
    customerGstin: String(c?.gstin || buyer?.gstin || ''),
    customerCity: String(c?.city || buyer?.city || ''),
  };
}

function resolveProduct(item: RawInvoiceItem) {
  const p = item.product && typeof item.product === 'object' ? (item.product as Record<string, unknown>) : null;
  const productId = p?._id ? String(p._id) : item.product ? String(item.product) : '';
  const name = String(p?.name || item.description || 'Item / Service');
  const sku = String(p?.sku || '');
  const uom = String(p?.uom || '');
  const hsnCode = String(item.hsnCode || p?.hsnCode || '');
  return { productId, productName: name, sku, uom, hsnCode };
}

function matchesSearch(haystackParts: (string | undefined | null)[], q?: string): boolean {
  const term = (q || '').trim().toLowerCase();
  if (!term) return true;
  const words = term.split(/\s+/).filter(Boolean);
  const text = haystackParts.filter(Boolean).join(' ').toLowerCase();
  return words.every(w => text.includes(w));
}

export interface SalesRegisterRow {
  invoiceId: string;
  invoiceNumber: string;
  date: string;
  customerId: string;
  customerName: string;
  customerCode: string;
  customerGstin: string;
  soNumber: string;
  dcRef: string;
  status: string;
  productId: string;
  sku: string;
  itemName: string;
  hsnCode: string;
  uom: string;
  quantity: number;
  rate: number;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  taxAmount: number;
  totalAmount: number;
}

export function buildSalesRegister(
  invoices: RawSalesInvoice[],
  opts: { productId?: string; q?: string } = {}
) {
  const rows: SalesRegisterRow[] = [];
  const matchedInvoiceIds = new Set<string>();
  let uniqueInvoicesTotal = 0;
  let uniqueInvoicesSubTotal = 0;
  let uniqueInvoicesTax = 0;
  let uniqueInvoicesCharges = 0;
  let uniqueInvoicesTcs = 0;

  for (const inv of invoices) {
    const cust = resolveCustomer(inv);
    const invId = String(inv._id);
    const dateStr = isoDay(inv.date);
    const items = inv.items?.length ? inv.items : [{ description: 'Invoice Charge / Summary', quantity: 1, unitPrice: inv.subTotal || 0, taxableValue: inv.subTotal || 0, cgstAmount: inv.totalCGST || 0, sgstAmount: inv.totalSGST || 0, igstAmount: inv.totalIGST || 0, totalAmount: inv.totalAmount || 0 }];

    let invHasRow = false;
    for (const item of items) {
      const prod = resolveProduct(item);
      if (opts.productId && prod.productId !== opts.productId) continue;

      if (
        !matchesSearch(
          [
            inv.invoiceNumber,
            inv.soNumber,
            inv.dcRef,
            cust.customerName,
            cust.customerCode,
            cust.customerGstin,
            prod.productName,
            prod.sku,
            prod.hsnCode,
          ],
          opts.q
        )
      ) {
        continue;
      }

      const qty = Number(item.quantity || 0);
      const taxable = r2(Number(item.taxableValue ?? qty * Number(item.unitPrice || 0)));
      const cgst = r2(Number(item.cgstAmount || 0));
      const sgst = r2(Number(item.sgstAmount || 0));
      const igst = r2(Number(item.igstAmount || 0));
      const tax = r2(cgst + sgst + igst);
      const total = r2(Number(item.totalAmount ?? taxable + tax));

      rows.push({
        invoiceId: invId,
        invoiceNumber: inv.invoiceNumber,
        date: dateStr,
        customerId: cust.customerId,
        customerName: cust.customerName,
        customerCode: cust.customerCode,
        customerGstin: cust.customerGstin,
        soNumber: inv.soNumber || '',
        dcRef: inv.dcRef || '',
        status: inv.status,
        productId: prod.productId,
        sku: prod.sku,
        itemName: prod.productName,
        hsnCode: prod.hsnCode,
        uom: prod.uom,
        quantity: qty,
        rate: r2(Number(item.unitPrice || 0)),
        taxableValue: taxable,
        cgstAmount: cgst,
        sgstAmount: sgst,
        igstAmount: igst,
        taxAmount: tax,
        totalAmount: total,
      });
      invHasRow = true;
    }

    if (invHasRow && !matchedInvoiceIds.has(invId)) {
      matchedInvoiceIds.add(invId);
      uniqueInvoicesSubTotal = r2(uniqueInvoicesSubTotal + Number(inv.subTotal || 0));
      uniqueInvoicesTax = r2(
        uniqueInvoicesTax + Number(inv.totalCGST || 0) + Number(inv.totalSGST || 0) + Number(inv.totalIGST || 0)
      );
      uniqueInvoicesCharges = r2(
        uniqueInvoicesCharges + (inv.charges || []).reduce((s, c) => s + Number(c.amount || 0), 0)
      );
      uniqueInvoicesTcs = r2(uniqueInvoicesTcs + Number(inv.tcsAmount || 0));
      uniqueInvoicesTotal = r2(uniqueInvoicesTotal + Number(inv.totalAmount || 0));
    }
  }

  const lineTotals = rows.reduce(
    (acc, r) => ({
      quantity: r2(acc.quantity + r.quantity),
      taxableValue: r2(acc.taxableValue + r.taxableValue),
      cgstAmount: r2(acc.cgstAmount + r.cgstAmount),
      sgstAmount: r2(acc.sgstAmount + r.sgstAmount),
      igstAmount: r2(acc.igstAmount + r.igstAmount),
      taxAmount: r2(acc.taxAmount + r.taxAmount),
      totalAmount: r2(acc.totalAmount + r.totalAmount),
    }),
    { quantity: 0, taxableValue: 0, cgstAmount: 0, sgstAmount: 0, igstAmount: 0, taxAmount: 0, totalAmount: 0 }
  );

  return {
    rows,
    summary: {
      invoiceCount: matchedInvoiceIds.size,
      lineCount: rows.length,
      totalQuantity: lineTotals.quantity,
      lineTaxable: lineTotals.taxableValue,
      lineTax: lineTotals.taxAmount,
      lineTotal: lineTotals.totalAmount,
      cgstAmount: lineTotals.cgstAmount,
      sgstAmount: lineTotals.sgstAmount,
      igstAmount: lineTotals.igstAmount,
      invoiceSubTotal: uniqueInvoicesSubTotal,
      invoiceTax: uniqueInvoicesTax,
      invoiceCharges: uniqueInvoicesCharges,
      invoiceTcs: uniqueInvoicesTcs,
      invoiceGrandTotal: uniqueInvoicesTotal,
    },
  };
}

export interface DailySalesRow {
  date: string;
  invoiceCount: number;
  customerCount: number;
  totalQuantity: number;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  taxAmount: number;
  tcsAmount: number;
  totalAmount: number;
  paidAmount: number;
  avgInvoiceValue: number;
}

export function buildDailySalesReport(invoices: RawSalesInvoice[], q?: string) {
  const dayMap = new Map<
    string,
    {
      date: string;
      invoiceCount: number;
      customers: Set<string>;
      totalQuantity: number;
      taxableValue: number;
      cgstAmount: number;
      sgstAmount: number;
      igstAmount: number;
      taxAmount: number;
      tcsAmount: number;
      totalAmount: number;
      paidAmount: number;
    }
  >();

  for (const inv of invoices) {
    const cust = resolveCustomer(inv);
    if (!matchesSearch([inv.invoiceNumber, inv.soNumber, cust.customerName, cust.customerCode], q)) continue;

    const date = isoDay(inv.date);
    if (!date) continue;

    const cur = dayMap.get(date) || {
      date,
      invoiceCount: 0,
      customers: new Set<string>(),
      totalQuantity: 0,
      taxableValue: 0,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      taxAmount: 0,
      tcsAmount: 0,
      totalAmount: 0,
      paidAmount: 0,
    };

    const qty = (inv.items || []).reduce((s, it) => s + Number(it.quantity || 0), 0);
    const cgst = Number(inv.totalCGST || 0);
    const sgst = Number(inv.totalSGST || 0);
    const igst = Number(inv.totalIGST || 0);

    cur.invoiceCount += 1;
    if (cust.customerId || cust.customerName) cur.customers.add(cust.customerId || cust.customerName);
    cur.totalQuantity = r2(cur.totalQuantity + qty);
    cur.taxableValue = r2(cur.taxableValue + Number(inv.subTotal || 0));
    cur.cgstAmount = r2(cur.cgstAmount + cgst);
    cur.sgstAmount = r2(cur.sgstAmount + sgst);
    cur.igstAmount = r2(cur.igstAmount + igst);
    cur.taxAmount = r2(cur.taxAmount + cgst + sgst + igst);
    cur.tcsAmount = r2(cur.tcsAmount + Number(inv.tcsAmount || 0));
    cur.totalAmount = r2(cur.totalAmount + Number(inv.totalAmount || 0));
    cur.paidAmount = r2(cur.paidAmount + Number(inv.amountPaid || 0));

    dayMap.set(date, cur);
  }

  const rows: DailySalesRow[] = Array.from(dayMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(d => ({
      date: d.date,
      invoiceCount: d.invoiceCount,
      customerCount: d.customers.size,
      totalQuantity: d.totalQuantity,
      taxableValue: d.taxableValue,
      cgstAmount: d.cgstAmount,
      sgstAmount: d.sgstAmount,
      igstAmount: d.igstAmount,
      taxAmount: d.taxAmount,
      tcsAmount: d.tcsAmount,
      totalAmount: d.totalAmount,
      paidAmount: d.paidAmount,
      avgInvoiceValue: d.invoiceCount ? r2(d.totalAmount / d.invoiceCount) : 0,
    }));

  const totals = rows.reduce(
    (acc, r) => ({
      daysCount: rows.length,
      invoiceCount: acc.invoiceCount + r.invoiceCount,
      totalQuantity: r2(acc.totalQuantity + r.totalQuantity),
      taxableValue: r2(acc.taxableValue + r.taxableValue),
      taxAmount: r2(acc.taxAmount + r.taxAmount),
      tcsAmount: r2(acc.tcsAmount + r.tcsAmount),
      totalAmount: r2(acc.totalAmount + r.totalAmount),
      paidAmount: r2(acc.paidAmount + r.paidAmount),
    }),
    { daysCount: 0, invoiceCount: 0, totalQuantity: 0, taxableValue: 0, taxAmount: 0, tcsAmount: 0, totalAmount: 0, paidAmount: 0 }
  );

  return {
    rows,
    summary: {
      ...totals,
      avgDailyRevenue: rows.length ? r2(totals.totalAmount / rows.length) : 0,
    },
  };
}

export interface DateWiseInvoiceRow {
  invoiceId: string;
  invoiceNumber: string;
  date: string;
  dueDate: string;
  customerId: string;
  customerName: string;
  customerCode: string;
  customerGstin: string;
  soNumber: string;
  dcRef: string;
  placeOfSupply: string;
  itemCount: number;
  totalQuantity: number;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  taxAmount: number;
  tcsAmount: number;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
  status: string;
  items: {
    productId: string;
    sku: string;
    itemName: string;
    hsnCode: string;
    uom: string;
    quantity: number;
    rate: number;
    taxableValue: number;
    taxAmount: number;
    totalAmount: number;
  }[];
}

export function buildDateWiseSalesRegister(invoices: RawSalesInvoice[], q?: string) {
  const rows: DateWiseInvoiceRow[] = [];

  const sorted = [...invoices].sort((a, b) => {
    const da = isoDay(a.date);
    const db = isoDay(b.date);
    if (da !== db) return da.localeCompare(db);
    return String(a.invoiceNumber).localeCompare(String(b.invoiceNumber));
  });

  for (const inv of sorted) {
    const cust = resolveCustomer(inv);
    const itemNames = (inv.items || []).map(it => resolveProduct(it).productName);
    if (
      !matchesSearch(
        [inv.invoiceNumber, inv.soNumber, inv.dcRef, cust.customerName, cust.customerCode, cust.customerGstin, ...itemNames],
        q
      )
    ) {
      continue;
    }

    const mappedItems = (inv.items || []).map(it => {
      const p = resolveProduct(it);
      const tax = r2(Number(it.cgstAmount || 0) + Number(it.sgstAmount || 0) + Number(it.igstAmount || 0));
      return {
        productId: p.productId,
        sku: p.sku,
        itemName: p.productName,
        hsnCode: p.hsnCode,
        uom: p.uom,
        quantity: Number(it.quantity || 0),
        rate: r2(Number(it.unitPrice || 0)),
        taxableValue: r2(Number(it.taxableValue || 0)),
        taxAmount: tax,
        totalAmount: r2(Number(it.totalAmount || 0)),
      };
    });

    const totalQty = r2(mappedItems.reduce((s, it) => s + it.quantity, 0));
    const cgst = r2(Number(inv.totalCGST || 0));
    const sgst = r2(Number(inv.totalSGST || 0));
    const igst = r2(Number(inv.totalIGST || 0));
    const taxAmount = r2(cgst + sgst + igst);
    const totalAmount = r2(Number(inv.totalAmount || 0));
    const amountPaid = r2(Number(inv.amountPaid || 0));
    const balanceDue = r2(Math.max(0, totalAmount - amountPaid));

    rows.push({
      invoiceId: String(inv._id),
      invoiceNumber: inv.invoiceNumber,
      date: isoDay(inv.date),
      dueDate: inv.dueDate ? isoDay(inv.dueDate) : '',
      customerId: cust.customerId,
      customerName: cust.customerName,
      customerCode: cust.customerCode,
      customerGstin: cust.customerGstin,
      soNumber: inv.soNumber || '',
      dcRef: inv.dcRef || '',
      placeOfSupply: inv.placeOfSupply || '',
      itemCount: mappedItems.length,
      totalQuantity: totalQty,
      taxableValue: r2(Number(inv.subTotal || 0)),
      cgstAmount: cgst,
      sgstAmount: sgst,
      igstAmount: igst,
      taxAmount,
      tcsAmount: r2(Number(inv.tcsAmount || 0)),
      totalAmount,
      amountPaid,
      balanceDue,
      status: inv.status,
      items: mappedItems,
    });
  }

  const summary = rows.reduce(
    (acc, r) => ({
      invoiceCount: acc.invoiceCount + 1,
      totalQuantity: r2(acc.totalQuantity + r.totalQuantity),
      taxableValue: r2(acc.taxableValue + r.taxableValue),
      taxAmount: r2(acc.taxAmount + r.taxAmount),
      tcsAmount: r2(acc.tcsAmount + r.tcsAmount),
      totalAmount: r2(acc.totalAmount + r.totalAmount),
      amountPaid: r2(acc.amountPaid + r.amountPaid),
      balanceDue: r2(acc.balanceDue + r.balanceDue),
    }),
    { invoiceCount: 0, totalQuantity: 0, taxableValue: 0, taxAmount: 0, tcsAmount: 0, totalAmount: 0, amountPaid: 0, balanceDue: 0 }
  );

  return { rows, summary };
}

export interface ItemWiseSalesRow {
  key: string;
  productId: string;
  sku: string;
  itemName: string;
  hsnCode: string;
  uom: string;
  invoiceCount: number;
  lineCount: number;
  totalQuantity: number;
  minRate: number;
  maxRate: number;
  avgRate: number;
  taxableValue: number;
  taxAmount: number;
  totalAmount: number;
  sharePct: number;
  lastSoldDate: string;
}

export function buildItemWiseSalesRegister(
  invoices: RawSalesInvoice[],
  opts: { productId?: string; q?: string } = {}
) {
  const map = new Map<
    string,
    {
      key: string;
      productId: string;
      sku: string;
      itemName: string;
      hsnCode: string;
      uom: string;
      invoices: Set<string>;
      lineCount: number;
      totalQuantity: number;
      minRate: number;
      maxRate: number;
      taxableValue: number;
      taxAmount: number;
      totalAmount: number;
      lastSoldDate: string;
    }
  >();

  for (const inv of invoices) {
    const dateStr = isoDay(inv.date);
    const invId = String(inv._id);
    for (const item of inv.items || []) {
      const prod = resolveProduct(item);
      if (opts.productId && prod.productId !== opts.productId) continue;

      if (!matchesSearch([prod.productName, prod.sku, prod.hsnCode, inv.invoiceNumber], opts.q)) continue;

      const key = prod.productId || `${prod.productName}::${prod.hsnCode}`;
      const qty = Number(item.quantity || 0);
      const rate = Number(item.unitPrice || 0);
      const taxable = Number(item.taxableValue ?? qty * rate);
      const tax = Number(item.cgstAmount || 0) + Number(item.sgstAmount || 0) + Number(item.igstAmount || 0);
      const total = Number(item.totalAmount ?? taxable + tax);

      const cur = map.get(key) || {
        key,
        productId: prod.productId,
        sku: prod.sku,
        itemName: prod.productName,
        hsnCode: prod.hsnCode,
        uom: prod.uom,
        invoices: new Set<string>(),
        lineCount: 0,
        totalQuantity: 0,
        minRate: rate,
        maxRate: rate,
        taxableValue: 0,
        taxAmount: 0,
        totalAmount: 0,
        lastSoldDate: dateStr,
      };

      cur.invoices.add(invId);
      cur.lineCount += 1;
      cur.totalQuantity = r2(cur.totalQuantity + qty);
      if (rate > 0 && (cur.minRate === 0 || rate < cur.minRate)) cur.minRate = rate;
      if (rate > cur.maxRate) cur.maxRate = rate;
      cur.taxableValue = r2(cur.taxableValue + taxable);
      cur.taxAmount = r2(cur.taxAmount + tax);
      cur.totalAmount = r2(cur.totalAmount + total);
      if (dateStr > cur.lastSoldDate) cur.lastSoldDate = dateStr;

      map.set(key, cur);
    }
  }

  const grandTotal = Array.from(map.values()).reduce((s, x) => r2(s + x.totalAmount), 0);

  const rows: ItemWiseSalesRow[] = Array.from(map.values())
    .sort((a, b) => b.totalAmount - a.totalAmount)
    .map(x => ({
      key: x.key,
      productId: x.productId,
      sku: x.sku,
      itemName: x.itemName,
      hsnCode: x.hsnCode,
      uom: x.uom,
      invoiceCount: x.invoices.size,
      lineCount: x.lineCount,
      totalQuantity: x.totalQuantity,
      minRate: r2(x.minRate),
      maxRate: r2(x.maxRate),
      avgRate: x.totalQuantity ? r2(x.taxableValue / x.totalQuantity) : 0,
      taxableValue: x.taxableValue,
      taxAmount: x.taxAmount,
      totalAmount: x.totalAmount,
      sharePct: grandTotal ? r2((x.totalAmount / grandTotal) * 100) : 0,
      lastSoldDate: x.lastSoldDate,
    }));

  const summary = rows.reduce(
    (acc, r) => ({
      itemCount: rows.length,
      totalQuantity: r2(acc.totalQuantity + r.totalQuantity),
      taxableValue: r2(acc.taxableValue + r.taxableValue),
      taxAmount: r2(acc.taxAmount + r.taxAmount),
      totalAmount: r2(acc.totalAmount + r.totalAmount),
      totalInvoices: acc.totalInvoices + r.lineCount,
    }),
    { itemCount: 0, totalQuantity: 0, taxableValue: 0, taxAmount: 0, totalAmount: 0, totalInvoices: 0 }
  );

  return { rows, summary };
}

export interface PartyDCDetailRow {
  challanId: string;
  number: string;
  date: string;
  soNumber: string;
  reason: string;
  placeOfSupply: string;
  transporterName: string;
  vehicleNo: string;
  lrNo: string;
  itemCount: number;
  totalQuantity: number;
  totalTaxable: number;
  status: string;
  invoiceNumber: string;
}

export interface PartyDCSummaryRow {
  customerId: string;
  customerName: string;
  customerCode: string;
  customerGstin: string;
  customerCity: string;
  challanCount: number;
  issuedCount: number;
  invoicedCount: number;
  cancelledCount: number;
  totalQuantity: number;
  totalTaxable: number;
  totalCogs: number;
  lastDispatchDate: string;
  challans: PartyDCDetailRow[];
}

export function buildPartyWiseDCRegister(challans: RawDeliveryChallan[], q?: string) {
  const partyMap = new Map<string, PartyDCSummaryRow>();

  const sorted = [...challans].sort((a, b) => {
    const da = isoDay(a.date);
    const db = isoDay(b.date);
    if (da !== db) return db.localeCompare(da);
    return String(b.number).localeCompare(String(a.number));
  });

  for (const dc of sorted) {
    const c = dc.customer && typeof dc.customer === 'object' ? (dc.customer as Record<string, unknown>) : null;
    const customerId = c?._id ? String(c._id) : dc.customer ? String(dc.customer) : '';
    const customerName = String(c?.name || dc.customerName || 'Unknown Party');
    const customerCode = String(c?.code || '');
    const customerGstin = String(c?.gstin || '');
    const customerCity = String(c?.city || '');

    if (
      !matchesSearch(
        [dc.number, dc.soNumber, dc.invoiceNumber, dc.transporterName, dc.vehicleNo, dc.lrNo, customerName, customerCode, customerGstin],
        q
      )
    ) {
      continue;
    }

    const partyKey = customerId || customerName;
    const dateStr = isoDay(dc.date);
    const items = dc.items || [];
    const qty = r2(items.reduce((s, it) => s + Number(it.quantity || 0), 0));
    const taxable = r2(Number(dc.totalTaxable ?? items.reduce((s, it) => s + Number(it.taxableValue || 0), 0)));
    const cogs = r2(Number(dc.cogsValue || 0));

    const cur = partyMap.get(partyKey) || {
      customerId,
      customerName,
      customerCode,
      customerGstin,
      customerCity,
      challanCount: 0,
      issuedCount: 0,
      invoicedCount: 0,
      cancelledCount: 0,
      totalQuantity: 0,
      totalTaxable: 0,
      totalCogs: 0,
      lastDispatchDate: dateStr,
      challans: [],
    };

    cur.challanCount += 1;
    if (dc.status === 'ISSUED') cur.issuedCount += 1;
    else if (dc.status === 'INVOICED') cur.invoicedCount += 1;
    else if (dc.status === 'CANCELLED') cur.cancelledCount += 1;

    cur.totalQuantity = r2(cur.totalQuantity + qty);
    cur.totalTaxable = r2(cur.totalTaxable + taxable);
    cur.totalCogs = r2(cur.totalCogs + cogs);
    if (dateStr > cur.lastDispatchDate) cur.lastDispatchDate = dateStr;

    cur.challans.push({
      challanId: String(dc._id),
      number: dc.number,
      date: dateStr,
      soNumber: dc.soNumber || '',
      reason: dc.reason || 'SUPPLY',
      placeOfSupply: dc.placeOfSupply || '',
      transporterName: dc.transporterName || '',
      vehicleNo: dc.vehicleNo || '',
      lrNo: dc.lrNo || '',
      itemCount: items.length,
      totalQuantity: qty,
      totalTaxable: taxable,
      status: dc.status,
      invoiceNumber: dc.invoiceNumber || '',
    });

    partyMap.set(partyKey, cur);
  }

  const rows = Array.from(partyMap.values()).sort((a, b) => b.totalTaxable - a.totalTaxable);

  const summary = rows.reduce(
    (acc, r) => ({
      partyCount: rows.length,
      challanCount: acc.challanCount + r.challanCount,
      issuedCount: acc.issuedCount + r.issuedCount,
      invoicedCount: acc.invoicedCount + r.invoicedCount,
      cancelledCount: acc.cancelledCount + r.cancelledCount,
      totalQuantity: r2(acc.totalQuantity + r.totalQuantity),
      totalTaxable: r2(acc.totalTaxable + r.totalTaxable),
      totalCogs: r2(acc.totalCogs + r.totalCogs),
    }),
    { partyCount: 0, challanCount: 0, issuedCount: 0, invoicedCount: 0, cancelledCount: 0, totalQuantity: 0, totalTaxable: 0, totalCogs: 0 }
  );

  return { rows, summary };
}

export interface RawSalesReturnVoucher {
  _id: unknown;
  number: string;
  date: Date | string;
  partyId?: unknown;
  partyName?: string;
  refDoc?: { kind?: string; number?: string; date?: Date | string };
  noteDetails?: {
    reason?: string;
    originalDate?: Date | string;
    rateDiff?: { quantity?: number; billedRate?: number; actualRate?: number };
    partyNoteNo?: string;
    partyNoteDate?: Date | string;
  };
  taxableAmount?: number;
  gstPercent?: number;
  gstAmount?: number;
  amount: number;
  narration?: string;
  status: string;
}

const REASON_LABELS: Record<string, string> = {
  SALES_RETURN: 'Sales return',
  POST_SALE_DISCOUNT: 'Post-sale discount',
  RATE_DIFFERENCE: 'Rate difference',
  DEFICIENCY: 'Deficiency in goods or services',
  CORRECTION: 'Correction in invoice',
  CHANGE_POS: 'Change in place of supply',
  PROVISIONAL: 'Finalisation of provisional assessment',
  OTHERS: 'Others',
};

export interface SalesReturnItemDetail {
  productId: string;
  sku: string;
  itemName: string;
  hsnCode: string;
  uom: string;
  billedQty: number;
  unitPrice: number;
  taxableValue: number;
  totalAmount: number;
}

export interface SalesReturnRow {
  voucherId: string;
  returnNumber: string;
  returnDate: string;
  customerId: string;
  customerName: string;
  customerCode: string;
  customerGstin: string;
  reasonCode: string;
  reasonLabel: string;
  invoiceNumber: string;
  invoiceDate: string;
  soNumber: string;
  dcRef: string;
  partyNoteNo: string;
  partyNoteDate: string;
  productsSummary: string;
  quantity: number;
  uom: string;
  taxableAmount: number;
  gstPercent: number;
  gstAmount: number;
  totalAmount: number;
  invoiceTotal: number;
  narration: string;
  status: string;
  items: SalesReturnItemDetail[];
}

export function buildSalesReturnRegister(
  vouchers: RawSalesReturnVoucher[],
  invoicesByNumber: Map<string, RawSalesInvoice>,
  opts: { customerId?: string; productId?: string; reason?: string; q?: string } = {}
) {
  const rows: SalesReturnRow[] = [];
  const uniqueCustomers = new Set<string>();
  const uniqueInvoices = new Set<string>();
  let totalOriginalInvoiceValue = 0;

  for (const v of vouchers) {
    const invNum = String(v.refDoc?.number || '').trim();
    const inv = invNum ? invoicesByNumber.get(invNum) : undefined;
    const invCust = inv ? resolveCustomer(inv) : null;

    const customerId = v.partyId ? String(v.partyId) : invCust?.customerId || '';
    const customerName = String(v.partyName || invCust?.customerName || 'Unknown Customer');
    const customerCode = invCust?.customerCode || '';
    const customerGstin = invCust?.customerGstin || '';

    if (opts.customerId && customerId !== opts.customerId) continue;

    const reasonCode = String(v.noteDetails?.reason || 'OTHERS').toUpperCase();
    if (opts.reason && opts.reason !== 'ALL' && reasonCode !== opts.reason.toUpperCase()) continue;

    const reasonLabel = REASON_LABELS[reasonCode] || reasonCode.replace(/_/g, ' ');

    const invItems: SalesReturnItemDetail[] = (inv?.items || []).map(it => {
      const prod = resolveProduct(it);
      return {
        productId: prod.productId,
        sku: prod.sku,
        itemName: prod.productName,
        hsnCode: prod.hsnCode,
        uom: prod.uom,
        billedQty: Number(it.quantity || 0),
        unitPrice: r2(Number(it.unitPrice || 0)),
        taxableValue: r2(Number(it.taxableValue || 0)),
        totalAmount: r2(Number(it.totalAmount || 0)),
      };
    });

    if (opts.productId && !invItems.some(it => it.productId === opts.productId)) continue;

    const taxable = r2(
      Number(v.taxableAmount ?? (Number(v.amount || 0) - Number(v.gstAmount || 0)))
    );
    const gstAmount = r2(Number(v.gstAmount ?? Math.max(0, Number(v.amount || 0) - taxable)));
    const totalAmount = r2(Number(v.amount || taxable + gstAmount));

    const rateDiffQty = Number(v.noteDetails?.rateDiff?.quantity || 0);
    let quantity = 0;
    let uom = '';
    if (rateDiffQty > 0) {
      quantity = r2(rateDiffQty);
      uom = invItems[0]?.uom || '';
    } else if (invItems.length === 1 && invItems[0].unitPrice > 0) {
      const ratio = taxable / (invItems[0].taxableValue || invItems[0].unitPrice * invItems[0].billedQty || 1);
      quantity = ratio > 0 && ratio <= 1.01
        ? r2(invItems[0].billedQty * Math.min(1, ratio))
        : invItems[0].billedQty;
      uom = invItems[0].uom;
    } else if (invItems.length > 0) {
      quantity = r2(invItems.reduce((s, it) => s + it.billedQty, 0));
      const units = new Set(invItems.map(it => it.uom).filter(Boolean));
      uom = units.size === 1 ? [...units][0] : '';
    }

    const productsSummary = invItems.length
      ? invItems.map(it => `${it.itemName}${it.sku ? ` (${it.sku})` : ''}`).join(', ')
      : v.narration || 'Credit adjustment';

    const partyNoteNo = String(v.noteDetails?.partyNoteNo || '');
    const soNumber = String(inv?.soNumber || '');
    const dcRef = String(inv?.dcRef || '');

    if (
      !matchesSearch(
        [
          v.number,
          invNum,
          soNumber,
          dcRef,
          partyNoteNo,
          customerName,
          customerCode,
          customerGstin,
          reasonLabel,
          productsSummary,
          v.narration,
        ],
        opts.q
      )
    ) {
      continue;
    }

    if (customerId || customerName) uniqueCustomers.add(customerId || customerName);
    if (inv && !uniqueInvoices.has(invNum)) {
      uniqueInvoices.add(invNum);
      totalOriginalInvoiceValue = r2(totalOriginalInvoiceValue + Number(inv.totalAmount || 0));
    }

    rows.push({
      voucherId: String(v._id),
      returnNumber: v.number,
      returnDate: isoDay(v.date),
      customerId,
      customerName,
      customerCode,
      customerGstin,
      reasonCode,
      reasonLabel,
      invoiceNumber: invNum,
      invoiceDate: v.noteDetails?.originalDate
        ? isoDay(v.noteDetails.originalDate)
        : inv
          ? isoDay(inv.date)
          : '',
      soNumber,
      dcRef,
      partyNoteNo,
      partyNoteDate: v.noteDetails?.partyNoteDate ? isoDay(v.noteDetails.partyNoteDate) : '',
      productsSummary,
      quantity,
      uom,
      taxableAmount: taxable,
      gstPercent: Number(v.gstPercent || 0),
      gstAmount,
      totalAmount,
      invoiceTotal: r2(Number(inv?.totalAmount || 0)),
      narration: String(v.narration || ''),
      status: v.status,
      items: invItems,
    });
  }

  const summary = rows.reduce(
    (acc, r) => ({
      returnCount: acc.returnCount + 1,
      customerCount: uniqueCustomers.size,
      invoiceCount: uniqueInvoices.size,
      totalQuantity: r2(acc.totalQuantity + r.quantity),
      taxableAmount: r2(acc.taxableAmount + r.taxableAmount),
      gstAmount: r2(acc.gstAmount + r.gstAmount),
      totalAmount: r2(acc.totalAmount + r.totalAmount),
      originalInvoiceTotal: totalOriginalInvoiceValue,
    }),
    {
      returnCount: 0,
      customerCount: 0,
      invoiceCount: 0,
      totalQuantity: 0,
      taxableAmount: 0,
      gstAmount: 0,
      totalAmount: 0,
      originalInvoiceTotal: 0,
    }
  );

  return { rows, summary };
}
