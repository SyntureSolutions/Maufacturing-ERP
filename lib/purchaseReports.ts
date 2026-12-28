export type PurchaseReportType =
  | 'purchase-register'
  | 'item-wise'
  | 'date-wise'
  | 'expense-purchase'
  | 'purchase-return'
  | 'grn-zoom'
  | 'grn-item-wise'
  | 'grn-party-wise'
  | 'po-vs-grn';

export const PURCHASE_REPORT_TYPES: {
  id: PurchaseReportType;
  label: string;
  shortLabel: string;
  description: string;
}[] = [
  {
    id: 'purchase-register',
    label: 'Purchase Register',
    shortLabel: 'Purchase Register',
    description:
      'Line-level purchase transactions including supplier, bill number, PO/GRN references, date, taxable value, taxes, and total purchase amount.',
  },
  {
    id: 'item-wise',
    label: 'Item-wise Purchase Register',
    shortLabel: 'Item-wise Register',
    description:
      'Purchases grouped by material or item showing quantities purchased, returned, min/max/average rates, suppliers, and procurement spend share.',
  },
  {
    id: 'date-wise',
    label: 'Date-wise Purchase Register',
    shortLabel: 'Date-wise Register',
    description:
      'Chronological register of vendor bills with taxable value, GST input, payments, credits, and payable balances for daily verification.',
  },
  {
    id: 'expense-purchase',
    label: 'Expense Purchase Register',
    shortLabel: 'Expense Purchase',
    description:
      'Non-stock purchases such as services and operating expense vouchers with expense heads, taxable value, GST input, and TDS.',
  },
  {
    id: 'purchase-return',
    label: 'Purchase Return Register',
    shortLabel: 'Purchase Return',
    description:
      'Material returned to suppliers (RTV challans and supplier debit notes) including quantities, values, reasons, and original GRN/bill references.',
  },
  {
    id: 'grn-zoom',
    label: 'Goods Receipt Zoom-In',
    shortLabel: 'GRN Zoom-In',
    description:
      'Detailed inspection of an individual goods receipt including supplier, gate entry, vendor challan, QC results, batch/put-away, and received quantities.',
  },
  {
    id: 'grn-item-wise',
    label: 'Item-wise Goods Receipt Register',
    shortLabel: 'Item-wise GRN',
    description:
      'Goods receipts grouped by item showing ordered vs received, accepted, rejected/returned quantities, QC pending, and receipt frequency.',
  },
  {
    id: 'grn-party-wise',
    label: 'Party-wise Goods Receipt Register',
    shortLabel: 'Party-wise GRN',
    description:
      'Goods receipts grouped by supplier showing inward shipment count, quantities received/accepted/returned, value, and receipt drill-down.',
  },
  {
    id: 'po-vs-grn',
    label: 'Purchase Order vs Goods Receipt Report',
    shortLabel: 'PO vs GRN',
    description:
      'Line-by-line comparison of ordered vs received quantities across POs and GRNs to spotlight shortages, excess receipts, and pending deliveries.',
  },
];

export interface RawPurchaseItem {
  product?:
    | {
        _id?: unknown;
        name?: string;
        sku?: string;
        uom?: string;
        hsnCode?: string;
        productType?: string;
        stockType?: string;
      }
    | unknown;
  description?: string;
  hsnCode?: string;
  quantity?: number;
  returnedQty?: number;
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

export interface RawPurchaseBill {
  _id: unknown;
  invoiceNumber: string;
  vendorBillNumber?: string;
  poNumber?: string;
  grnRefs?: string[];
  date: Date | string;
  dueDate?: Date | string;
  status: string;
  supplier?: { _id?: unknown; name?: string; code?: string; gstin?: string; city?: string; stateCode?: string } | unknown;
  parties?: { seller?: { name?: string; gstin?: string; city?: string; stateCode?: string } };
  placeOfSupply?: string;
  items?: RawPurchaseItem[];
  charges?: { label: string; amount: number }[];
  tcsAmount?: number;
  subTotal?: number;
  totalCGST?: number;
  totalSGST?: number;
  totalIGST?: number;
  totalAmount?: number;
  amountPaid?: number;
  creditedAmount?: number;
}

export interface RawPurchaseReturnDoc {
  _id: unknown;
  number: string;
  grnNumber?: string;
  supplier?: { _id?: unknown; name?: string; code?: string; gstin?: string } | unknown;
  items?: {
    product?: { _id?: unknown; name?: string; sku?: string; uom?: string; hsnCode?: string } | unknown;
    quantity?: number;
    unitPrice?: number;
    reason?: string;
  }[];
  baseAmount?: number;
  gstPercent?: number;
  gstAmount?: number;
  totalAmount?: number;
  debitNote?: unknown;
  debitNoteNumber?: string;
  status: string;
  afterBilling?: boolean;
  billNumber?: string;
  createdAt: Date | string;
}

export interface RawPurchaseDebitNote {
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

export const r2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

function isoDay(d: Date | string): string {
  const dt = d instanceof Date ? d : new Date(d);
  return Number.isNaN(dt.getTime()) ? '' : dt.toISOString().slice(0, 10);
}

function resolveSupplier(bill: Pick<RawPurchaseBill, 'supplier' | 'parties'>) {
  const s = bill.supplier && typeof bill.supplier === 'object' ? (bill.supplier as Record<string, unknown>) : null;
  const seller = bill.parties?.seller;
  return {
    supplierId: s?._id ? String(s._id) : bill.supplier ? String(bill.supplier) : '',
    supplierName: String(s?.name || seller?.name || 'Unknown Supplier'),
    supplierCode: String(s?.code || ''),
    supplierGstin: String(s?.gstin || seller?.gstin || ''),
    supplierCity: String(s?.city || seller?.city || ''),
  };
}

function resolveProduct(item: {
  product?: { _id?: unknown; name?: string; sku?: string; uom?: string; hsnCode?: string } | unknown;
  description?: string;
  hsnCode?: string;
}) {
  const p = item.product && typeof item.product === 'object' ? (item.product as Record<string, unknown>) : null;
  const productId = p?._id ? String(p._id) : item.product ? String(item.product) : '';
  const productName = String(p?.name || item.description || 'Material / Service');
  const sku = String(p?.sku || '');
  const uom = String(p?.uom || '');
  const hsnCode = String(item.hsnCode || p?.hsnCode || '');
  return { productId, productName, sku, uom, hsnCode };
}

function matchesSearch(haystackParts: (string | undefined | null)[], q?: string): boolean {
  const term = (q || '').trim().toLowerCase();
  if (!term) return true;
  const words = term.split(/\s+/).filter(Boolean);
  const text = haystackParts.filter(Boolean).join(' ').toLowerCase();
  return words.every(w => text.includes(w));
}

export interface PurchaseRegisterRow {
  billId: string;
  billNumber: string;
  vendorBillNumber: string;
  date: string;
  supplierId: string;
  supplierName: string;
  supplierCode: string;
  supplierGstin: string;
  poNumber: string;
  grnRefs: string;
  status: string;
  productId: string;
  sku: string;
  itemName: string;
  hsnCode: string;
  uom: string;
  quantity: number;
  returnedQty: number;
  rate: number;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  taxAmount: number;
  totalAmount: number;
}

export function buildPurchaseRegister(
  bills: RawPurchaseBill[],
  opts: { productId?: string; q?: string } = {}
) {
  const rows: PurchaseRegisterRow[] = [];
  const matchedBillIds = new Set<string>();
  let uniqueBillsSubTotal = 0;
  let uniqueBillsTax = 0;
  let uniqueBillsCharges = 0;
  let uniqueBillsTcs = 0;
  let uniqueBillsTotal = 0;

  for (const bill of bills) {
    const sup = resolveSupplier(bill);
    const billId = String(bill._id);
    const dateStr = isoDay(bill.date);
    const grnRefs = (bill.grnRefs || []).join(', ');
    const items = bill.items?.length
      ? bill.items
      : [
          {
            description: 'Vendor Bill Summary',
            quantity: 1,
            unitPrice: bill.subTotal || 0,
            taxableValue: bill.subTotal || 0,
            cgstAmount: bill.totalCGST || 0,
            sgstAmount: bill.totalSGST || 0,
            igstAmount: bill.totalIGST || 0,
            totalAmount: bill.totalAmount || 0,
          },
        ];

    let billHasRow = false;
    for (const item of items) {
      const prod = resolveProduct(item);
      if (opts.productId && prod.productId !== opts.productId) continue;

      if (
        !matchesSearch(
          [
            bill.invoiceNumber,
            bill.vendorBillNumber,
            bill.poNumber,
            grnRefs,
            sup.supplierName,
            sup.supplierCode,
            sup.supplierGstin,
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
        billId,
        billNumber: bill.invoiceNumber,
        vendorBillNumber: bill.vendorBillNumber || '',
        date: dateStr,
        supplierId: sup.supplierId,
        supplierName: sup.supplierName,
        supplierCode: sup.supplierCode,
        supplierGstin: sup.supplierGstin,
        poNumber: bill.poNumber || '',
        grnRefs,
        status: bill.status,
        productId: prod.productId,
        sku: prod.sku,
        itemName: prod.productName,
        hsnCode: prod.hsnCode,
        uom: prod.uom,
        quantity: qty,
        returnedQty: Number(item.returnedQty || 0),
        rate: r2(Number(item.unitPrice || 0)),
        taxableValue: taxable,
        cgstAmount: cgst,
        sgstAmount: sgst,
        igstAmount: igst,
        taxAmount: tax,
        totalAmount: total,
      });
      billHasRow = true;
    }

    if (billHasRow && !matchedBillIds.has(billId)) {
      matchedBillIds.add(billId);
      uniqueBillsSubTotal = r2(uniqueBillsSubTotal + Number(bill.subTotal || 0));
      uniqueBillsTax = r2(
        uniqueBillsTax + Number(bill.totalCGST || 0) + Number(bill.totalSGST || 0) + Number(bill.totalIGST || 0)
      );
      uniqueBillsCharges = r2(
        uniqueBillsCharges + (bill.charges || []).reduce((s, c) => s + Number(c.amount || 0), 0)
      );
      uniqueBillsTcs = r2(uniqueBillsTcs + Number(bill.tcsAmount || 0));
      uniqueBillsTotal = r2(uniqueBillsTotal + Number(bill.totalAmount || 0));
    }
  }

  const lineTotals = rows.reduce(
    (acc, r) => ({
      quantity: r2(acc.quantity + r.quantity),
      returnedQty: r2(acc.returnedQty + r.returnedQty),
      taxableValue: r2(acc.taxableValue + r.taxableValue),
      taxAmount: r2(acc.taxAmount + r.taxAmount),
      totalAmount: r2(acc.totalAmount + r.totalAmount),
    }),
    { quantity: 0, returnedQty: 0, taxableValue: 0, taxAmount: 0, totalAmount: 0 }
  );

  return {
    rows,
    summary: {
      billCount: matchedBillIds.size,
      lineCount: rows.length,
      totalQuantity: lineTotals.quantity,
      returnedQty: lineTotals.returnedQty,
      lineTaxable: lineTotals.taxableValue,
      lineTax: lineTotals.taxAmount,
      lineTotal: lineTotals.totalAmount,
      billSubTotal: uniqueBillsSubTotal,
      billTax: uniqueBillsTax,
      billCharges: uniqueBillsCharges,
      billTcs: uniqueBillsTcs,
      billGrandTotal: uniqueBillsTotal,
    },
  };
}

export interface ItemWisePurchaseRow {
  key: string;
  productId: string;
  sku: string;
  itemName: string;
  hsnCode: string;
  uom: string;
  billCount: number;
  lineCount: number;
  supplierCount: number;
  totalQuantity: number;
  returnedQty: number;
  netQuantity: number;
  minRate: number;
  maxRate: number;
  avgRate: number;
  taxableValue: number;
  taxAmount: number;
  totalAmount: number;
  sharePct: number;
  lastPurchasedDate: string;
}

export function buildItemWisePurchaseRegister(
  bills: RawPurchaseBill[],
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
      bills: Set<string>;
      suppliers: Set<string>;
      lineCount: number;
      totalQuantity: number;
      returnedQty: number;
      minRate: number;
      maxRate: number;
      taxableValue: number;
      taxAmount: number;
      totalAmount: number;
      lastPurchasedDate: string;
    }
  >();

  for (const bill of bills) {
    const dateStr = isoDay(bill.date);
    const billId = String(bill._id);
    const sup = resolveSupplier(bill);

    for (const item of bill.items || []) {
      const prod = resolveProduct(item);
      if (opts.productId && prod.productId !== opts.productId) continue;

      if (
        !matchesSearch(
          [prod.productName, prod.sku, prod.hsnCode, bill.invoiceNumber, bill.vendorBillNumber, sup.supplierName],
          opts.q
        )
      ) {
        continue;
      }

      const key = prod.productId || `${prod.productName}::${prod.hsnCode}`;
      const qty = Number(item.quantity || 0);
      const retQty = Number(item.returnedQty || 0);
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
        bills: new Set<string>(),
        suppliers: new Set<string>(),
        lineCount: 0,
        totalQuantity: 0,
        returnedQty: 0,
        minRate: rate,
        maxRate: rate,
        taxableValue: 0,
        taxAmount: 0,
        totalAmount: 0,
        lastPurchasedDate: dateStr,
      };

      cur.bills.add(billId);
      if (sup.supplierId || sup.supplierName) cur.suppliers.add(sup.supplierId || sup.supplierName);
      cur.lineCount += 1;
      cur.totalQuantity = r2(cur.totalQuantity + qty);
      cur.returnedQty = r2(cur.returnedQty + retQty);
      if (rate > 0 && (cur.minRate === 0 || rate < cur.minRate)) cur.minRate = rate;
      if (rate > cur.maxRate) cur.maxRate = rate;
      cur.taxableValue = r2(cur.taxableValue + taxable);
      cur.taxAmount = r2(cur.taxAmount + tax);
      cur.totalAmount = r2(cur.totalAmount + total);
      if (dateStr > cur.lastPurchasedDate) cur.lastPurchasedDate = dateStr;

      map.set(key, cur);
    }
  }

