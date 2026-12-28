export type DCReportType = 'dc-register' | 'item-wise' | 'party-wise';

export const DC_REPORT_TYPES: {
  id: DCReportType;
  label: string;
  shortLabel: string;
  description: string;
}[] = [
  {
    id: 'dc-register',
    label: 'Delivery Challan Register',
    shortLabel: 'Challan Register',
    description:
      'Tracks all goods dispatched on delivery challans, highlighting pending challans not yet converted to invoices, transport details, and dispatch age.',
  },
  {
    id: 'item-wise',
    label: 'Item-wise Delivery Challan Register',
    shortLabel: 'Item-wise DC',
    description:
      'Groups dispatched items across delivery challans, comparing quantities and taxable value pending invoicing vs already invoiced.',
  },
  {
    id: 'party-wise',
    label: 'Party-wise Delivery Challan Register',
    shortLabel: 'Party-wise DC',
    description:
      'Groups delivery challans by customer to monitor uninvoiced dispatch exposure, open challans, and dispatch history per party.',
  },
];

export const DC_REASON_LABELS: Record<string, string> = {
  SUPPLY: 'Supply',
  JOB_WORK: 'Job Work',
  SALE_ON_APPROVAL: 'Sale on Approval',
  OTHER: 'Other',
};

export interface ProductMeta {
  sku?: string;
  name?: string;
  uom?: string;
  hsnCode?: string;
}

export interface RawDCItem {
  productId?: unknown;
  product?: unknown;
  description?: string;
  hsnCode?: string;
  quantity?: number;
  uom?: string;
  unitPrice?: number;
  taxableValue?: number;
}

export interface RawDC {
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
  items?: RawDCItem[];
}

export const r2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

function isoDay(d: Date | string): string {
  const dt = d instanceof Date ? d : new Date(d);
  return Number.isNaN(dt.getTime()) ? '' : dt.toISOString().slice(0, 10);
}

function matchesSearch(haystackParts: (string | undefined | null)[], q?: string): boolean {
  const term = (q || '').trim().toLowerCase();
  if (!term) return true;
  const words = term.split(/\s+/).filter(Boolean);
  const text = haystackParts.filter(Boolean).join(' ').toLowerCase();
  return words.every(w => text.includes(w));
}

function resolveCustomer(dc: RawDC) {
  const c = dc.customer && typeof dc.customer === 'object' ? (dc.customer as Record<string, unknown>) : null;
  return {
    customerId: c?._id ? String(c._id) : dc.customer ? String(dc.customer) : '',
    customerName: String(c?.name || dc.customerName || 'Unknown Party'),
    customerCode: String(c?.code || ''),
    customerGstin: String(c?.gstin || ''),
    customerCity: String(c?.city || ''),
  };
}

function resolveLineItem(it: RawDCItem, productMap?: Map<string, ProductMeta>) {
  const productId = it.productId ? String(it.productId) : it.product ? String(it.product) : '';
  const meta = productId ? productMap?.get(productId) : undefined;
  const itemName = String(meta?.name || it.description || 'Item');
  const sku = String(meta?.sku || '');
  const uom = String(it.uom || meta?.uom || '');
  const hsnCode = String(it.hsnCode || meta?.hsnCode || '');
  const quantity = Number(it.quantity || 0);
  const unitPrice = r2(Number(it.unitPrice || 0));
  const taxableValue = r2(Number(it.taxableValue ?? quantity * unitPrice));
  return { productId, sku, itemName, hsnCode, uom, quantity, unitPrice, taxableValue };
}

export interface DCRegisterLine {
  productId: string;
  sku: string;
  itemName: string;
  hsnCode: string;
  uom: string;
  quantity: number;
  unitPrice: number;
  taxableValue: number;
}

export interface DCRegisterRow {
  challanId: string;
  number: string;
  date: string;
  soNumber: string;
  customerId: string;
  customerName: string;
  customerCode: string;
  customerGstin: string;
  customerCity: string;
  reasonCode: string;
  reasonLabel: string;
  placeOfSupply: string;
  transporterName: string;
  vehicleNo: string;
  lrNo: string;
  itemCount: number;
  totalQuantity: number;
  totalTaxable: number;
  cogsValue: number;
  status: string;
  pendingInvoice: boolean;
  daysPending: number;
  invoiceNumber: string;
  itemsSummary: string;
  items: DCRegisterLine[];
}