  const grandTotal = Array.from(map.values()).reduce((s, x) => r2(s + x.totalAmount), 0);

  const rows: ItemWisePurchaseRow[] = Array.from(map.values())
    .sort((a, b) => b.totalAmount - a.totalAmount)
    .map(x => ({
      key: x.key,
      productId: x.productId,
      sku: x.sku,
      itemName: x.itemName,
      hsnCode: x.hsnCode,
      uom: x.uom,
      billCount: x.bills.size,
      lineCount: x.lineCount,
      supplierCount: x.suppliers.size,
      totalQuantity: x.totalQuantity,
      returnedQty: x.returnedQty,
      netQuantity: r2(Math.max(0, x.totalQuantity - x.returnedQty)),
      minRate: r2(x.minRate),
      maxRate: r2(x.maxRate),
      avgRate: x.totalQuantity ? r2(x.taxableValue / x.totalQuantity) : 0,
      taxableValue: x.taxableValue,
      taxAmount: x.taxAmount,
      totalAmount: x.totalAmount,
      sharePct: grandTotal ? r2((x.totalAmount / grandTotal) * 100) : 0,
      lastPurchasedDate: x.lastPurchasedDate,
    }));

  const summary = rows.reduce(
    (acc, r) => ({
      itemCount: rows.length,
      totalQuantity: r2(acc.totalQuantity + r.totalQuantity),
      returnedQty: r2(acc.returnedQty + r.returnedQty),
      taxableValue: r2(acc.taxableValue + r.taxableValue),
      taxAmount: r2(acc.taxAmount + r.taxAmount),
      totalAmount: r2(acc.totalAmount + r.totalAmount),
    }),
    { itemCount: 0, totalQuantity: 0, returnedQty: 0, taxableValue: 0, taxAmount: 0, totalAmount: 0 }
  );