export function buildDCRegister(
  challans: RawDC[],
  opts: {
    productMap?: Map<string, ProductMeta>;
    productId?: string;
    reason?: string;
    pendingOnly?: boolean;
    q?: string;
    asOf?: Date;
  } = {}
) {
  const rows: DCRegisterRow[] = [];
  const asOfMs = (opts.asOf || new Date()).getTime();

  const sorted = [...challans].sort((a, b) => {
    const da = isoDay(a.date);
    const db = isoDay(b.date);
    if (da !== db) return db.localeCompare(da);
    return String(b.number).localeCompare(String(a.number));
  });

  for (const dc of sorted) {
    if (opts.pendingOnly && dc.status !== 'ISSUED') continue;

    const reasonCode = String(dc.reason || 'SUPPLY').toUpperCase();
    if (opts.reason && opts.reason !== 'ALL' && reasonCode !== opts.reason.toUpperCase()) continue;

    const cust = resolveCustomer(dc);
    const allItems = (dc.items || []).map(it => resolveLineItem(it, opts.productMap));
    if (opts.productId && !allItems.some(it => it.productId === opts.productId)) continue;

    const filteredItems = opts.productId
      ? allItems.filter(it => it.productId === opts.productId)
      : allItems;

    const itemsSummary = filteredItems.length
      ? filteredItems.map(it => `${it.itemName}${it.sku ? ` (${it.sku})` : ''} × ${it.quantity}`).join(', ')
      : '—';

    if (
      !matchesSearch(
        [
          dc.number,
          dc.soNumber,
          dc.invoiceNumber,
          dc.transporterName,
          dc.vehicleNo,
          dc.lrNo,
          cust.customerName,
          cust.customerCode,
          cust.customerGstin,
          itemsSummary,
        ],
        opts.q
      )
    ) {
      continue;
    }

    const totalQuantity = r2(filteredItems.reduce((s, it) => s + it.quantity, 0));
    const totalTaxable = opts.productId
      ? r2(filteredItems.reduce((s, it) => s + it.taxableValue, 0))
      : r2(Number(dc.totalTaxable ?? filteredItems.reduce((s, it) => s + it.taxableValue, 0)));

    const dateStr = isoDay(dc.date);
    const pendingInvoice = dc.status === 'ISSUED';
    const dcMs = dateStr ? new Date(`${dateStr}T00:00:00Z`).getTime() : asOfMs;
    const daysPending = pendingInvoice ? Math.max(0, Math.floor((asOfMs - dcMs) / 86400000)) : 0;

    rows.push({
      challanId: String(dc._id),
      number: dc.number,
      date: dateStr,
      soNumber: dc.soNumber || '',
      customerId: cust.customerId,
      customerName: cust.customerName,
      customerCode: cust.customerCode,
      customerGstin: cust.customerGstin,
      customerCity: cust.customerCity,
      reasonCode,
      reasonLabel: DC_REASON_LABELS[reasonCode] || reasonCode,
      placeOfSupply: dc.placeOfSupply || '',
      transporterName: dc.transporterName || '',
      vehicleNo: dc.vehicleNo || '',
      lrNo: dc.lrNo || '',
      itemCount: filteredItems.length,
      totalQuantity,
      totalTaxable,
      cogsValue: r2(Number(dc.cogsValue || 0)),
      status: dc.status,
      pendingInvoice,
      daysPending,
      invoiceNumber: dc.invoiceNumber || '',
      itemsSummary,
      items: filteredItems,
    });
  }

  const summary = rows.reduce(
    (acc, r) => ({
      challanCount: acc.challanCount + 1,
      pendingCount: acc.pendingCount + (r.status === 'ISSUED' ? 1 : 0),
      invoicedCount: acc.invoicedCount + (r.status === 'INVOICED' ? 1 : 0),
      cancelledCount: acc.cancelledCount + (r.status === 'CANCELLED' ? 1 : 0),
      totalQuantity: r2(acc.totalQuantity + r.totalQuantity),
      pendingQuantity: r2(acc.pendingQuantity + (r.status === 'ISSUED' ? r.totalQuantity : 0)),
      totalTaxable: r2(acc.totalTaxable + r.totalTaxable),
      pendingTaxable: r2(acc.pendingTaxable + (r.status === 'ISSUED' ? r.totalTaxable : 0)),
      invoicedTaxable: r2(acc.invoicedTaxable + (r.status === 'INVOICED' ? r.totalTaxable : 0)),
      totalCogs: r2(acc.totalCogs + r.cogsValue),
    }),
    {
      challanCount: 0,
      pendingCount: 0,
      invoicedCount: 0,
      cancelledCount: 0,
      totalQuantity: 0,
      pendingQuantity: 0,
      totalTaxable: 0,
      pendingTaxable: 0,
      invoicedTaxable: 0,
      totalCogs: 0,
    }
  );

  return { rows, summary };
}

export interface DCItemWiseRow {
  key: string;
  productId: string;
  sku: string;
  itemName: string;
  hsnCode: string;
  uom: string;
  challanCount: number;
  pendingChallanCount: number;
  invoicedChallanCount: number;
  partyCount: number;
  totalQuantity: number;
  pendingQuantity: number;
  invoicedQuantity: number;
  avgRate: number;
  totalTaxable: number;
  pendingTaxable: number;
  invoicedTaxable: number;
  lastDispatchDate: string;
}

export function buildDCItemWiseReport(
  challans: RawDC[],
  opts: {
    productMap?: Map<string, ProductMeta>;
    productId?: string;
    reason?: string;
    pendingOnly?: boolean;
    q?: string;
  } = {}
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
      challans: Set<string>;
      pendingChallans: Set<string>;
      invoicedChallans: Set<string>;
      parties: Set<string>;
      totalQuantity: number;
      pendingQuantity: number;
      invoicedQuantity: number;
      totalTaxable: number;
      pendingTaxable: number;
      invoicedTaxable: number;
      lastDispatchDate: string;
    }
  >();

  for (const dc of challans) {
    if (opts.pendingOnly && dc.status !== 'ISSUED') continue;

    const reasonCode = String(dc.reason || 'SUPPLY').toUpperCase();
    if (opts.reason && opts.reason !== 'ALL' && reasonCode !== opts.reason.toUpperCase()) continue;

    const cust = resolveCustomer(dc);
    const dcId = String(dc._id);
    const dateStr = isoDay(dc.date);

    for (const rawIt of dc.items || []) {
      const it = resolveLineItem(rawIt, opts.productMap);
      if (opts.productId && it.productId !== opts.productId) continue;

      if (
        !matchesSearch(
          [it.itemName, it.sku, it.hsnCode, dc.number, dc.soNumber, dc.invoiceNumber, cust.customerName],
          opts.q
        )
      ) {
        continue;
      }

      const key = it.productId || `${it.itemName}::${it.hsnCode}`;
      const cur = map.get(key) || {
        key,
        productId: it.productId,
        sku: it.sku,
        itemName: it.itemName,
        hsnCode: it.hsnCode,
        uom: it.uom,
        challans: new Set<string>(),
        pendingChallans: new Set<string>(),
        invoicedChallans: new Set<string>(),
        parties: new Set<string>(),
        totalQuantity: 0,
        pendingQuantity: 0,
        invoicedQuantity: 0,
        totalTaxable: 0,
        pendingTaxable: 0,
        invoicedTaxable: 0,
        lastDispatchDate: dateStr,
      };

      cur.challans.add(dcId);
      if (dc.status === 'ISSUED') cur.pendingChallans.add(dcId);
      else if (dc.status === 'INVOICED') cur.invoicedChallans.add(dcId);
      if (cust.customerId || cust.customerName) cur.parties.add(cust.customerId || cust.customerName);

      cur.totalQuantity = r2(cur.totalQuantity + it.quantity);
      cur.totalTaxable = r2(cur.totalTaxable + it.taxableValue);
      if (dc.status === 'ISSUED') {
        cur.pendingQuantity = r2(cur.pendingQuantity + it.quantity);
        cur.pendingTaxable = r2(cur.pendingTaxable + it.taxableValue);
      } else if (dc.status === 'INVOICED') {
        cur.invoicedQuantity = r2(cur.invoicedQuantity + it.quantity);
        cur.invoicedTaxable = r2(cur.invoicedTaxable + it.taxableValue);
      }
      if (dateStr > cur.lastDispatchDate) cur.lastDispatchDate = dateStr;

      map.set(key, cur);
    }
  }

  const rows: DCItemWiseRow[] = Array.from(map.values())
    .sort((a, b) => b.pendingTaxable - a.pendingTaxable || b.totalTaxable - a.totalTaxable)
    .map(x => ({
      key: x.key,
      productId: x.productId,
      sku: x.sku,
      itemName: x.itemName,
      hsnCode: x.hsnCode,
      uom: x.uom,
      challanCount: x.challans.size,
      pendingChallanCount: x.pendingChallans.size,
      invoicedChallanCount: x.invoicedChallans.size,
      partyCount: x.parties.size,
      totalQuantity: x.totalQuantity,
      pendingQuantity: x.pendingQuantity,
      invoicedQuantity: x.invoicedQuantity,
      avgRate: x.totalQuantity ? r2(x.totalTaxable / x.totalQuantity) : 0,
      totalTaxable: x.totalTaxable,
      pendingTaxable: x.pendingTaxable,
      invoicedTaxable: x.invoicedTaxable,
      lastDispatchDate: x.lastDispatchDate,
    }));

  const summary = rows.reduce(
    (acc, r) => ({
      itemCount: rows.length,
      totalQuantity: r2(acc.totalQuantity + r.totalQuantity),
      pendingQuantity: r2(acc.pendingQuantity + r.pendingQuantity),
      invoicedQuantity: r2(acc.invoicedQuantity + r.invoicedQuantity),
      totalTaxable: r2(acc.totalTaxable + r.totalTaxable),
      pendingTaxable: r2(acc.pendingTaxable + r.pendingTaxable),
      invoicedTaxable: r2(acc.invoicedTaxable + r.invoicedTaxable),
    }),
    {
      itemCount: 0,
      totalQuantity: 0,
      pendingQuantity: 0,
      invoicedQuantity: 0,
      totalTaxable: 0,
      pendingTaxable: 0,
      invoicedTaxable: 0,
    }
  );

  return { rows, summary };
}