  return { rows, summary };
}

export interface DateWisePurchaseRow {
  billId: string;
  billNumber: string;
  vendorBillNumber: string;
  date: string;
  dueDate: string;
  supplierId: string;
  supplierName: string;
  supplierCode: string;
  supplierGstin: string;
  poNumber: string;
  grnRefs: string;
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
  creditedAmount: number;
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

export function buildDateWisePurchaseRegister(bills: RawPurchaseBill[], q?: string) {
  const rows: DateWisePurchaseRow[] = [];

  const sorted = [...bills].sort((a, b) => {
    const da = isoDay(a.date);
    const db = isoDay(b.date);
    if (da !== db) return da.localeCompare(db);
    return String(a.invoiceNumber).localeCompare(String(b.invoiceNumber));
  });

  for (const bill of sorted) {
    const sup = resolveSupplier(bill);
    const itemNames = (bill.items || []).map(it => resolveProduct(it).productName);
    const grnRefs = (bill.grnRefs || []).join(', ');

    if (
      !matchesSearch(
        [
          bill.invoiceNumber,
          bill.vendorBillNumber,
          bill.poNumber,
          grnRefs,
          sup.supplierName,
          sup.supplierCode,
          sup.supplierGstin,
          ...itemNames,
        ],
        q
      )
    ) {
      continue;
    }

    const mappedItems = (bill.items || []).map(it => {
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
    const cgst = r2(Number(bill.totalCGST || 0));
    const sgst = r2(Number(bill.totalSGST || 0));
    const igst = r2(Number(bill.totalIGST || 0));
    const taxAmount = r2(cgst + sgst + igst);
    const totalAmount = r2(Number(bill.totalAmount || 0));
    const amountPaid = r2(Number(bill.amountPaid || 0));
    const creditedAmount = r2(Number(bill.creditedAmount || 0));
    const balanceDue = r2(Math.max(0, totalAmount - amountPaid - creditedAmount));

    rows.push({
      billId: String(bill._id),
      billNumber: bill.invoiceNumber,
      vendorBillNumber: bill.vendorBillNumber || '',
      date: isoDay(bill.date),
      dueDate: bill.dueDate ? isoDay(bill.dueDate) : '',
      supplierId: sup.supplierId,
      supplierName: sup.supplierName,
      supplierCode: sup.supplierCode,
      supplierGstin: sup.supplierGstin,
      poNumber: bill.poNumber || '',
      grnRefs,
      itemCount: mappedItems.length,
      totalQuantity: totalQty,
      taxableValue: r2(Number(bill.subTotal || 0)),
      cgstAmount: cgst,
      sgstAmount: sgst,
      igstAmount: igst,
      taxAmount,
      tcsAmount: r2(Number(bill.tcsAmount || 0)),
      totalAmount,
      amountPaid,
      creditedAmount,
      balanceDue,
      status: bill.status,
      items: mappedItems,
    });
  }

  const summary = rows.reduce(
    (acc, r) => ({
      billCount: acc.billCount + 1,
      totalQuantity: r2(acc.totalQuantity + r.totalQuantity),
      taxableValue: r2(acc.taxableValue + r.taxableValue),
      taxAmount: r2(acc.taxAmount + r.taxAmount),
      totalAmount: r2(acc.totalAmount + r.totalAmount),
      amountPaid: r2(acc.amountPaid + r.amountPaid),
      creditedAmount: r2(acc.creditedAmount + r.creditedAmount),
      balanceDue: r2(acc.balanceDue + r.balanceDue),
    }),
    {
      billCount: 0,
      totalQuantity: 0,
      taxableValue: 0,
      taxAmount: 0,
      totalAmount: 0,
      amountPaid: 0,
      creditedAmount: 0,
      balanceDue: 0,
    }
  );

  return { rows, summary };
}

export interface PurchaseReturnItemDetail {
  productId: string;
  sku: string;
  itemName: string;
  hsnCode: string;
  uom: string;
  quantity: number;
  unitPrice: number;
  lineValue: number;
  reason: string;
}

export interface PurchaseReturnRow {
  returnId: string;
  source: 'RTV' | 'DEBIT_NOTE';
  returnNumber: string;
  returnDate: string;
  supplierId: string;
  supplierName: string;
  supplierCode: string;
  supplierGstin: string;
  grnNumber: string;
  billNumber: string;
  debitNoteNumber: string;
  poNumber: string;
  reasonCode: string;
  reasonLabel: string;
  productsSummary: string;
  quantity: number;
  uom: string;
  taxableAmount: number;
  gstPercent: number;
  gstAmount: number;
  totalAmount: number;
  status: string;
  afterBilling: boolean;
  items: PurchaseReturnItemDetail[];
}

const DEBIT_REASON_LABELS: Record<string, string> = {
  PURCHASE_RETURN: 'Purchase return',
  POST_SALE_DISCOUNT: 'Post-purchase discount',
  RATE_DIFFERENCE: 'Rate difference',
  DEFICIENCY: 'Deficiency in goods or services',
  CORRECTION: 'Correction in bill',
  CHANGE_POS: 'Change in place of supply',
  PROVISIONAL: 'Finalisation of provisional assessment',
  OTHERS: 'Others',
};

export function buildPurchaseReturnRegister(
  returns: RawPurchaseReturnDoc[],
  standaloneDebitNotes: RawPurchaseDebitNote[],
  billsByNumber: Map<string, RawPurchaseBill>,
  opts: { supplierId?: string; productId?: string; reason?: string; status?: string; q?: string } = {}
) {
  const rows: PurchaseReturnRow[] = [];
  const uniqueSuppliers = new Set<string>();
  const linkedDebitNoteIds = new Set<string>();

  for (const ret of returns) {
    if (ret.debitNote) linkedDebitNoteIds.add(String(ret.debitNote));

    const supObj = ret.supplier && typeof ret.supplier === 'object' ? (ret.supplier as Record<string, unknown>) : null;
    const supplierId = supObj?._id ? String(supObj._id) : ret.supplier ? String(ret.supplier) : '';
    const supplierName = String(supObj?.name || 'Unknown Supplier');
    const supplierCode = String(supObj?.code || '');
    const supplierGstin = String(supObj?.gstin || '');

    if (opts.supplierId && supplierId !== opts.supplierId) continue;
    if (opts.status && opts.status !== 'ALL' && opts.status !== 'ACTIVE' && ret.status !== opts.status) continue;
    if (opts.reason && opts.reason !== 'ALL' && opts.reason !== 'PURCHASE_RETURN') continue;

    const bill = ret.billNumber ? billsByNumber.get(ret.billNumber) : undefined;
    const items: PurchaseReturnItemDetail[] = (ret.items || []).map(it => {
      const prod = resolveProduct(it);
      const q = Number(it.quantity || 0);
      const rate = r2(Number(it.unitPrice || 0));
      return {
        productId: prod.productId,
        sku: prod.sku,
        itemName: prod.productName,
        hsnCode: prod.hsnCode,
        uom: prod.uom,
        quantity: q,
        unitPrice: rate,
        lineValue: r2(q * rate),
        reason: String(it.reason || ''),
      };
    });

    if (opts.productId && !items.some(it => it.productId === opts.productId)) continue;

    const qty = r2(items.reduce((s, it) => s + it.quantity, 0));
    const units = new Set(items.map(it => it.uom).filter(Boolean));
    const uom = units.size === 1 ? [...units][0] : '';
    const itemReasons = Array.from(new Set(items.map(it => it.reason).filter(Boolean)));
    const reasonLabel = itemReasons.length ? itemReasons.join('; ') : 'Purchase return';
    const productsSummary = items.length
      ? items.map(it => `${it.itemName}${it.sku ? ` (${it.sku})` : ''}`).join(', ')
      : 'Material return';

    if (
      !matchesSearch(
        [
          ret.number,
          ret.grnNumber,
          ret.billNumber,
          ret.debitNoteNumber,
          bill?.poNumber,
          supplierName,
          supplierCode,
          supplierGstin,
          reasonLabel,
          productsSummary,
        ],
        opts.q
      )
    ) {
      continue;
    }

    if (supplierId || supplierName) uniqueSuppliers.add(supplierId || supplierName);

    rows.push({
      returnId: String(ret._id),
      source: 'RTV',
      returnNumber: ret.number,
      returnDate: isoDay(ret.createdAt),
      supplierId,
      supplierName,
      supplierCode,
      supplierGstin,
      grnNumber: ret.grnNumber || '',
      billNumber: ret.billNumber || '',
      debitNoteNumber: ret.debitNoteNumber || '',
      poNumber: bill?.poNumber || '',
      reasonCode: 'PURCHASE_RETURN',
      reasonLabel,
      productsSummary,
      quantity: qty,
      uom,
      taxableAmount: r2(Number(ret.baseAmount || 0)),
      gstPercent: Number(ret.gstPercent || 0),
      gstAmount: r2(Number(ret.gstAmount || 0)),
      totalAmount: r2(Number(ret.totalAmount || 0)),
      status: ret.status,
      afterBilling: Boolean(ret.afterBilling),
      items,
    });
  }

  for (const dn of standaloneDebitNotes) {
    if (linkedDebitNoteIds.has(String(dn._id))) continue;

    const billNum = String(dn.refDoc?.number || '').trim();
    const bill = billNum ? billsByNumber.get(billNum) : undefined;
    const billSup = bill ? resolveSupplier(bill) : null;

    const supplierId = dn.partyId ? String(dn.partyId) : billSup?.supplierId || '';
    const supplierName = String(dn.partyName || billSup?.supplierName || 'Unknown Supplier');
    const supplierCode = billSup?.supplierCode || '';
    const supplierGstin = billSup?.supplierGstin || '';

    if (opts.supplierId && supplierId !== opts.supplierId) continue;

    const reasonCode = String(dn.noteDetails?.reason || 'OTHERS').toUpperCase();
    if (opts.reason && opts.reason !== 'ALL' && reasonCode !== opts.reason.toUpperCase()) continue;

    if (opts.status === 'ACTIVE' && dn.status !== 'POSTED') continue;
    if (opts.status && opts.status !== 'ALL' && opts.status !== 'ACTIVE' && dn.status !== opts.status) continue;

    const billItems: PurchaseReturnItemDetail[] = (bill?.items || []).map(it => {
      const prod = resolveProduct(it);
      const q = Number(it.quantity || 0);
      const rate = r2(Number(it.unitPrice || 0));
      return {
        productId: prod.productId,
        sku: prod.sku,
        itemName: prod.productName,
        hsnCode: prod.hsnCode,
        uom: prod.uom,
        quantity: q,
        unitPrice: rate,
        lineValue: r2(Number(it.taxableValue ?? q * rate)),
        reason: dn.narration || '',
      };
    });

    if (opts.productId && !billItems.some(it => it.productId === opts.productId)) continue;

    const taxable = r2(Number(dn.taxableAmount ?? (Number(dn.amount || 0) - Number(dn.gstAmount || 0))));
    const gstAmount = r2(Number(dn.gstAmount ?? Math.max(0, Number(dn.amount || 0) - taxable)));
    const totalAmount = r2(Number(dn.amount || taxable + gstAmount));
    const rateDiffQty = Number(dn.noteDetails?.rateDiff?.quantity || 0);
    const qty = rateDiffQty > 0 ? r2(rateDiffQty) : r2(billItems.reduce((s, it) => s + it.quantity, 0));
    const units = new Set(billItems.map(it => it.uom).filter(Boolean));
    const uom = units.size === 1 ? [...units][0] : '';
    const reasonLabel = DEBIT_REASON_LABELS[reasonCode] || reasonCode.replace(/_/g, ' ');
    const productsSummary = billItems.length
      ? billItems.map(it => `${it.itemName}${it.sku ? ` (${it.sku})` : ''}`).join(', ')
      : dn.narration || 'Supplier debit adjustment';

    if (
      !matchesSearch(
        [
          dn.number,
          billNum,
          bill?.poNumber,
          dn.noteDetails?.partyNoteNo,
          supplierName,
          supplierCode,
          supplierGstin,
          reasonLabel,
          productsSummary,
          dn.narration,
        ],
        opts.q
      )
    ) {
      continue;
    }

    if (supplierId || supplierName) uniqueSuppliers.add(supplierId || supplierName);

    rows.push({
      returnId: String(dn._id),
      source: 'DEBIT_NOTE',
      returnNumber: dn.number,
      returnDate: isoDay(dn.date),
      supplierId,
      supplierName,
      supplierCode,
      supplierGstin,
      grnNumber: dn.refDoc?.kind === 'GRN' ? String(dn.refDoc.number || '') : '',
      billNumber: dn.refDoc?.kind === 'INVOICE' ? billNum : '',
      debitNoteNumber: dn.number,
      poNumber: bill?.poNumber || '',
      reasonCode,
      reasonLabel,
      productsSummary,
      quantity: qty,
      uom,
      taxableAmount: taxable,
      gstPercent: Number(dn.gstPercent || 0),
      gstAmount,
      totalAmount,
      status: dn.status,
      afterBilling: true,
      items: billItems,
    });
  }

  rows.sort((a, b) => {
    if (a.returnDate !== b.returnDate) return b.returnDate.localeCompare(a.returnDate);
    return b.returnNumber.localeCompare(a.returnNumber);
  });

  const summary = rows.reduce(
    (acc, r) => ({
      returnCount: acc.returnCount + 1,
      supplierCount: uniqueSuppliers.size,
      totalQuantity: r2(acc.totalQuantity + r.quantity),
      taxableAmount: r2(acc.taxableAmount + r.taxableAmount),
      gstAmount: r2(acc.gstAmount + r.gstAmount),
      totalAmount: r2(acc.totalAmount + r.totalAmount),
    }),
    { returnCount: 0, supplierCount: 0, totalQuantity: 0, taxableAmount: 0, gstAmount: 0, totalAmount: 0 }
  );

  return { rows, summary };
}

export interface RawExpenseVoucher {
  _id: unknown;
  number: string;
  date: Date | string;
  partyType?: string;
  partyId?: unknown;
  partyName?: string;
  refDoc?: { kind?: string; number?: string; date?: Date | string };
  amount: number;
  taxableAmount?: number;
  gstPercent?: number;
  gstAmount?: number;
  tdsAmount?: number;
  lines?: { accountCode?: string; accountName?: string; debit?: number; credit?: number }[];
  narration?: string;
  costCenter?: string;
  category?: string;
  status: string;
}

export interface ExpensePurchaseRow {
  rowId: string;
  source: 'EXPENSE_VOUCHER' | 'NON_STOCK_BILL';
  sourceLabel: string;
  docNumber: string;
  vendorBillNumber: string;
  date: string;
  partyId: string;
  partyName: string;
  partyGstin: string;
  expenseHead: string;
  description: string;
  hsnOrSac: string;
  costCenter: string;
  paymentMode: string;
  taxableValue: number;
  gstPercent: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  gstAmount: number;
  tdsAmount: number;
  totalAmount: number;
  netPayable: number;
  status: string;
}

function isNonStockOrServiceProduct(item: RawPurchaseItem): boolean {
  if (!item.product) return true; // service / job-work line without an item ref
  const p = item.product && typeof item.product === 'object' ? (item.product as Record<string, unknown>) : null;
  if (!p) return false;
  return p.productType === 'SERVICE' || p.stockType === 'NON_STOCK';
}

function inferVoucherExpenseHead(v: RawExpenseVoucher): string {
  const debitLine = (v.lines || []).find(
    l => Number(l.debit || 0) > 0 && l.accountCode !== '1060'
  );
  if (!debitLine) return v.category || 'Operating Expense';
  return debitLine.accountName
    ? `${debitLine.accountCode || ''} · ${debitLine.accountName}`.replace(/^\s*·\s*/, '')
    : debitLine.accountCode || v.category || 'Operating Expense';
}

function inferVoucherPaymentMode(v: RawExpenseVoucher): string {
  const creditLine = (v.lines || []).find(
    l => Number(l.credit || 0) > 0 && l.accountCode !== '2030'
  );
  const code = creditLine?.accountCode || '';
  if (code === '1010') return 'Bank';
  if (code === '1005') return 'Cash';
  if (code === '1006') return 'Petty Cash';
  if (code === '2010') return 'On Credit (AP)';
  return creditLine?.accountName || 'Booked';
}

export function buildExpensePurchaseRegister(
  vouchers: RawExpenseVoucher[],
  bills: RawPurchaseBill[],
  supplierMetaById: Map<string, { name?: string; code?: string; gstin?: string }>,
  opts: {
    source?: string;
    supplierId?: string;
    productId?: string;
    status?: string;
    q?: string;
  } = {}
) {
  const rows: ExpensePurchaseRow[] = [];
  const docSet = new Set<string>();
  const partySet = new Set<string>();
  const wantedSource = (opts.source || 'ALL').toUpperCase();
  const wantedStatus = (opts.status || 'ACTIVE').toUpperCase();

  // 1. Expense Vouchers (services, overheads, utility & admin expenses with GST/TDS)
  if (wantedSource === 'ALL' || wantedSource === 'EXPENSE_VOUCHER') {
    for (const v of vouchers) {
      if (opts.productId) continue; // vouchers don't map to an item master product

      if (wantedStatus === 'ACTIVE' && v.status !== 'POSTED') continue;
      if (wantedStatus !== 'ALL' && wantedStatus !== 'ACTIVE' && v.status !== wantedStatus) continue;

      const partyId = v.partyId ? String(v.partyId) : '';
      if (opts.supplierId && partyId !== opts.supplierId) continue;

      const supMeta = partyId ? supplierMetaById.get(partyId) : undefined;
      const partyName = String(
        v.partyName || supMeta?.name || (v.partyType === 'OTHER' ? 'General / Ledger Expense' : 'Direct Expense')
      );
      const partyGstin = String(supMeta?.gstin || '');
      const expenseHead = inferVoucherExpenseHead(v);
      const paymentMode = inferVoucherPaymentMode(v);
      const description = v.narration || v.category || expenseHead;
      const vendorBillNumber = v.refDoc?.number || '';

      const taxableValue = r2(
        v.taxableAmount != null
          ? Number(v.taxableAmount)
          : Math.max(0, Number(v.amount || 0) - Number(v.gstAmount || 0))
      );
      const gstAmount = r2(
        v.gstAmount != null
          ? Number(v.gstAmount)
          : Math.max(0, Number(v.amount || 0) - taxableValue)
      );
      const gstPercent =
        v.gstPercent != null
          ? Number(v.gstPercent)
          : taxableValue > 0
            ? r2((gstAmount / taxableValue) * 100)
            : 0;
      const tdsAmount = r2(Number(v.tdsAmount || 0));
      const totalAmount = r2(Number(v.amount || taxableValue + gstAmount));
      const netPayable = r2(Math.max(0, totalAmount - tdsAmount));

      if (
        !matchesSearch(
          [
            v.number,
            vendorBillNumber,
            partyName,
            partyGstin,
            supMeta?.code,
            expenseHead,
            description,
            v.costCenter,
            v.category,
            paymentMode,
          ],
          opts.q
        )
      ) {
        continue;
      }

      docSet.add(`V:${String(v._id)}`);
      if (partyId || partyName) partySet.add(partyId || partyName);

      rows.push({
        rowId: `v-${String(v._id)}`,
        source: 'EXPENSE_VOUCHER',
        sourceLabel: 'Expense Voucher',
        docNumber: v.number,
        vendorBillNumber,
        date: isoDay(v.date),
        partyId,
        partyName,
        partyGstin,
        expenseHead,
        description,
        hsnOrSac: '',
        costCenter: v.costCenter || '',
        paymentMode,
        taxableValue,
        gstPercent,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 0,
        gstAmount,
        tdsAmount,
        totalAmount,
        netPayable,
        status: v.status,
      });
    }
  }

  // 2. Non-Stock & Service Purchase Bills (Vendor Bills with SERVICE / NON_STOCK items or unlinked service lines)
  if (wantedSource === 'ALL' || wantedSource === 'NON_STOCK_BILL') {
    for (const bill of bills) {
      if (wantedStatus === 'ACTIVE' && ['CANCELLED', 'DRAFT'].includes(bill.status)) continue;
      if (wantedStatus !== 'ALL' && wantedStatus !== 'ACTIVE' && bill.status !== wantedStatus) continue;

      const sup = resolveSupplier(bill);
      if (opts.supplierId && sup.supplierId !== opts.supplierId) continue;

      const billItems = bill.items || [];
      billItems.forEach((item, idx) => {
        if (!isNonStockOrServiceProduct(item)) return;

        const prod = resolveProduct(item);
        if (opts.productId && prod.productId !== opts.productId) return;

        const qty = Number(item.quantity || 0);
        const rate = r2(Number(item.unitPrice || 0));
        const taxableValue = r2(Number(item.taxableValue ?? qty * rate));
        const cgstAmount = r2(Number(item.cgstAmount || 0));
        const sgstAmount = r2(Number(item.sgstAmount || 0));
        const igstAmount = r2(Number(item.igstAmount || 0));
        const gstAmount = r2(cgstAmount + sgstAmount + igstAmount);
        const totalAmount = r2(Number(item.totalAmount ?? taxableValue + gstAmount));
        const gstPercent =
          taxableValue > 0
            ? r2(Number(item.cgstRate || 0) + Number(item.sgstRate || 0) + Number(item.igstRate || 0) || (gstAmount / taxableValue) * 100)
            : 0;
        const pObj = item.product && typeof item.product === 'object' ? (item.product as Record<string, unknown>) : null;
        const expenseHead =
          pObj?.productType === 'SERVICE'
            ? 'Service Procurement'
            : pObj?.stockType === 'NON_STOCK'
              ? 'Non-Stock Consumable'
              : 'Service / Non-Stock Bill';
        const description =
          item.description && item.description !== prod.productName
            ? `${prod.productName} — ${item.description}`
            : prod.productName;

        if (
          !matchesSearch(
            [
              bill.invoiceNumber,
              bill.vendorBillNumber,
              bill.poNumber,
              sup.supplierName,
              sup.supplierCode,
              sup.supplierGstin,
              expenseHead,
              description,
              prod.sku,
              prod.hsnCode,
            ],
            opts.q
          )
        ) {
          return;
        }

        docSet.add(`B:${String(bill._id)}`);
        if (sup.supplierId || sup.supplierName) partySet.add(sup.supplierId || sup.supplierName);

        rows.push({
          rowId: `b-${String(bill._id)}-${idx}`,
          source: 'NON_STOCK_BILL',
          sourceLabel: 'Service / Non-Stock Bill',
          docNumber: bill.invoiceNumber,
          vendorBillNumber: bill.vendorBillNumber || '',
          date: isoDay(bill.date),
          partyId: sup.supplierId,
          partyName: sup.supplierName,
          partyGstin: sup.supplierGstin,
          expenseHead,
          description,
          hsnOrSac: prod.hsnCode,
          costCenter: bill.poNumber ? `PO ${bill.poNumber}` : '',
          paymentMode: bill.status === 'PAID' ? 'Settled' : 'Vendor Payable',
          taxableValue,
          gstPercent,
          cgstAmount,
          sgstAmount,
          igstAmount,
          gstAmount,
          tdsAmount: 0,
          totalAmount,
          netPayable: totalAmount,
          status: bill.status,
        });
      });
    }
  }

  rows.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return b.docNumber.localeCompare(a.docNumber);
  });

  const summary = rows.reduce(
    (acc, r) => ({
      entryCount: acc.entryCount + 1,
      docCount: docSet.size,
      partyCount: partySet.size,
      voucherCount: acc.voucherCount + (r.source === 'EXPENSE_VOUCHER' ? 1 : 0),
      nonStockBillLineCount: acc.nonStockBillLineCount + (r.source === 'NON_STOCK_BILL' ? 1 : 0),
      taxableValue: r2(acc.taxableValue + r.taxableValue),
      gstAmount: r2(acc.gstAmount + r.gstAmount),
      tdsAmount: r2(acc.tdsAmount + r.tdsAmount),
      totalAmount: r2(acc.totalAmount + r.totalAmount),
      netPayable: r2(acc.netPayable + r.netPayable),
    }),
    {
      entryCount: 0,
      docCount: 0,
      partyCount: 0,
      voucherCount: 0,
      nonStockBillLineCount: 0,
      taxableValue: 0,
      gstAmount: 0,
      tdsAmount: 0,
      totalAmount: 0,
      netPayable: 0,
    }
  );

  return { rows, summary };
}

/* ============================================================================
 * 6–9. GOODS RECEIPT & PO vs GRN REPORTS
 * ============================================================================ */

export interface RawGRNItemDoc {
  product?:
    | { _id?: unknown; name?: string; sku?: string; uom?: string; hsnCode?: string }
    | unknown;
  orderedQty?: number;
  receivedQty?: number;
  unitPrice?: number;
  expiryDate?: Date | string;
  supplierBatchNo?: string;
  manufacturingDate?: Date | string;
  nonStock?: boolean;
  inspection?: string;
  acceptedQty?: number;
  scrapQty?: number;
  returnQty?: number;
  tests?: { name?: string; standard?: string; actual?: string; result?: string }[];
  putAway?: { warehouse?: string; zone?: string; rack?: string; bin?: string; at?: Date | string };
}

export interface RawGRNDoc {
  _id: unknown;
  number: string;
  po?: unknown;
  poNumber: string;
  supplier?:
    | { _id?: unknown; name?: string; code?: string; gstin?: string; city?: string; address?: string; phone?: string }
    | unknown;
  gateEntryNo?: string;
  vendorChallanNo?: string;
  vehicleNo?: string;
  checklist?: { quantityVerified?: boolean; packingIntact?: boolean; documentsVerified?: boolean };
  items?: RawGRNItemDoc[];
  status: string;
  inspectedBy?: string;
  inspectedAt?: Date | string;
  createdBy?: string;
  createdAt: Date | string;
}

export interface RawPurchaseOrderDoc {
  _id: unknown;
  poNumber: string;
  supplier?:
    | { _id?: unknown; name?: string; code?: string; gstin?: string }
    | unknown;
  items?: {
    lineNo?: number;
    product?:
      | { _id?: unknown; name?: string; sku?: string; uom?: string; hsnCode?: string }
      | unknown;
    deliveryDate?: Date | string;
    quantity?: number;
    receivedQuantity?: number;
    billedQuantity?: number;
    unitPrice?: number;
    totalPrice?: number;
  }[];
  status: string;
  totalAmount?: number;
  orderDate: Date | string;
  expectedDeliveryDate?: Date | string;
}

const r4 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 10000) / 10000;

function resolveGrnSupplier(grn: Pick<RawGRNDoc, 'supplier'>) {
  const s =
    grn.supplier && typeof grn.supplier === 'object'
      ? (grn.supplier as Record<string, unknown>)
      : null;
  return {
    supplierId: s?._id ? String(s._id) : grn.supplier ? String(grn.supplier) : '',
    supplierName: String(s?.name || 'Unknown Supplier'),
    supplierCode: String(s?.code || ''),
    supplierGstin: String(s?.gstin || ''),
    supplierCity: String(s?.city || ''),
    supplierAddress: String(s?.address || ''),
    supplierPhone: String(s?.phone || ''),
  };
}

function fmtLocation(p?: RawGRNItemDoc['putAway']): string {
  if (!p) return '';
  return [p.warehouse, p.zone, p.rack, p.bin].filter(Boolean).join(' / ');
}

export interface GRNZoomItemRow {
  lineIndex: number;
  productId: string;
  sku: string;
  itemName: string;
  hsnCode: string;
  uom: string;
  nonStock: boolean;
  orderedQty: number;
  receivedQty: number;
  acceptedQty: number;
  scrapQty: number;
  returnQty: number;
  varianceQty: number;
  unitPrice: number;
  receivedValue: number;
  acceptedValue: number;
  inspection: string;
  supplierBatchNo: string;
  manufacturingDate: string;
  expiryDate: string;
  putAwayLocation: string;
  testsSummary: string;
}

export interface GRNZoomRow {
  grnId: string;
  grnNumber: string;
  receiptDate: string;
  poId: string;
  poNumber: string;
  supplierId: string;
  supplierName: string;
  supplierCode: string;
  supplierGstin: string;
  supplierCity: string;
  supplierAddress: string;
  supplierPhone: string;
  gateEntryNo: string;
  vendorChallanNo: string;
  vehicleNo: string;
  checklist: { quantityVerified: boolean; packingIntact: boolean; documentsVerified: boolean };
  status: string;
  inspectedBy: string;
  inspectedAt: string;
  createdBy: string;
  linkedBills: string;
  itemCount: number;
  orderedQty: number;
  receivedQty: number;
  acceptedQty: number;
  rejectedQty: number;
  totalValue: number;
  items: GRNZoomItemRow[];
}

export function buildGRNZoomReport(
  grns: RawGRNDoc[],
  billRefsByGrn: Map<string, string[]>,
  opts: { productId?: string; q?: string; grnId?: string } = {}
) {
  const rows: GRNZoomRow[] = [];

  for (const grn of grns) {
    const sup = resolveGrnSupplier(grn);
    const itemsRaw = grn.items || [];
    if (
      opts.productId &&
      !itemsRaw.some(it => resolveProduct(it).productId === opts.productId)
    ) {
      continue;
    }

    const linkedBills = (billRefsByGrn.get(grn.number) || []).join(', ');
    const mappedItems: GRNZoomItemRow[] = itemsRaw.map((it, idx) => {
      const prod = resolveProduct(it);
      const orderedQty = r4(Number(it.orderedQty || 0));
      const receivedQty = r4(Number(it.receivedQty || 0));
      const acceptedQty = r4(Number(it.acceptedQty || 0));
      const scrapQty = r4(Number(it.scrapQty || 0));
      const returnQty = r4(Number(it.returnQty || 0));
      const unitPrice = r2(Number(it.unitPrice || 0));
      const testsSummary = (it.tests || [])
        .map(t => `${t.name || 'Test'}: ${t.result || '—'}${t.actual ? ` (${t.actual})` : ''}`)
        .join('; ');
      return {
        lineIndex: idx + 1,
        productId: prod.productId,
        sku: prod.sku,
        itemName: prod.productName,
        hsnCode: prod.hsnCode,
        uom: prod.uom,
        nonStock: Boolean(it.nonStock),
        orderedQty,
        receivedQty,
        acceptedQty,
        scrapQty,
        returnQty,
        varianceQty: orderedQty > 0 ? r4(receivedQty - orderedQty) : 0,
        unitPrice,
        receivedValue: r2(receivedQty * unitPrice),
        acceptedValue: r2(acceptedQty * unitPrice),
        inspection: String(it.inspection || 'PENDING'),
        supplierBatchNo: String(it.supplierBatchNo || ''),
        manufacturingDate: it.manufacturingDate ? isoDay(it.manufacturingDate) : '',
        expiryDate: it.expiryDate ? isoDay(it.expiryDate) : '',
        putAwayLocation: fmtLocation(it.putAway),
        testsSummary,
      };
    });

    if (
      !matchesSearch(
        [
          grn.number,
          grn.poNumber,
          grn.gateEntryNo,
          grn.vendorChallanNo,
          grn.vehicleNo,
          linkedBills,
          sup.supplierName,
          sup.supplierCode,
          sup.supplierGstin,
          ...mappedItems.flatMap(it => [it.itemName, it.sku, it.hsnCode, it.supplierBatchNo]),
        ],
        opts.q
      )
    ) {
      continue;
    }

    const orderedQty = r4(mappedItems.reduce((s, it) => s + it.orderedQty, 0));
    const receivedQty = r4(mappedItems.reduce((s, it) => s + it.receivedQty, 0));
    const acceptedQty = r4(mappedItems.reduce((s, it) => s + it.acceptedQty, 0));
    const rejectedQty = r4(mappedItems.reduce((s, it) => s + it.scrapQty + it.returnQty, 0));
    const totalValue = r2(mappedItems.reduce((s, it) => s + it.receivedValue, 0));

    rows.push({
      grnId: String(grn._id),
      grnNumber: grn.number,
      receiptDate: isoDay(grn.createdAt),
      poId: grn.po ? String(grn.po) : '',
      poNumber: grn.poNumber,
      supplierId: sup.supplierId,
      supplierName: sup.supplierName,
      supplierCode: sup.supplierCode,
      supplierGstin: sup.supplierGstin,
      supplierCity: sup.supplierCity,
      supplierAddress: sup.supplierAddress,
      supplierPhone: sup.supplierPhone,
      gateEntryNo: grn.gateEntryNo || '',
      vendorChallanNo: grn.vendorChallanNo || '',
      vehicleNo: grn.vehicleNo || '',
      checklist: {
        quantityVerified: Boolean(grn.checklist?.quantityVerified),
        packingIntact: Boolean(grn.checklist?.packingIntact),
        documentsVerified: Boolean(grn.checklist?.documentsVerified),
      },
      status: grn.status,
      inspectedBy: grn.inspectedBy || '',
      inspectedAt: grn.inspectedAt ? isoDay(grn.inspectedAt) : '',
      createdBy: grn.createdBy || '',
      linkedBills,
      itemCount: mappedItems.length,
      orderedQty,
      receivedQty,
      acceptedQty,
      rejectedQty,
      totalValue,
      items: mappedItems,
    });
  }

  const selectedGrn =
    (opts.grnId ? rows.find(r => r.grnId === opts.grnId || r.grnNumber === opts.grnId) : undefined) ||
    rows[0] ||
    null;

  const summary = rows.reduce(
    (acc, r) => ({
      grnCount: acc.grnCount + 1,
      itemLines: acc.itemLines + r.itemCount,
      receivedQty: r4(acc.receivedQty + r.receivedQty),
      acceptedQty: r4(acc.acceptedQty + r.acceptedQty),
      rejectedQty: r4(acc.rejectedQty + r.rejectedQty),
      totalValue: r2(acc.totalValue + r.totalValue),
    }),
    { grnCount: 0, itemLines: 0, receivedQty: 0, acceptedQty: 0, rejectedQty: 0, totalValue: 0 }
  );

  return { rows, selectedGrn, summary };
}

export interface ItemWiseGRNReceiptDetail {
  grnId: string;
  grnNumber: string;
  receiptDate: string;
  poNumber: string;
  supplierName: string;
  vendorChallanNo: string;
  receivedQty: number;
  acceptedQty: number;
  rejectedQty: number;
  unitPrice: number;
  value: number;
  inspection: string;
}

export interface ItemWiseGRNRow {
  key: string;
  productId: string;
  sku: string;
  itemName: string;
  hsnCode: string;
  uom: string;
  grnCount: number;
  poCount: number;
  supplierCount: number;
  receivedQty: number;
  acceptedQty: number;
  rejectedQty: number;
  pendingQcQty: number;
  avgRate: number;
  receivedValue: number;
  sharePct: number;
  lastReceiptDate: string;
  receipts: ItemWiseGRNReceiptDetail[];
}

export function buildItemWiseGRNRegister(
  grns: RawGRNDoc[],
  opts: { productId?: string; q?: string } = {}
) {
  interface ItemAcc {
    key: string;
    productId: string;
    sku: string;
    itemName: string;
    hsnCode: string;
    uom: string;
    grns: Set<string>;
    pos: Set<string>;
    suppliers: Set<string>;
    receivedQty: number;
    acceptedQty: number;
    rejectedQty: number;
    pendingQcQty: number;
    receivedValue: number;
    lastReceiptDate: string;
    receipts: ItemWiseGRNReceiptDetail[];
  }

  const map = new Map<string, ItemAcc>();

  for (const grn of grns) {
    const sup = resolveGrnSupplier(grn);
    const dateStr = isoDay(grn.createdAt);

    for (const it of grn.items || []) {
      const prod = resolveProduct(it);
      if (opts.productId && prod.productId !== opts.productId) continue;

      if (
        !matchesSearch(
          [
            prod.productName,
            prod.sku,
            prod.hsnCode,
            grn.number,
            grn.poNumber,
            grn.vendorChallanNo,
            sup.supplierName,
            sup.supplierCode,
          ],
          opts.q
        )
      ) {
        continue;
      }

      const key = prod.productId || `${prod.sku}|${prod.productName}`;
      let acc = map.get(key);
      if (!acc) {
        acc = {
          key,
          productId: prod.productId,
          sku: prod.sku,
          itemName: prod.productName,
          hsnCode: prod.hsnCode,
          uom: prod.uom,
          grns: new Set(),
          pos: new Set(),
          suppliers: new Set(),
          receivedQty: 0,
          acceptedQty: 0,
          rejectedQty: 0,
          pendingQcQty: 0,
          receivedValue: 0,
          lastReceiptDate: dateStr,
          receipts: [],
        };
        map.set(key, acc);
      }

      const recv = r4(Number(it.receivedQty || 0));
      const acpt = r4(Number(it.acceptedQty || 0));
      const rej = r4(Number(it.scrapQty || 0) + Number(it.returnQty || 0));
      const insp = String(it.inspection || 'PENDING');
      const rate = r2(Number(it.unitPrice || 0));
      const val = r2(recv * rate);

      acc.grns.add(String(grn._id));
      if (grn.poNumber) acc.pos.add(grn.poNumber);
      if (sup.supplierId || sup.supplierName) acc.suppliers.add(sup.supplierId || sup.supplierName);
      acc.receivedQty = r4(acc.receivedQty + recv);
      acc.acceptedQty = r4(acc.acceptedQty + acpt);
      acc.rejectedQty = r4(acc.rejectedQty + rej);
      if (insp === 'PENDING') acc.pendingQcQty = r4(acc.pendingQcQty + recv);
      acc.receivedValue = r2(acc.receivedValue + val);
      if (dateStr > acc.lastReceiptDate) acc.lastReceiptDate = dateStr;

      acc.receipts.push({
        grnId: String(grn._id),
        grnNumber: grn.number,
        receiptDate: dateStr,
        poNumber: grn.poNumber,
        supplierName: sup.supplierName,
        vendorChallanNo: grn.vendorChallanNo || '',
        receivedQty: recv,
        acceptedQty: acpt,
        rejectedQty: rej,
        unitPrice: rate,
        value: val,
        inspection: insp,
      });
    }
  }

  const totalVal = Array.from(map.values()).reduce((s, a) => s + a.receivedValue, 0);

  const rows: ItemWiseGRNRow[] = Array.from(map.values())
    .map(a => ({
      key: a.key,
      productId: a.productId,
      sku: a.sku,
      itemName: a.itemName,
      hsnCode: a.hsnCode,
      uom: a.uom,
      grnCount: a.grns.size,
      poCount: a.pos.size,
      supplierCount: a.suppliers.size,
      receivedQty: a.receivedQty,
      acceptedQty: a.acceptedQty,
      rejectedQty: a.rejectedQty,
      pendingQcQty: a.pendingQcQty,
      avgRate: a.receivedQty > 0 ? r2(a.receivedValue / a.receivedQty) : 0,
      receivedValue: a.receivedValue,
      sharePct: totalVal > 0 ? r2((a.receivedValue / totalVal) * 100) : 0,
      lastReceiptDate: a.lastReceiptDate,
      receipts: a.receipts.sort((x, y) => y.receiptDate.localeCompare(x.receiptDate)),
    }))
    .sort((a, b) => b.receivedValue - a.receivedValue);

  const summary = rows.reduce(
    (acc, r) => ({
      itemCount: acc.itemCount + 1,
      receivedQty: r4(acc.receivedQty + r.receivedQty),
      acceptedQty: r4(acc.acceptedQty + r.acceptedQty),
      rejectedQty: r4(acc.rejectedQty + r.rejectedQty),
      pendingQcQty: r4(acc.pendingQcQty + r.pendingQcQty),
      receivedValue: r2(acc.receivedValue + r.receivedValue),
    }),
    { itemCount: 0, receivedQty: 0, acceptedQty: 0, rejectedQty: 0, pendingQcQty: 0, receivedValue: 0 }
  );

  return { rows, summary };
}

export interface PartyWiseGRNDetail {
  grnId: string;
  grnNumber: string;
  receiptDate: string;
  poNumber: string;
  vendorChallanNo: string;
  gateEntryNo: string;
  vehicleNo: string;
  itemCount: number;
  receivedQty: number;
  acceptedQty: number;
  rejectedQty: number;
  receivedValue: number;
  status: string;
}

export interface PartyWiseGRNRow {
  supplierId: string;
  supplierName: string;
  supplierCode: string;
  supplierGstin: string;
  supplierCity: string;
  grnCount: number;
  poCount: number;
  distinctItems: number;
  totalReceivedQty: number;
  totalAcceptedQty: number;
  totalRejectedQty: number;
  qcPendingCount: number;
  totalReceivedValue: number;
  sharePct: number;
  lastReceiptDate: string;
  grns: PartyWiseGRNDetail[];
}

export function buildPartyWiseGRNRegister(grns: RawGRNDoc[], q?: string) {
  interface PartyAcc {
    supplierId: string;
    supplierName: string;
    supplierCode: string;
    supplierGstin: string;
    supplierCity: string;
    pos: Set<string>;
    items: Set<string>;
    totalReceivedQty: number;
    totalAcceptedQty: number;
    totalRejectedQty: number;
    qcPendingCount: number;
    totalReceivedValue: number;
    lastReceiptDate: string;
    grns: PartyWiseGRNDetail[];
  }

  const map = new Map<string, PartyAcc>();

  for (const grn of grns) {
    const sup = resolveGrnSupplier(grn);
    const itemsRaw = grn.items || [];
    const itemNames = itemsRaw.map(it => resolveProduct(it).productName);

    if (
      !matchesSearch(
        [
          sup.supplierName,
          sup.supplierCode,
          sup.supplierGstin,
          sup.supplierCity,
          grn.number,
          grn.poNumber,
          grn.vendorChallanNo,
          grn.gateEntryNo,
          ...itemNames,
        ],
        q
      )
    ) {
      continue;
    }

    const key = sup.supplierId || sup.supplierName;
    const dateStr = isoDay(grn.createdAt);
    let acc = map.get(key);
    if (!acc) {
      acc = {
        supplierId: sup.supplierId,
        supplierName: sup.supplierName,
        supplierCode: sup.supplierCode,
        supplierGstin: sup.supplierGstin,
        supplierCity: sup.supplierCity,
        pos: new Set(),
        items: new Set(),
        totalReceivedQty: 0,
        totalAcceptedQty: 0,
        totalRejectedQty: 0,
        qcPendingCount: 0,
        totalReceivedValue: 0,
        lastReceiptDate: dateStr,
        grns: [],
      };
      map.set(key, acc);
    }

    if (grn.poNumber) acc.pos.add(grn.poNumber);
    let recv = 0;
    let acpt = 0;
    let rej = 0;
    let val = 0;

    for (const it of itemsRaw) {
      const prod = resolveProduct(it);
      acc.items.add(prod.productId || prod.productName);
      const qRecv = Number(it.receivedQty || 0);
      recv += qRecv;
      acpt += Number(it.acceptedQty || 0);
      rej += Number(it.scrapQty || 0) + Number(it.returnQty || 0);
      val += qRecv * Number(it.unitPrice || 0);
    }

    recv = r4(recv);
    acpt = r4(acpt);
    rej = r4(rej);
    val = r2(val);

    acc.totalReceivedQty = r4(acc.totalReceivedQty + recv);
    acc.totalAcceptedQty = r4(acc.totalAcceptedQty + acpt);
    acc.totalRejectedQty = r4(acc.totalRejectedQty + rej);
    if (grn.status === 'QUARANTINE') acc.qcPendingCount += 1;
    acc.totalReceivedValue = r2(acc.totalReceivedValue + val);
    if (dateStr > acc.lastReceiptDate) acc.lastReceiptDate = dateStr;

    acc.grns.push({
      grnId: String(grn._id),
      grnNumber: grn.number,
      receiptDate: dateStr,
      poNumber: grn.poNumber,
      vendorChallanNo: grn.vendorChallanNo || '',
      gateEntryNo: grn.gateEntryNo || '',
      vehicleNo: grn.vehicleNo || '',
      itemCount: itemsRaw.length,
      receivedQty: recv,
      acceptedQty: acpt,
      rejectedQty: rej,
      receivedValue: val,
      status: grn.status,
    });
  }

  const grandTotal = Array.from(map.values()).reduce((s, a) => s + a.totalReceivedValue, 0);

  const rows: PartyWiseGRNRow[] = Array.from(map.values())
    .map(a => ({
      supplierId: a.supplierId,
      supplierName: a.supplierName,
      supplierCode: a.supplierCode,
      supplierGstin: a.supplierGstin,
      supplierCity: a.supplierCity,
      grnCount: a.grns.length,
      poCount: a.pos.size,
      distinctItems: a.items.size,
      totalReceivedQty: a.totalReceivedQty,
      totalAcceptedQty: a.totalAcceptedQty,
      totalRejectedQty: a.totalRejectedQty,
      qcPendingCount: a.qcPendingCount,
      totalReceivedValue: a.totalReceivedValue,
      sharePct: grandTotal > 0 ? r2((a.totalReceivedValue / grandTotal) * 100) : 0,
      lastReceiptDate: a.lastReceiptDate,
      grns: a.grns.sort((x, y) => y.receiptDate.localeCompare(x.receiptDate)),
    }))
    .sort((a, b) => b.totalReceivedValue - a.totalReceivedValue);

  const summary = rows.reduce(
    (acc, r) => ({
      supplierCount: acc.supplierCount + 1,
      grnCount: acc.grnCount + r.grnCount,
      totalReceivedQty: r4(acc.totalReceivedQty + r.totalReceivedQty),
      totalAcceptedQty: r4(acc.totalAcceptedQty + r.totalAcceptedQty),
      totalRejectedQty: r4(acc.totalRejectedQty + r.totalRejectedQty),
      totalReceivedValue: r2(acc.totalReceivedValue + r.totalReceivedValue),
    }),
    { supplierCount: 0, grnCount: 0, totalReceivedQty: 0, totalAcceptedQty: 0, totalRejectedQty: 0, totalReceivedValue: 0 }
  );

  return { rows, summary };
}

export interface POVsGRNRow {
  rowId: string;
  poId: string;
  poNumber: string;
  orderDate: string;
  expectedDeliveryDate: string;
  poStatus: string;
  supplierId: string;
  supplierName: string;
  supplierCode: string;
  supplierGstin: string;
  productId: string;
  sku: string;
  itemName: string;
  hsnCode: string;
  uom: string;
  orderedQty: number;
  receivedQty: number;
  acceptedQty: number;
  rejectedQty: number;
  pendingQty: number;
  excessQty: number;
  varianceQty: number;
  fulfillmentPct: number;
  unitPrice: number;
  orderedValue: number;
  receivedValue: number;
  pendingValue: number;
  grnCount: number;
  grnNumbers: string;
  grnRefs: { grnId: string; grnNumber: string }[];
  lastReceiptDate: string;
  deliveryStatus: 'PENDING' | 'PARTIAL' | 'FULFILLED' | 'EXCESS';
}

export function buildPOVsGRNReport(
  pos: RawPurchaseOrderDoc[],
  grns: RawGRNDoc[],
  opts: { productId?: string; varianceStatus?: string; q?: string } = {}
) {
  interface GrnAgg {
    receivedQty: number;
    acceptedQty: number;
    rejectedQty: number;
    grnRefs: Map<string, string>;
    lastReceiptDate: string;
  }

  // Index actual GRN receipts by (poId|productId) and fallback (poNumber|productId)
  const grnByPoProd = new Map<string, GrnAgg>();
  for (const grn of grns) {
    const poId = grn.po ? String(grn.po) : '';
    const dateStr = isoDay(grn.createdAt);
    for (const it of grn.items || []) {
      const prod = resolveProduct(it);
      const keys = [poId ? `${poId}|${prod.productId}` : '', `${grn.poNumber}|${prod.productId}`].filter(Boolean);
      for (const k of keys) {
        let agg = grnByPoProd.get(k);
        if (!agg) {
          agg = { receivedQty: 0, acceptedQty: 0, rejectedQty: 0, grnRefs: new Map(), lastReceiptDate: dateStr };
          grnByPoProd.set(k, agg);
        }
        agg.receivedQty = r4(agg.receivedQty + Number(it.receivedQty || 0));
        agg.acceptedQty = r4(agg.acceptedQty + Number(it.acceptedQty || 0));
        agg.rejectedQty = r4(agg.rejectedQty + Number(it.scrapQty || 0) + Number(it.returnQty || 0));
        agg.grnRefs.set(String(grn._id), grn.number);
        if (dateStr > agg.lastReceiptDate) agg.lastReceiptDate = dateStr;
      }
    }
  }

  const wantedVariance = (opts.varianceStatus || 'ALL').toUpperCase();
  const rows: POVsGRNRow[] = [];
  const uniquePos = new Set<string>();

  for (const po of pos) {
    const sObj =
      po.supplier && typeof po.supplier === 'object'
        ? (po.supplier as Record<string, unknown>)
        : null;
    const supplierId = sObj?._id ? String(sObj._id) : po.supplier ? String(po.supplier) : '';
    const supplierName = String(sObj?.name || 'Unknown Supplier');
    const supplierCode = String(sObj?.code || '');
    const supplierGstin = String(sObj?.gstin || '');
    const poId = String(po._id);
    const orderDate = isoDay(po.orderDate);
    const poExpDate = po.expectedDeliveryDate ? isoDay(po.expectedDeliveryDate) : '';

    (po.items || []).forEach((item, idx) => {
      const prod = resolveProduct(item);
      if (opts.productId && prod.productId !== opts.productId) return;

      const agg =
        grnByPoProd.get(`${poId}|${prod.productId}`) ||
        grnByPoProd.get(`${po.poNumber}|${prod.productId}`);

      const orderedQty = r4(Number(item.quantity || 0));
      const receivedQty = agg ? agg.receivedQty : r4(Number(item.receivedQuantity || 0));
      const acceptedQty = agg ? agg.acceptedQty : 0;
      const rejectedQty = agg ? agg.rejectedQty : 0;
      const pendingQty = r4(Math.max(0, orderedQty - receivedQty));
      const excessQty = r4(Math.max(0, receivedQty - orderedQty));
      const varianceQty = r4(receivedQty - orderedQty);
      const fulfillmentPct = orderedQty > 0 ? r2((receivedQty / orderedQty) * 100) : 0;
      const unitPrice = r2(Number(item.unitPrice || 0));

      const deliveryStatus: POVsGRNRow['deliveryStatus'] =
        excessQty > 1e-6
          ? 'EXCESS'
          : pendingQty <= 1e-6
            ? 'FULFILLED'
            : receivedQty > 1e-6
              ? 'PARTIAL'
              : 'PENDING';

      if (wantedVariance === 'SHORTAGE_PENDING' && pendingQty <= 1e-6) return;
      if (wantedVariance === 'PENDING' && deliveryStatus !== 'PENDING') return;
      if (wantedVariance === 'PARTIAL' && deliveryStatus !== 'PARTIAL') return;
      if (wantedVariance === 'EXCESS' && deliveryStatus !== 'EXCESS') return;
      if (wantedVariance === 'FULFILLED' && deliveryStatus !== 'FULFILLED') return;

      const grnRefs = agg
        ? Array.from(agg.grnRefs.entries()).map(([grnId, grnNumber]) => ({ grnId, grnNumber }))
        : [];
      const grnNumbers = grnRefs.map(g => g.grnNumber).join(', ');

      if (
        !matchesSearch(
          [
            po.poNumber,
            grnNumbers,
            supplierName,
            supplierCode,
            supplierGstin,
            prod.productName,
            prod.sku,
            prod.hsnCode,
            deliveryStatus,
          ],
          opts.q
        )
      ) {
        return;
      }

      uniquePos.add(poId);
      rows.push({
        rowId: `${poId}-${prod.productId || idx}`,
        poId,
        poNumber: po.poNumber,
        orderDate,
        expectedDeliveryDate: item.deliveryDate ? isoDay(item.deliveryDate) : poExpDate,
        poStatus: po.status,
        supplierId,
        supplierName,
        supplierCode,
        supplierGstin,
        productId: prod.productId,
        sku: prod.sku,
        itemName: prod.productName,
        hsnCode: prod.hsnCode,
        uom: prod.uom,
        orderedQty,
        receivedQty,
        acceptedQty,
        rejectedQty,
        pendingQty,
        excessQty,
        varianceQty,
        fulfillmentPct,
        unitPrice,
        orderedValue: r2(orderedQty * unitPrice),
        receivedValue: r2(receivedQty * unitPrice),
        pendingValue: r2(pendingQty * unitPrice),
        grnCount: grnRefs.length,
        grnNumbers,
        grnRefs,
        lastReceiptDate: agg?.lastReceiptDate || '',
        deliveryStatus,
      });
    });
  }

  rows.sort((a, b) => {
    if (a.orderDate !== b.orderDate) return b.orderDate.localeCompare(a.orderDate);
    return b.poNumber.localeCompare(a.poNumber);
  });

  const summary = rows.reduce(
    (acc, r) => ({
      poCount: uniquePos.size,
      lineCount: acc.lineCount + 1,
      orderedQty: r4(acc.orderedQty + r.orderedQty),
      receivedQty: r4(acc.receivedQty + r.receivedQty),
      pendingQty: r4(acc.pendingQty + r.pendingQty),
      excessQty: r4(acc.excessQty + r.excessQty),
      shortageLineCount: acc.shortageLineCount + (r.pendingQty > 1e-6 ? 1 : 0),
      excessLineCount: acc.excessLineCount + (r.excessQty > 1e-6 ? 1 : 0),
      fulfilledLineCount: acc.fulfilledLineCount + (r.deliveryStatus === 'FULFILLED' ? 1 : 0),
      orderedValue: r2(acc.orderedValue + r.orderedValue),
      receivedValue: r2(acc.receivedValue + r.receivedValue),
      pendingValue: r2(acc.pendingValue + r.pendingValue),
    }),
    {
      poCount: 0,
      lineCount: 0,
      orderedQty: 0,
      receivedQty: 0,
      pendingQty: 0,
      excessQty: 0,
      shortageLineCount: 0,
      excessLineCount: 0,
      fulfilledLineCount: 0,
      orderedValue: 0,
      receivedValue: 0,
      pendingValue: 0,
    }
  );

  return { rows, summary };
}