export interface DCPartyWiseRow {
  customerId: string;
  customerName: string;
  customerCode: string;
  customerGstin: string;
  customerCity: string;
  challanCount: number;
  pendingCount: number;
  invoicedCount: number;
  cancelledCount: number;
  totalQuantity: number;
  pendingQuantity: number;
  totalTaxable: number;
  pendingTaxable: number;
  invoicedTaxable: number;
  totalCogs: number;
  lastDispatchDate: string;
  challans: DCRegisterRow[];
}

export function buildDCPartyWiseReport(
  challans: RawDC[],
  opts: {
    productMap?: Map<string, ProductMeta>;
    productId?: string;
    reason?: string;
    pendingOnly?: boolean;
    q?: string;
    asOf?: Date;
  } = {}
) {
  const { rows: registerRows } = buildDCRegister(challans, opts);
  const partyMap = new Map<string, DCPartyWiseRow>();

  for (const dc of registerRows) {
    const key = dc.customerId || dc.customerName;
    const cur = partyMap.get(key) || {
      customerId: dc.customerId,
      customerName: dc.customerName,
      customerCode: dc.customerCode,
      customerGstin: dc.customerGstin,
      customerCity: dc.customerCity,
      challanCount: 0,
      pendingCount: 0,
      invoicedCount: 0,
      cancelledCount: 0,
      totalQuantity: 0,
      pendingQuantity: 0,
      totalTaxable: 0,
      pendingTaxable: 0,
      invoicedTaxable: 0,
      totalCogs: 0,
      lastDispatchDate: dc.date,
      challans: [],
    };

    cur.challanCount += 1;
    if (dc.status === 'ISSUED') {
      cur.pendingCount += 1;
      cur.pendingQuantity = r2(cur.pendingQuantity + dc.totalQuantity);
      cur.pendingTaxable = r2(cur.pendingTaxable + dc.totalTaxable);
    } else if (dc.status === 'INVOICED') {
      cur.invoicedCount += 1;
      cur.invoicedTaxable = r2(cur.invoicedTaxable + dc.totalTaxable);
    } else if (dc.status === 'CANCELLED') {
      cur.cancelledCount += 1;
    }

    cur.totalQuantity = r2(cur.totalQuantity + dc.totalQuantity);
    cur.totalTaxable = r2(cur.totalTaxable + dc.totalTaxable);
    cur.totalCogs = r2(cur.totalCogs + dc.cogsValue);
    if (dc.date > cur.lastDispatchDate) cur.lastDispatchDate = dc.date;
    cur.challans.push(dc);

    partyMap.set(key, cur);
  }

  const rows = Array.from(partyMap.values()).sort(
    (a, b) => b.pendingTaxable - a.pendingTaxable || b.totalTaxable - a.totalTaxable
  );

  const summary = rows.reduce(
    (acc, r) => ({
      partyCount: rows.length,
      challanCount: acc.challanCount + r.challanCount,
      pendingCount: acc.pendingCount + r.pendingCount,
      invoicedCount: acc.invoicedCount + r.invoicedCount,
      cancelledCount: acc.cancelledCount + r.cancelledCount,
      totalQuantity: r2(acc.totalQuantity + r.totalQuantity),
      pendingQuantity: r2(acc.pendingQuantity + r.pendingQuantity),
      totalTaxable: r2(acc.totalTaxable + r.totalTaxable),
      pendingTaxable: r2(acc.pendingTaxable + r.pendingTaxable),
      invoicedTaxable: r2(acc.invoicedTaxable + r.invoicedTaxable),
      totalCogs: r2(acc.totalCogs + r.totalCogs),
    }),
    {
      partyCount: 0,
      challanCount: 0,
      pendingCount: 0,
      invoicedCount: 0,
      cancelledCount: 0,
      totalQuantity: 0,
      pendingQuantity: 0,
      totalTaxable: 0,
      pendingTaxable: 0,
      invoicedTaxable: 0,
      totalCogs: 0,
    }
  );

  return { rows, summary };
}
