'use client';

import { Fragment, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  FileSpreadsheet,
  Printer,
  RefreshCcw,
  Search,
  X,
} from 'lucide-react';
import { TableShimmer } from '@/components/workspace/Shimmer';
import OfficialPurchaseReportPrint from '@/components/reports/OfficialPurchaseReportPrint';
import type { CompanyPrintInfo } from '@/components/reports/OfficialSalesReportPrint';
import {
  PURCHASE_REPORT_TYPES,
  type DateWisePurchaseRow,
  type ExpensePurchaseRow,
  type GRNZoomRow,
  type ItemWiseGRNRow,
  type ItemWisePurchaseRow,
  type PartyWiseGRNRow,
  type POVsGRNRow,
  type POZoomRow,
  type PurchaseRegisterRow,
  type PurchaseReportType,
  type PurchaseReturnRow,
  type PurchaseTaxDetailRow,
  type PurchaseTaxSummaryRow,
} from '@/lib/purchaseReports';

interface FilterOption {
  _id: string;
  name: string;
  code?: string;
  sku?: string;
  productType?: string;
  stockType?: string;
}

interface ReportResponse {
  type: PurchaseReportType;
  from: string;
  to: string;
  rows: unknown[];
  detailRows?: PurchaseTaxDetailRow[];
  selectedPo?: POZoomRow | null;
  selectedGrn?: GRNZoomRow | null;
  summary: Record<string, number>;
  filterOptions?: {
    suppliers: FilterOption[];
    products: FilterOption[];
  };
  company?: CompanyPrintInfo;
  generatedBy?: string;
  error?: string;
}

const VALID_TABS = new Set<PurchaseReportType>(PURCHASE_REPORT_TYPES.map(t => t.id));
const resolveTab = (raw: string | null): PurchaseReportType =>
  raw && VALID_TABS.has(raw as PurchaseReportType) ? (raw as PurchaseReportType) : 'purchase-register';

const inr = (n: number | undefined | null) =>
  (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const qtyFmt = (n: number | undefined | null) =>
  (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 3 });

const fmtDate = (iso: string) => {
  if (!iso) return '—';
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

function currentFyStart(): string {
  const now = new Date();
  const y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return `${y}-04-01`;
}

function currentMonthStart(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
}

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function statusPillClass(status: string): string {
  if (
    status === 'PAID' ||
    status === 'DISPATCHED' ||
    status === 'POSTED' ||
    status === 'PUT_AWAY' ||
    status === 'ACCEPTED' ||
    status === 'FULFILLED' ||
    status === 'RECEIVED'
  ) {
    return 'px-pill px-pill--ok';
  }
  if (
    status === 'ISSUED' ||
    status === 'PARTIAL' ||
    status === 'RAISED' ||
    status === 'QC_DONE' ||
    status === 'ORDERED' ||
    status === 'PARTIALLY_RECEIVED'
  ) {
    return 'px-pill px-pill--info';
  }
  if (
    status === 'CANCELLED' ||
    status === 'VOIDED' ||
    status === 'REJECTED' ||
    status === 'EXCESS'
  ) {
    return 'px-pill px-pill--bad';
  }
  return 'px-pill px-pill--warn';
}

function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const esc = (v: unknown) => {
    const s = String(v ?? '');
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.map(esc).join(','), ...rows.map(r => r.map(esc).join(','))].join('\r\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function PurchaseReportsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rep = resolveTab(searchParams.get('tab'));
  const urlGrnId = searchParams.get('grnId') || '';
  const urlPoId = searchParams.get('poId') || '';

  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [from, setFrom] = useState<string>(() => currentFyStart());
  const [to, setTo] = useState<string>(() => today);
  const [supplierId, setSupplierId] = useState('');
  const [productId, setProductId] = useState('');
  const [statusByTab, setStatusByTab] = useState<Partial<Record<PurchaseReportType, string>>>({});
  const [reason, setReason] = useState('ALL');
  const [source, setSource] = useState('ALL');
  const [variance, setVariance] = useState('ALL');
  const [supplyType, setSupplyType] = useState('ALL');
  const [taxRate, setTaxRate] = useState('ALL');
  const [taxView, setTaxView] = useState<'BOTH' | 'SUMMARY' | 'DETAIL'>('BOTH');
  const [selectedTaxSlabKey, setSelectedTaxSlabKey] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  const [data, setData] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [sort, setSort] = useState<{ key: string; desc: boolean } | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewStamp, setPreviewStamp] = useState('');

  const selectedGrnId = urlGrnId;
  const selectedPoId = urlPoId;
  const status = statusByTab[rep] || 'ACTIVE';
  const setStatus = (next: string) => setStatusByTab(prev => ({ ...prev, [rep]: next }));

  const selectTab = (next: PurchaseReportType, extraQuery = '') => {
    setExpanded({});
    setSort(null);
    setLoading(true);
    router.replace(`/dashboard/reports/purchase?tab=${next}${extraQuery}`, { scroll: false });
  };

  const openGrnZoom = (grnId: string) => {
    selectTab('grn-zoom', grnId ? `&grnId=${encodeURIComponent(grnId)}` : '');
  };

  const openPoZoom = (poId: string) => {
    selectTab('po-zoom', poId ? `&poId=${encodeURIComponent(poId)}` : '');
  };

  const load = useCallback(() => {
    setLoading(true);
    setReloadTick(t => t + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const sp = new URLSearchParams({
      type: rep,
      from,
      to,
      status,
    });
    if (supplierId) sp.set('supplierId', supplierId);
    if (productId && rep !== 'date-wise') {
      sp.set('productId', productId);
    }
    if (rep === 'purchase-return' && reason !== 'ALL') sp.set('reason', reason);
    if ((rep === 'expense-purchase' || rep === 'purchase-tax') && source !== 'ALL') sp.set('source', source);
    if (rep === 'purchase-tax' && supplyType !== 'ALL') sp.set('supplyType', supplyType);
    if (rep === 'purchase-tax' && taxRate !== 'ALL') sp.set('taxRate', taxRate);
    if (rep === 'po-zoom' && selectedPoId) sp.set('poId', selectedPoId);
    if (rep === 'grn-zoom' && selectedGrnId) sp.set('grnId', selectedGrnId);
    if (rep === 'po-vs-grn' && variance !== 'ALL') sp.set('varianceStatus', variance);
    if (q.trim()) sp.set('q', q.trim());

    fetch(`/api/reports/purchase?${sp.toString()}`, { cache: 'no-store' })
      .then(async res => {
        const json = (await res.json().catch(() => ({}))) as ReportResponse;
        if (!res.ok) throw new Error(json.error || `Failed to load report (${res.status})`);
        return json;
      })
      .then(json => {
        if (!cancelled) {
          setError('');
          setData(json);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load purchase report.');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [rep, from, to, supplierId, productId, status, reason, source, variance, supplyType, taxRate, selectedPoId, selectedGrnId, q, reloadTick]);

  const activeMeta = PURCHASE_REPORT_TYPES.find(t => t.id === rep) || PURCHASE_REPORT_TYPES[0];
  const suppliers = data?.filterOptions?.suppliers || [];
  const allProducts = useMemo(() => data?.filterOptions?.products || [], [data?.filterOptions?.products]);
  const products = useMemo(
    () =>
      rep === 'expense-purchase'
        ? allProducts.filter(p => p.stockType === 'NON_STOCK' || p.productType === 'SERVICE')
        : allProducts,
    [allProducts, rep]
  );
  const summary = data?.summary || {};

  const sortedRows = useMemo(() => {
    const raw = (data?.rows || []) as Record<string, unknown>[];
    if (!sort) return raw;
    return [...raw].sort((a, b) => {
      const av = a[sort.key];
      const bv = b[sort.key];
      const cmp =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av ?? '').localeCompare(String(bv ?? ''), undefined, { numeric: true });
      return sort.desc ? -cmp : cmp;
    });
  }, [data?.rows, sort]);

  const toggleSort = (key: string) => {
    setSort(prev => (prev?.key === key ? (prev.desc ? null : { key, desc: true }) : { key, desc: false }));
  };

  const renderSortIcon = (key: string) => {
    if (sort?.key !== key) return null;
    return sort.desc ? <ArrowDown className="px-list__sort" /> : <ArrowUp className="px-list__sort" />;
  };

  const applyPreset = (preset: 'today' | 'month' | '30d' | 'fy' | 'all') => {
    if (preset === 'today') {
      setFrom(today);
      setTo(today);
    } else if (preset === 'month') {
      setFrom(currentMonthStart());
      setTo(today);
    } else if (preset === '30d') {
      setFrom(daysAgoIso(30));
      setTo(today);
    } else if (preset === 'fy') {
      setFrom(currentFyStart());
      setTo(today);
    } else {
      setFrom('2020-01-01');
      setTo(today);
    }
  };

  const handleExport = () => {
    if (!data) return;
    const stamp = `${from}_to_${to}`;

    if (rep === 'purchase-register') {
      const rows = sortedRows as unknown as PurchaseRegisterRow[];
      downloadCsv(
        `purchase-register-${stamp}`,
        ['Date', 'Bill No', 'Vendor Bill No', 'PO No', 'GRN Refs', 'Supplier', 'GSTIN', 'SKU', 'Item', 'HSN', 'UOM', 'Qty', 'Returned Qty', 'Rate', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Tax', 'Total Amount', 'Status'],
        rows.map(r => [r.date, r.billNumber, r.vendorBillNumber, r.poNumber, r.grnRefs, r.supplierName, r.supplierGstin, r.sku, r.itemName, r.hsnCode, r.uom, r.quantity, r.returnedQty, r.rate, r.taxableValue, r.cgstAmount, r.sgstAmount, r.igstAmount, r.taxAmount, r.totalAmount, r.status])
      );
    } else if (rep === 'item-wise') {
      const rows = sortedRows as unknown as ItemWisePurchaseRow[];
      downloadCsv(
        `item-wise-purchase-register-${stamp}`,
        ['SKU', 'Item Name', 'HSN', 'UOM', 'Bills (Freq)', 'Suppliers', 'Total Qty', 'Returned Qty', 'Net Qty', 'Min Rate', 'Max Rate', 'Avg Rate', 'Taxable Value', 'Total Tax', 'Total Spend', 'Spend Share %', 'Last Purchased'],
        rows.map(r => [r.sku, r.itemName, r.hsnCode, r.uom, r.billCount, r.supplierCount, r.totalQuantity, r.returnedQty, r.netQuantity, r.minRate, r.maxRate, r.avgRate, r.taxableValue, r.taxAmount, r.totalAmount, r.sharePct, r.lastPurchasedDate])
      );
    } else if (rep === 'date-wise') {
      const rows = sortedRows as unknown as DateWisePurchaseRow[];
      downloadCsv(
        `date-wise-purchase-register-${stamp}`,
        ['Date', 'Bill No', 'Vendor Bill No', 'PO No', 'GRN Refs', 'Supplier', 'GSTIN', 'Items', 'Total Qty', 'Taxable Value', 'Total Tax', 'TCS', 'Total Amount', 'Paid', 'Credited', 'Balance Due', 'Status'],
        rows.map(r => [r.date, r.billNumber, r.vendorBillNumber, r.poNumber, r.grnRefs, r.supplierName, r.supplierGstin, r.itemCount, r.totalQuantity, r.taxableValue, r.taxAmount, r.tcsAmount, r.totalAmount, r.amountPaid, r.creditedAmount, r.balanceDue, r.status])
      );
    } else if (rep === 'expense-purchase') {
      const rows = sortedRows as unknown as ExpensePurchaseRow[];
      downloadCsv(
        `expense-purchase-register-${stamp}`,
        ['Date', 'Source', 'Doc No', 'Vendor Ref', 'Party / Vendor', 'GSTIN', 'Expense Head / Category', 'Particulars', 'HSN / SAC', 'Cost Centre', 'Payment Mode', 'Taxable Value', 'GST %', 'GST Amount', 'TDS', 'Total Amount', 'Net Payable', 'Status'],
        rows.map(r => [r.date, r.sourceLabel, r.docNumber, r.vendorBillNumber, r.partyName, r.partyGstin, r.expenseHead, r.description, r.hsnOrSac, r.costCenter, r.paymentMode, r.taxableValue, r.gstPercent, r.gstAmount, r.tdsAmount, r.totalAmount, r.netPayable, r.status])
      );
    } else if (rep === 'purchase-tax') {
      const detail = data.detailRows || [];
      downloadCsv(
        `purchase-tax-detail-${stamp}`,
        ['Date', 'Source', 'Doc No', 'Vendor Bill No', 'Supplier / Vendor', 'GSTIN', 'Item / Expense Head', 'HSN / SAC', 'Tax Category', 'GST Rate %', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Expense GST', 'Total Input Tax', 'Total Value', 'Status'],
        detail.map(d => [d.date, d.sourceLabel, d.docNumber, d.vendorBillNumber, d.supplierName, d.supplierGstin, d.itemOrHead, d.hsnOrSac, d.taxCategory, d.gstRate, d.taxableValue, d.cgstAmount, d.sgstAmount, d.igstAmount, d.expenseGstAmount, d.totalTax, d.totalAmount, d.status])
      );
    } else if (rep === 'po-zoom') {
      const po = data.selectedPo;
      if (!po) return;
      downloadCsv(
        `po-zoom-${po.poNumber}-${stamp}`,
        ['PO No', 'Order Date', 'Expected Date', 'Status', 'Supplier', 'GSTIN', 'Linked GRNs', 'Linked Bills', 'Line No', 'SKU', 'Item', 'HSN', 'UOM', 'Due Date', 'Ordered Qty', 'Received Qty', 'Billed Qty', 'Pending Qty', 'Fulfillment %', 'Rate', 'Line Total'],
        po.items.map(it => [po.poNumber, po.orderDate, po.expectedDeliveryDate, po.status, po.supplierName, po.supplierGstin, po.grnNumbers, po.billNumbers, it.lineNo, it.sku, it.itemName, it.hsnCode, it.uom, it.deliveryDate, it.orderedQty, it.receivedQty, it.billedQty, it.pendingQty, it.fulfillmentPct, it.unitPrice, it.totalPrice])
      );
    } else if (rep === 'grn-zoom') {
      const grn = data.selectedGrn;
      if (!grn) return;
      downloadCsv(
        `grn-zoom-${grn.grnNumber}-${stamp}`,
        ['GRN No', 'Receipt Date', 'PO No', 'Supplier', 'GSTIN', 'Gate Entry', 'Challan No', 'Vehicle No', 'Linked Bills', 'SKU', 'Item', 'HSN', 'UOM', 'Batch No', 'Expiry Date', 'Ordered Qty', 'Received Qty', 'Accepted Qty', 'Returned Qty', 'Scrap Qty', 'QC Status', 'Put-Away Bin', 'Unit Rate', 'Received Value'],
        grn.items.map(it => [grn.grnNumber, grn.receiptDate, grn.poNumber, grn.supplierName, grn.supplierGstin, grn.gateEntryNo, grn.vendorChallanNo, grn.vehicleNo, grn.linkedBills, it.sku, it.itemName, it.hsnCode, it.uom, it.supplierBatchNo, it.expiryDate, it.orderedQty, it.receivedQty, it.acceptedQty, it.returnQty, it.scrapQty, it.inspection, it.putAwayLocation, it.unitPrice, it.receivedValue])
      );
    } else if (rep === 'grn-item-wise') {
      const rows = sortedRows as unknown as ItemWiseGRNRow[];
      downloadCsv(
        `item-wise-grn-register-${stamp}`,
        ['SKU', 'Item Name', 'HSN', 'UOM', 'GRNs', 'Suppliers', 'Received Qty', 'Accepted Qty', 'Rejected / Ret Qty', 'Pending QC Qty', 'Avg Rate', 'Receipt Value', 'Share %', 'Last Receipt'],
        rows.map(r => [r.sku, r.itemName, r.hsnCode, r.uom, r.grnCount, r.supplierCount, r.receivedQty, r.acceptedQty, r.rejectedQty, r.pendingQcQty, r.avgRate, r.receivedValue, r.sharePct, r.lastReceiptDate])
      );
    } else if (rep === 'grn-party-wise') {
      const rows = sortedRows as unknown as PartyWiseGRNRow[];
      downloadCsv(
        `party-wise-grn-register-${stamp}`,
        ['Supplier', 'Code', 'GSTIN', 'City', 'GRNs', 'POs', 'Distinct Items', 'Received Qty', 'Accepted Qty', 'Rejected / Ret Qty', 'Pending QC GRNs', 'Receipt Value', 'Share %', 'Last Receipt'],
        rows.map(r => [r.supplierName, r.supplierCode, r.supplierGstin, r.supplierCity, r.grnCount, r.poCount, r.distinctItems, r.totalReceivedQty, r.totalAcceptedQty, r.totalRejectedQty, r.qcPendingCount, r.totalReceivedValue, r.sharePct, r.lastReceiptDate])
      );
    } else if (rep === 'po-vs-grn') {
      const rows = sortedRows as unknown as POVsGRNRow[];
      downloadCsv(
        `po-vs-grn-report-${stamp}`,
        ['PO No', 'Order Date', 'Expected Date', 'PO Status', 'Supplier', 'GSTIN', 'SKU', 'Item', 'UOM', 'Ordered Qty', 'Received Qty', 'Accepted Qty', 'Rejected Qty', 'Pending Qty', 'Excess Qty', 'Fulfillment %', 'Delivery Status', 'Unit Rate', 'Ordered Value', 'Received Value', 'Pending Value', 'GRN Refs', 'Last Receipt'],
        rows.map(r => [r.poNumber, r.orderDate, r.expectedDeliveryDate, r.poStatus, r.supplierName, r.supplierGstin, r.sku, r.itemName, r.uom, r.orderedQty, r.receivedQty, r.acceptedQty, r.rejectedQty, r.pendingQty, r.excessQty, r.fulfillmentPct, r.deliveryStatus, r.unitPrice, r.orderedValue, r.receivedValue, r.pendingValue, r.grnNumbers, r.lastReceiptDate])
      );
    } else {
      const rows = sortedRows as unknown as PurchaseReturnRow[];
      downloadCsv(
        `purchase-return-register-${stamp}`,
        ['Return Date', 'Return / Note No', 'Type', 'Supplier', 'GSTIN', 'Reason', 'GRN No', 'Bill No', 'Debit Note No', 'PO No', 'Materials', 'Qty', 'UOM', 'Base Value', 'GST %', 'GST Reversal', 'Total Return Value', 'Status'],
        rows.map(r => [r.returnDate, r.returnNumber, r.source, r.supplierName, r.supplierGstin, r.reasonLabel, r.grnNumber, r.billNumber, r.debitNoteNumber, r.poNumber, r.productsSummary, r.quantity, r.uom, r.taxableAmount, r.gstPercent, r.gstAmount, r.totalAmount, r.status])
      );
    }
  };

  const activeSupplierLabel = supplierId ? suppliers.find(s => s._id === supplierId)?.name : undefined;
  const activeProductLabel = productId ? products.find(p => p._id === productId)?.name : undefined;
  const sourceLabels: Record<string, string> = {
    ALL: 'All Sources',
    EXPENSE_VOUCHER: 'Expense Vouchers Only',
    NON_STOCK_BILL: 'Service / Non-Stock Bills Only',
  };
  const varianceLabels: Record<string, string> = {
    ALL: 'All PO Lines',
    SHORTAGE_PENDING: 'Shortage / Pending Delivery',
    PENDING: 'Not Yet Received',
    PARTIAL: 'Partially Received',
    EXCESS: 'Excess Receipts Only',
    FULFILLED: 'Fully Received Lines',
  };
  const statusLabels: Record<string, string> = {
    ACTIVE:
      rep === 'purchase-return'
        ? 'Active'
        : rep === 'expense-purchase' || rep === 'purchase-tax'
          ? 'Posted Vouchers & Booked Bills'
          : rep === 'grn-zoom' || rep === 'grn-item-wise' || rep === 'grn-party-wise'
            ? 'All GRNs'
            : rep === 'po-vs-grn' || rep === 'po-zoom'
              ? 'Active POs (Excl. Draft/Cancelled)'
              : 'Booked (Excl. Draft/Cancelled)',
    QUARANTINE: 'Quarantine',
    QC_DONE: 'QC Done',
    PUT_AWAY: 'Put Away',
    ORDERED: 'Ordered',
    PARTIALLY_RECEIVED: 'Partially Received',
    RECEIVED: 'Received',
    PENDING_APPROVAL: 'Pending Approval',
    ISSUED: 'Issued / Unpaid',
    PARTIAL: 'Partial Paid',
    PAID: 'Paid',
    RAISED: 'Raised',
    DISPATCHED: 'Dispatched',
    POSTED: 'Posted',
    VOIDED: 'Voided',
    DRAFT: 'Draft',
    CANCELLED: 'Cancelled',
    ALL: 'All Statuses',
  };

  const openPreview = () => {
    setPreviewStamp(
      new Date().toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    );
    setPreviewOpen(true);
  };

  useEffect(() => {
    if (!previewOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setPreviewOpen(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [previewOpen]);

  return (
    <div className="mx-auto max-w-[1440px] space-y-4 pb-8">
      {/* Official A4 Print Document (rendered only in print media) */}
      {data && (
        <OfficialPurchaseReportPrint
          reportType={rep}
          reportTitle={activeMeta.label}
          from={from}
          to={to}
          statusLabel={statusLabels[status] || status}
          sourceLabel={rep === 'expense-purchase' && source !== 'ALL' ? sourceLabels[source] : undefined}
          varianceLabel={rep === 'po-vs-grn' && variance !== 'ALL' ? varianceLabels[variance] : undefined}
          supplierLabel={activeSupplierLabel}
          productLabel={activeProductLabel}
          searchQuery={q.trim() || undefined}
          company={data.company}
          generatedBy={data.generatedBy}
          generatedAt={previewStamp || undefined}
          rows={sortedRows}
          detailRows={data.detailRows}
          selectedPo={data.selectedPo}
          selectedGrn={data.selectedGrn}
          summary={summary}
        />
      )}

      {/* A4 Print Preview Modal */}
      {previewOpen && data && (
        <div
          className="px-overlay no-print"
          onMouseDown={e => {
            if (e.target === e.currentTarget) setPreviewOpen(false);
          }}
        >
          <div
            className="px-dialog px-pdf"
            style={{ width: 'min(900px, 96vw)' }}
            role="dialog"
            aria-modal="true"
            aria-label={`Preview ${activeMeta.label}`}
          >
            <div className="px-dialog__title">
              <span className="flex-1 truncate">A4 Preview · {activeMeta.label}</span>
              <button type="button" className="px-btn px-btn--primary" onClick={() => window.print()}>
                <Printer className="h-4 w-4" />
                <span>Print</span>
              </button>
              <button type="button" className="px-btn" onClick={handleExport} disabled={!sortedRows.length}>
                <Download className="h-4 w-4" />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                className="px-doc__close"
                onClick={() => setPreviewOpen(false)}
                aria-label="Close preview"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="px-pdf__body overflow-auto p-3 sm:p-5">
              <div className="px-a4-sheet">
                <OfficialPurchaseReportPrint
                  preview
                  reportType={rep}
                  reportTitle={activeMeta.label}
                  from={from}
                  to={to}
                  statusLabel={statusLabels[status] || status}
                  sourceLabel={rep === 'expense-purchase' && source !== 'ALL' ? sourceLabels[source] : undefined}
                  varianceLabel={rep === 'po-vs-grn' && variance !== 'ALL' ? varianceLabels[variance] : undefined}
                  supplierLabel={activeSupplierLabel}
                  productLabel={activeProductLabel}
                  searchQuery={q.trim() || undefined}
                  company={data.company}
                  generatedBy={data.generatedBy}
                  generatedAt={previewStamp}
                  rows={sortedRows}
                  detailRows={data.detailRows}
                  selectedPo={data.selectedPo}
                  selectedGrn={data.selectedGrn}
                  summary={summary}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Interactive Screen Card */}
      <section className="px-doc no-print">
        <header className="px-doc__head no-print">
          <div className="min-w-0 flex-1">
            <div className="px-doc__kind">Procurement &amp; Payables Analytics</div>
            <h1 className="px-doc__no flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-[#1a86e8] shrink-0" />
              <span>Purchase Reports</span>
            </h1>
            <p className="text-xs text-[var(--px-muted)] mt-0.5">{activeMeta.description}</p>
          </div>
          <div className="px-actions">
            <button type="button" className="px-btn" onClick={load} disabled={loading}>
              <RefreshCcw className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
            <button type="button" className="px-btn px-btn--primary" onClick={handleExport} disabled={!sortedRows.length}>
              <Download />
              <span>Export CSV</span>
            </button>
            <button type="button" className="px-btn" onClick={openPreview} disabled={!data}>
              <Eye />
              <span>Preview</span>
            </button>
          </div>
        </header>

        {/* Report Tabs */}
        <div className="px-tabs no-print overflow-x-auto whitespace-nowrap" role="tablist" aria-label="Purchase report types">
          {PURCHASE_REPORT_TYPES.map(t => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={rep === t.id}
              onClick={() => selectTab(t.id)}
              className={`px-tab shrink-0 ${rep === t.id ? 'is-active' : ''}`}
            >
              {t.shortLabel}
            </button>
          ))}
        </div>

        {/* Filters & Date Presets */}
        <div className="px-doc__section space-y-2.5 no-print">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[var(--px-muted)] mr-1">
              <Calendar className="h-3.5 w-3.5" /> Quick Period:
            </span>
            {[
              ['today', 'Today'],
              ['month', 'This Month'],
              ['30d', 'Last 30 Days'],
              ['fy', 'This FY'],
              ['all', 'All Time'],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key as 'today' | 'month' | '30d' | 'fy' | 'all')}
                className="px-chip"
                style={{ paddingLeft: 10 }}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="px-list__filters">
            <label className="px-list__date">
              From
              <input type="date" className="px-input" value={from} onChange={e => setFrom(e.target.value)} />
            </label>
            <label className="px-list__date">
              To
              <input type="date" className="px-input" value={to} onChange={e => setTo(e.target.value)} />
            </label>

            <select
              className="px-input"
              style={{ width: 'auto', minWidth: 180, maxWidth: 260 }}
              aria-label="Filter by supplier"
              value={supplierId}
              onChange={e => setSupplierId(e.target.value)}
            >
              <option value="">All Suppliers</option>
              {suppliers.map(s => (
                <option key={s._id} value={s._id}>
                  {s.name} {s.code ? `(${s.code})` : ''}
                </option>
              ))}
            </select>

            {rep !== 'date-wise' && (
              <select
                className="px-input"
                style={{ width: 'auto', minWidth: 180, maxWidth: 260 }}
                aria-label="Filter by item"
                value={productId}
                onChange={e => setProductId(e.target.value)}
              >
                <option value="">
                  {rep === 'expense-purchase' ? 'All Services / Non-Stock Items' : 'All Items / Materials'}
                </option>
                {products.map(p => (
                  <option key={p._id} value={p._id}>
                    {p.name} {p.sku ? `(${p.sku})` : ''}
                  </option>
                ))}
              </select>
            )}

            {rep === 'po-vs-grn' && (
              <select
                className="px-input"
                style={{ width: 'auto', minWidth: 175 }}
                aria-label="Filter by receipt variance"
                value={variance}
                onChange={e => setVariance(e.target.value)}
              >
                <option value="ALL">All Receipt Variances</option>
                <option value="SHORTAGE_PENDING">Shortage / Pending Delivery</option>
                <option value="PENDING">Not Yet Received</option>
                <option value="PARTIAL">Partially Received</option>
                <option value="EXCESS">Excess Receipts</option>
                <option value="FULFILLED">Fully Received</option>
              </select>
            )}

            {(rep === 'expense-purchase' || rep === 'purchase-tax') && (
              <select
                className="px-input"
                style={{ width: 'auto', minWidth: 175 }}
                aria-label="Filter by expense source"
                value={source}
                onChange={e => setSource(e.target.value)}
              >
                <option value="ALL">
                  {rep === 'purchase-tax' ? 'All Purchase Sources' : 'All Non-Stock Sources'}
                </option>
                {rep === 'purchase-tax' && <option value="PURCHASE_BILL">Vendor Bills Only</option>}
                <option value="EXPENSE_VOUCHER">Expense Vouchers</option>
                {rep === 'expense-purchase' && <option value="NON_STOCK_BILL">Service / Non-Stock Bills</option>}
              </select>
            )}

            {rep === 'purchase-tax' && (
              <>
                <select
                  className="px-input"
                  style={{ width: 'auto', minWidth: 175 }}
                  aria-label="Filter by supply type"
                  value={supplyType}
                  onChange={e => setSupplyType(e.target.value)}
                >
                  <option value="ALL">All Supply Categories</option>
                  <option value="INTRA_STATE">Intra-State (CGST + SGST)</option>
                  <option value="INTER_STATE">Inter-State (IGST)</option>
                  <option value="EXPENSE_ITC">Expense Voucher Input GST</option>
                  <option value="ZERO_EXEMPT">0% / Exempt / Unregistered</option>
                </select>
                <select
                  className="px-input"
                  style={{ width: 'auto', minWidth: 125 }}
                  aria-label="Filter by GST rate"
                  value={taxRate}
                  onChange={e => setTaxRate(e.target.value)}
                >
                  <option value="ALL">All GST Rates</option>
                  <option value="28">28% GST</option>
                  <option value="18">18% GST</option>
                  <option value="12">12% GST</option>
                  <option value="5">5% GST</option>
                  <option value="0">0% Exempt</option>
                </select>
              </>
            )}

            {rep === 'purchase-return' && (
              <select
                className="px-input"
                style={{ width: 'auto', minWidth: 170 }}
                aria-label="Filter by return reason"
                value={reason}
                onChange={e => setReason(e.target.value)}
              >
                <option value="ALL">All Reasons</option>
                <option value="PURCHASE_RETURN">Purchase return</option>
                <option value="DEFICIENCY">Deficiency in goods/services</option>
                <option value="RATE_DIFFERENCE">Rate difference</option>
                <option value="POST_SALE_DISCOUNT">Post-purchase discount</option>
                <option value="CORRECTION">Correction in bill</option>
                <option value="OTHERS">Others</option>
              </select>
            )}

            <select
              className="px-input"
              style={{ width: 'auto', minWidth: 145 }}
              aria-label="Filter by status"
              value={status}
              onChange={e => setStatus(e.target.value)}
            >
              {rep === 'purchase-return' ? (
                <>
                  <option value="ACTIVE">Active (RTV &amp; Posted DN)</option>
                  <option value="RAISED">RTV Raised</option>
                  <option value="DISPATCHED">RTV Dispatched</option>
                  <option value="POSTED">Posted Debit Notes</option>
                  <option value="VOIDED">Voided</option>
                  <option value="ALL">All Statuses</option>
                </>
              ) : rep === 'expense-purchase' || rep === 'purchase-tax' ? (
                <>
                  <option value="ACTIVE">Active (Posted &amp; Booked)</option>
                  <option value="POSTED">Posted Vouchers</option>
                  <option value="VOIDED">Voided Vouchers</option>
                  <option value="ISSUED">Issued / Unpaid Bills</option>
                  <option value="PARTIAL">Partial Paid Bills</option>
                  <option value="PAID">Paid Bills</option>
                  <option value="DRAFT">Draft Bills</option>
                  <option value="CANCELLED">Cancelled Bills</option>
                  <option value="ALL">All Statuses</option>
                </>
              ) : rep === 'grn-zoom' || rep === 'grn-item-wise' || rep === 'grn-party-wise' ? (
                <>
                  <option value="ACTIVE">All GRN Statuses</option>
                  <option value="QUARANTINE">Quarantine (Pending QC)</option>
                  <option value="QC_DONE">QC Done</option>
                  <option value="PUT_AWAY">Put Away</option>
                </>
              ) : rep === 'po-vs-grn' || rep === 'po-zoom' ? (
                <>
                  <option value="ACTIVE">Active POs (Excl. Draft/Cancelled)</option>
                  <option value="ORDERED">Ordered</option>
                  <option value="PARTIALLY_RECEIVED">Partially Received</option>
                  <option value="RECEIVED">Received</option>
                  <option value="PENDING_APPROVAL">Pending Approval</option>
                  <option value="DRAFT">Draft</option>
                  <option value="CANCELLED">Cancelled</option>
                  <option value="ALL">All PO Statuses</option>
                </>
              ) : (
                <>
                  <option value="ACTIVE">Booked (Excl. Draft/Cancelled)</option>
                  <option value="ISSUED">Issued / Unpaid</option>
                  <option value="PARTIAL">Partial Paid</option>
                  <option value="PAID">Paid</option>
                  <option value="DRAFT">Draft</option>
                  <option value="CANCELLED">Cancelled</option>
                  <option value="ALL">All Statuses</option>
                </>
              )}
            </select>

            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--px-muted)]" />
              <input
                className="px-input"
                style={{ paddingLeft: 30 }}
                placeholder="Search bill, voucher, PO, GRN, challan, supplier, item…"
                aria-label="Search purchase report"
                value={q}
                onChange={e => setQ(e.target.value)}
              />
            </div>

            {(supplierId || productId || q || status !== 'ACTIVE' || (rep === 'purchase-return' && reason !== 'ALL') || ((rep === 'expense-purchase' || rep === 'purchase-tax') && source !== 'ALL') || (rep === 'purchase-tax' && (supplyType !== 'ALL' || taxRate !== 'ALL' || selectedTaxSlabKey)) || (rep === 'po-vs-grn' && variance !== 'ALL') || (rep === 'grn-zoom' && selectedGrnId) || (rep === 'po-zoom' && selectedPoId)) && (
              <button
                type="button"
                className="px-btn"
                onClick={() => {
                  setSupplierId('');
                  setProductId('');
                  setStatus('ACTIVE');
                  setReason('ALL');
                  setSource('ALL');
                  setVariance('ALL');
                  setSupplyType('ALL');
                  setTaxRate('ALL');
                  setSelectedTaxSlabKey(null);
                  setQ('');
                  if (selectedGrnId || selectedPoId) selectTab(rep);
                }}
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Summary KPI Tiles */}
        <div className="px-doc__section">
          {rep === 'purchase-return' ? (
            <div className="px-tiles">
              <div className="px-tile">
                <div className="px-tile__label">Return Docs / Notes</div>
                <div className="px-tile__value">{summary.returnCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Suppliers</div>
                <div className="px-tile__value">{summary.supplierCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Returned Qty</div>
                <div className="px-tile__value">{qtyFmt(summary.totalQuantity)}</div>
              </div>
              <div className="px-tile px-tile--warn">
                <div className="px-tile__label">Base Value</div>
                <div className="px-tile__value">₹{inr(summary.taxableAmount)}</div>
              </div>
              <div className="px-tile px-tile--bad">
                <div className="px-tile__label">Total Return Value</div>
                <div className="px-tile__value">₹{inr(summary.totalAmount)}</div>
              </div>
            </div>
          ) : rep === 'expense-purchase' ? (
            <div className="px-tiles">
              <div className="px-tile">
                <div className="px-tile__label">Expense Docs</div>
                <div className="px-tile__value">{summary.docCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Parties / Vendors</div>
                <div className="px-tile__value">{summary.partyCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Taxable Value</div>
                <div className="px-tile__value">₹{inr(summary.taxableValue)}</div>
              </div>
              <div className="px-tile px-tile--info">
                <div className="px-tile__label">Total GST Input</div>
                <div className="px-tile__value">₹{inr(summary.gstAmount)}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Total Expenses</div>
                <div className="px-tile__value">₹{inr(summary.totalAmount)}</div>
              </div>
            </div>
          ) : rep === 'purchase-tax' ? (
            <div className="px-tiles">
              <div className="px-tile">
                <div className="px-tile__label">Tax Categories</div>
                <div className="px-tile__value">{summary.slabCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Docs / Lines</div>
                <div className="px-tile__value">{summary.docCount ?? 0} / {summary.lineCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Taxable Value</div>
                <div className="px-tile__value">₹{inr(summary.taxableValue)}</div>
              </div>
              <div className="px-tile px-tile--info">
                <div className="px-tile__label">Total Input GST</div>
                <div className="px-tile__value">₹{inr(summary.totalTax)}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Net ITC Available</div>
                <div className="px-tile__value">₹{inr(summary.netItcAvailable ?? summary.totalTax)}</div>
              </div>
            </div>
          ) : rep === 'po-zoom' ? (
            <div className="px-tiles">
              <div className="px-tile">
                <div className="px-tile__label">Matching POs</div>
                <div className="px-tile__value">{summary.poCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Order Lines</div>
                <div className="px-tile__value">{data?.selectedPo?.itemCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Ordered / Recv</div>
                <div className="px-tile__value">
                  {qtyFmt(data?.selectedPo?.orderedQty)} / {qtyFmt(data?.selectedPo?.receivedQty)}
                </div>
              </div>
              <div className="px-tile px-tile--warn">
                <div className="px-tile__label">Pending Qty</div>
                <div className="px-tile__value">{qtyFmt(data?.selectedPo?.pendingQty)}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">PO Total Value</div>
                <div className="px-tile__value">₹{inr(data?.selectedPo?.totalAmount)}</div>
              </div>
            </div>
          ) : rep === 'grn-zoom' ? (
            <div className="px-tiles">
              <div className="px-tile">
                <div className="px-tile__label">Matching GRNs</div>
                <div className="px-tile__value">{summary.grnCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Line Items</div>
                <div className="px-tile__value">{data?.selectedGrn?.itemCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Received Qty</div>
                <div className="px-tile__value">{qtyFmt(data?.selectedGrn?.receivedQty)}</div>
              </div>
              <div className="px-tile px-tile--info">
                <div className="px-tile__label">Accepted Qty</div>
                <div className="px-tile__value">{qtyFmt(data?.selectedGrn?.acceptedQty)}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Receipt Value</div>
                <div className="px-tile__value">₹{inr(data?.selectedGrn?.totalValue)}</div>
              </div>
            </div>
          ) : rep === 'grn-item-wise' ? (
            <div className="px-tiles">
              <div className="px-tile">
                <div className="px-tile__label">Distinct Items</div>
                <div className="px-tile__value">{summary.itemCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Received Qty</div>
                <div className="px-tile__value">{qtyFmt(summary.receivedQty)}</div>
              </div>
              <div className="px-tile px-tile--info">
                <div className="px-tile__label">Accepted Qty</div>
                <div className="px-tile__value">{qtyFmt(summary.acceptedQty)}</div>
              </div>
              <div className="px-tile px-tile--warn">
                <div className="px-tile__label">Pending QC Qty</div>
                <div className="px-tile__value">{qtyFmt(summary.pendingQcQty)}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Total Receipt Value</div>
                <div className="px-tile__value">₹{inr(summary.receivedValue)}</div>
              </div>
            </div>
          ) : rep === 'grn-party-wise' ? (
            <div className="px-tiles">
              <div className="px-tile">
                <div className="px-tile__label">Suppliers</div>
                <div className="px-tile__value">{summary.supplierCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Total GRNs</div>
                <div className="px-tile__value">{summary.grnCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Received Qty</div>
                <div className="px-tile__value">{qtyFmt(summary.totalReceivedQty)}</div>
              </div>
              <div className="px-tile px-tile--bad">
                <div className="px-tile__label">Rejected / Ret Qty</div>
                <div className="px-tile__value">{qtyFmt(summary.totalRejectedQty)}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Total Receipt Value</div>
                <div className="px-tile__value">₹{inr(summary.totalReceivedValue)}</div>
              </div>
            </div>
          ) : rep === 'po-vs-grn' ? (
            <div className="px-tiles">
              <div className="px-tile">
                <div className="px-tile__label">POs / Lines</div>
                <div className="px-tile__value">{summary.poCount ?? 0} / {summary.lineCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Ordered Qty</div>
                <div className="px-tile__value">{qtyFmt(summary.orderedQty)}</div>
              </div>
              <div className="px-tile px-tile--info">
                <div className="px-tile__label">Received Qty</div>
                <div className="px-tile__value">{qtyFmt(summary.receivedQty)}</div>
              </div>
              <div className="px-tile px-tile--warn">
                <div className="px-tile__label">Pending Qty</div>
                <div className="px-tile__value">{qtyFmt(summary.pendingQty)}</div>
              </div>
              <div className="px-tile px-tile--bad">
                <div className="px-tile__label">Pending Value</div>
                <div className="px-tile__value">₹{inr(summary.pendingValue)}</div>
              </div>
            </div>
          ) : (
            <div className="px-tiles">
              <div className="px-tile">
                <div className="px-tile__label">
                  {rep === 'item-wise' ? 'Distinct Items' : 'Vendor Bills'}
                </div>
                <div className="px-tile__value">
                  {rep === 'item-wise' ? (summary.itemCount ?? 0) : (summary.billCount ?? 0)}
                </div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Total Quantity</div>
                <div className="px-tile__value">{qtyFmt(summary.totalQuantity)}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Taxable Value</div>
                <div className="px-tile__value">
                  ₹{inr(rep === 'purchase-register' ? summary.lineTaxable : summary.taxableValue)}
                </div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Total GST Input</div>
                <div className="px-tile__value">
                  ₹{inr(rep === 'purchase-register' ? summary.lineTax : summary.taxAmount)}
                </div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Total Purchases</div>
                <div className="px-tile__value">
                  ₹{inr(rep === 'purchase-register' ? summary.billGrandTotal : summary.totalAmount)}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Error & Loading */}
        {error && (
          <div className="px-doc__section">
            <div className="px-error">{error}</div>
          </div>
        )}

        {loading && !data && (
          <div className="px-doc__section">
            <TableShimmer rows={8} cols={7} />
          </div>
        )}

        {/* Report Body */}
        {data && (
          <div className="px-doc__section">
            {/* 1. PURCHASE REGISTER */}
            {rep === 'purchase-register' && (
              <>
                <div className="px-table-wrap" style={{ maxHeight: '62vh' }}>
                  <table className="px-table">
                    <thead>
                      <tr>
                        <th className="px-list__th" onClick={() => toggleSort('date')}>Date {renderSortIcon('date')}</th>
                        <th className="px-list__th" onClick={() => toggleSort('billNumber')}>Bill / PO Ref {renderSortIcon('billNumber')}</th>
                        <th className="px-list__th" onClick={() => toggleSort('supplierName')}>Supplier {renderSortIcon('supplierName')}</th>
                        <th className="px-list__th" onClick={() => toggleSort('itemName')}>Item {renderSortIcon('itemName')}</th>
                        <th>HSN</th>
                        <th className="px-list__th num" onClick={() => toggleSort('quantity')}>Qty {renderSortIcon('quantity')}</th>
                        <th className="px-list__th num" onClick={() => toggleSort('rate')}>Rate {renderSortIcon('rate')}</th>
                        <th className="px-list__th num" onClick={() => toggleSort('taxableValue')}>Taxable {renderSortIcon('taxableValue')}</th>
                        <th className="px-list__th num" onClick={() => toggleSort('taxAmount')}>Tax {renderSortIcon('taxAmount')}</th>
                        <th className="px-list__th num" onClick={() => toggleSort('totalAmount')}>Total {renderSortIcon('totalAmount')}</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(sortedRows as unknown as PurchaseRegisterRow[]).map((r, idx) => (
                        <tr key={`${r.billId}-${r.productId || idx}-${idx}`}>
                          <td>{fmtDate(r.date)}</td>
                          <td className="font-semibold text-[var(--px-navy)]">
                            {r.billNumber}
                            {(r.vendorBillNumber || r.poNumber) && (
                              <div className="text-[11px] font-normal text-[var(--px-muted)]">
                                {[r.vendorBillNumber ? `Supp: ${r.vendorBillNumber}` : '', r.poNumber].filter(Boolean).join(' · ')}
                              </div>
                            )}
                          </td>
                          <td>
                            <div className="px-item">
                              <span>{r.supplierName}</span>
                              {r.supplierGstin && <small>{r.supplierGstin}</small>}
                            </div>
                          </td>
                          <td>
                            <div className="px-item">
                              <span>{r.itemName}</span>
                              {r.sku && <small>{r.sku}</small>}
                            </div>
                          </td>
                          <td>{r.hsnCode || '—'}</td>
                          <td className="num">
                            {qtyFmt(r.quantity)} {r.uom}
                          </td>
                          <td className="num">₹{inr(r.rate)}</td>
                          <td className="num">₹{inr(r.taxableValue)}</td>
                          <td className="num">₹{inr(r.taxAmount)}</td>
                          <td className="num font-semibold">₹{inr(r.totalAmount)}</td>
                          <td><span className={statusPillClass(r.status)}>{r.status}</span></td>
                        </tr>
                      ))}
                      {!sortedRows.length && (
                        <tr>
                          <td colSpan={11} className="px-empty">No purchase transactions matched the selected filters.</td>
                        </tr>
                      )}
                    </tbody>
                    {sortedRows.length > 0 && (
                      <tfoot>
                        <tr className="px-list__total">
                          <td colSpan={5}>Lines Total ({summary.lineCount} lines across {summary.billCount} bills)</td>
                          <td className="num">{qtyFmt(summary.totalQuantity)}</td>
                          <td className="num">—</td>
                          <td className="num">₹{inr(summary.lineTaxable)}</td>
                          <td className="num">₹{inr(summary.lineTax)}</td>
                          <td className="num">₹{inr(summary.lineTotal)}</td>
                          <td />
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
                {(summary.billCharges > 0 || summary.billTcs > 0) && (
                  <p className="mt-2 text-xs text-[var(--px-muted)]">
                    Note: Bill grand total (<strong>₹{inr(summary.billGrandTotal)}</strong>) also includes bill-level charges (₹{inr(summary.billCharges)}) and TCS (₹{inr(summary.billTcs)}).
                  </p>
                )}
              </>
            )}

            {/* 2. ITEM-WISE PURCHASE REGISTER */}
            {rep === 'item-wise' && (
              <div className="px-table-wrap" style={{ maxHeight: '62vh' }}>
                <table className="px-table">
                  <thead>
                    <tr>
                      <th className="px-list__th" onClick={() => toggleSort('itemName')}>Material / Item {renderSortIcon('itemName')}</th>
                      <th>HSN</th>
                      <th className="px-list__th num" onClick={() => toggleSort('billCount')}>Bills (Freq) {renderSortIcon('billCount')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('supplierCount')}>Suppliers {renderSortIcon('supplierCount')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('totalQuantity')}>Qty Bought {renderSortIcon('totalQuantity')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('avgRate')}>Avg Rate {renderSortIcon('avgRate')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('taxableValue')}>Taxable Value {renderSortIcon('taxableValue')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('taxAmount')}>Tax {renderSortIcon('taxAmount')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('totalAmount')}>Total Spend {renderSortIcon('totalAmount')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('sharePct')}>Share % {renderSortIcon('sharePct')}</th>
                      <th className="px-list__th" onClick={() => toggleSort('lastPurchasedDate')}>Last Bought {renderSortIcon('lastPurchasedDate')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(sortedRows as unknown as ItemWisePurchaseRow[]).map(r => (
                      <tr key={r.key}>
                        <td>
                          <div className="px-item">
                            <span className="font-semibold text-[var(--px-navy)]">{r.itemName}</span>
                            {r.sku && <small>{r.sku}</small>}
                          </div>
                        </td>
                        <td>{r.hsnCode || '—'}</td>
                        <td className="num">{r.billCount}</td>
                        <td className="num">{r.supplierCount}</td>
                        <td className="num font-semibold">
                          {qtyFmt(r.totalQuantity)} {r.uom}
                          {r.returnedQty > 0 && (
                            <div className="text-[10.5px] font-normal text-[var(--px-bad)]">
                              Ret: {qtyFmt(r.returnedQty)}
                            </div>
                          )}
                        </td>
                        <td className="num">
                          ₹{inr(r.avgRate)}
                          {r.minRate !== r.maxRate && (
                            <div className="text-[10.5px] text-[var(--px-muted)]">
                              ₹{inr(r.minRate)}–₹{inr(r.maxRate)}
                            </div>
                          )}
                        </td>
                        <td className="num">₹{inr(r.taxableValue)}</td>
                        <td className="num">₹{inr(r.taxAmount)}</td>
                        <td className="num font-bold text-[var(--px-navy)]">₹{inr(r.totalAmount)}</td>
                        <td className="num">{r.sharePct.toFixed(1)}%</td>
                        <td>{fmtDate(r.lastPurchasedDate)}</td>
                      </tr>
                    ))}
                    {!sortedRows.length && (
                      <tr>
                        <td colSpan={11} className="px-empty">No item purchase history found for the selected filters.</td>
                      </tr>
                    )}
                  </tbody>
                  {sortedRows.length > 0 && (
                    <tfoot>
                      <tr className="px-list__total">
                        <td colSpan={4}>Total ({summary.itemCount} items)</td>
                        <td className="num">{qtyFmt(summary.totalQuantity)}</td>
                        <td className="num">—</td>
                        <td className="num">₹{inr(summary.taxableValue)}</td>
                        <td className="num">₹{inr(summary.taxAmount)}</td>
                        <td className="num">₹{inr(summary.totalAmount)}</td>
                        <td className="num">100.0%</td>
                        <td />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}

            {/* 3. DATE-WISE PURCHASE REGISTER */}
            {rep === 'date-wise' && (
              <div className="px-table-wrap" style={{ maxHeight: '62vh' }}>
                <table className="px-table">
                  <thead>
                    <tr>
                      <th className="px-list__th" onClick={() => toggleSort('date')}>Date {renderSortIcon('date')}</th>
                      <th className="px-list__th" onClick={() => toggleSort('billNumber')}>Bill No {renderSortIcon('billNumber')}</th>
                      <th className="px-list__th" onClick={() => toggleSort('supplierName')}>Supplier {renderSortIcon('supplierName')}</th>
                      <th>Refs (PO / GRN)</th>
                      <th className="px-list__th num" onClick={() => toggleSort('itemCount')}>Items {renderSortIcon('itemCount')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('totalQuantity')}>Qty {renderSortIcon('totalQuantity')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('taxableValue')}>Taxable {renderSortIcon('taxableValue')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('taxAmount')}>Tax {renderSortIcon('taxAmount')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('totalAmount')}>Total {renderSortIcon('totalAmount')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('balanceDue')}>Balance {renderSortIcon('balanceDue')}</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(sortedRows as unknown as DateWisePurchaseRow[]).map(r => {
                      const isOpen = Boolean(expanded[r.billId]);
                      return (
                        <Fragment key={r.billId}>
                          <tr
                            className="is-link"
                            onClick={() => setExpanded(prev => ({ ...prev, [r.billId]: !isOpen }))}
                            title="Click to inspect bill line items"
                          >
                            <td>
                              <span className="inline-flex items-center gap-1">
                                {isOpen ? <ChevronDown className="h-3.5 w-3.5 text-[#1a86e8]" /> : <ChevronRight className="h-3.5 w-3.5 text-[var(--px-muted)]" />}
                                {fmtDate(r.date)}
                              </span>
                            </td>
                            <td className="font-semibold text-[var(--px-navy)]">
                              {r.billNumber}
                              {r.vendorBillNumber && (
                                <div className="text-[11px] font-normal text-[var(--px-muted)]">Supp: {r.vendorBillNumber}</div>
                              )}
                            </td>
                            <td>
                              <div className="px-item">
                                <span>{r.supplierName}</span>
                                {r.supplierGstin && <small>{r.supplierGstin}</small>}
                              </div>
                            </td>
                            <td>
                              <div className="px-item">
                                <span>{r.poNumber || '—'}</span>
                                {r.grnRefs && <small>{r.grnRefs}</small>}
                              </div>
                            </td>
                            <td className="num">{r.itemCount}</td>
                            <td className="num">{qtyFmt(r.totalQuantity)}</td>
                            <td className="num">₹{inr(r.taxableValue)}</td>
                            <td className="num">₹{inr(r.taxAmount)}</td>
                            <td className="num font-semibold">₹{inr(r.totalAmount)}</td>
                            <td className={`num ${r.balanceDue > 0 ? 'text-[var(--px-warn)] font-semibold' : ''}`}>
                              ₹{inr(r.balanceDue)}
                            </td>
                            <td><span className={statusPillClass(r.status)}>{r.status}</span></td>
                          </tr>
                          {isOpen && (
                            <tr>
                              <td colSpan={11} style={{ padding: '8px 16px', background: '#f8fafc', whiteSpace: 'normal' }}>
                                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--px-muted)] mb-1.5">
                                  Bill Items · {r.billNumber}
                                  {r.creditedAmount > 0 ? ` (Credited: ₹${inr(r.creditedAmount)})` : ''}
                                </div>
                                <div className="overflow-x-auto">
                                  <table className="w-full text-xs border border-[var(--px-line)] bg-white">
                                    <thead>
                                      <tr className="bg-[#f4f7fb] text-[var(--px-muted)]">
                                        <th className="p-1.5 text-left">Item</th>
                                        <th className="p-1.5 text-left">HSN</th>
                                        <th className="p-1.5 text-right">Qty</th>
                                        <th className="p-1.5 text-right">Rate</th>
                                        <th className="p-1.5 text-right">Taxable</th>
                                        <th className="p-1.5 text-right">Tax</th>
                                        <th className="p-1.5 text-right">Total</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {r.items.map((it, idx) => (
                                        <tr key={idx} className="border-t border-[#eef1f5]">
                                          <td className="p-1.5">{it.itemName} {it.sku ? `(${it.sku})` : ''}</td>
                                          <td className="p-1.5">{it.hsnCode || '—'}</td>
                                          <td className="p-1.5 text-right num">{qtyFmt(it.quantity)} {it.uom}</td>
                                          <td className="p-1.5 text-right num">₹{inr(it.rate)}</td>
                                          <td className="p-1.5 text-right num">₹{inr(it.taxableValue)}</td>
                                          <td className="p-1.5 text-right num">₹{inr(it.taxAmount)}</td>
                                          <td className="p-1.5 text-right num font-semibold">₹{inr(it.totalAmount)}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                    {!sortedRows.length && (
                      <tr>
                        <td colSpan={11} className="px-empty">No purchase bills found for this period.</td>
                      </tr>
                    )}
                  </tbody>
                  {sortedRows.length > 0 && (
                    <tfoot>
                      <tr className="px-list__total">
                        <td colSpan={5}>Total ({summary.billCount} bills)</td>
                        <td className="num">{qtyFmt(summary.totalQuantity)}</td>
                        <td className="num">₹{inr(summary.taxableValue)}</td>
                        <td className="num">₹{inr(summary.taxAmount)}</td>
                        <td className="num">₹{inr(summary.totalAmount)}</td>
                        <td className="num">₹{inr(summary.balanceDue)}</td>
                        <td />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}

            {/* 4. EXPENSE PURCHASE REGISTER */}
            {rep === 'expense-purchase' && (
              <>
                <div className="px-table-wrap" style={{ maxHeight: '62vh' }}>
                  <table className="px-table">
                    <thead>
                      <tr>
                        <th className="px-list__th" onClick={() => toggleSort('date')}>Date {renderSortIcon('date')}</th>
                        <th className="px-list__th" onClick={() => toggleSort('docNumber')}>Doc / Source {renderSortIcon('docNumber')}</th>
                        <th className="px-list__th" onClick={() => toggleSort('partyName')}>Party / Vendor {renderSortIcon('partyName')}</th>
                        <th className="px-list__th" onClick={() => toggleSort('expenseHead')}>Expense Head {renderSortIcon('expenseHead')}</th>
                        <th>Particulars / Mode</th>
                        <th>HSN / SAC</th>
                        <th className="px-list__th num" onClick={() => toggleSort('taxableValue')}>Taxable {renderSortIcon('taxableValue')}</th>
                        <th className="px-list__th num" onClick={() => toggleSort('gstAmount')}>GST {renderSortIcon('gstAmount')}</th>
                        <th className="px-list__th num" onClick={() => toggleSort('tdsAmount')}>TDS {renderSortIcon('tdsAmount')}</th>
                        <th className="px-list__th num" onClick={() => toggleSort('totalAmount')}>Total {renderSortIcon('totalAmount')}</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(sortedRows as unknown as ExpensePurchaseRow[]).map(r => (
                        <tr key={r.rowId}>
                          <td>{fmtDate(r.date)}</td>
                          <td className="font-semibold text-[var(--px-navy)]">
                            {r.docNumber}
                            <div className="text-[11px] font-normal text-[var(--px-muted)]">
                              {[r.sourceLabel, r.vendorBillNumber ? `Ref: ${r.vendorBillNumber}` : ''].filter(Boolean).join(' · ')}
                            </div>
                          </td>
                          <td>
                            <div className="px-item">
                              <span>{r.partyName}</span>
                              {r.partyGstin && <small>{r.partyGstin}</small>}
                            </div>
                          </td>
                          <td>
                            <div className="px-item">
                              <span>{r.expenseHead}</span>
                              {r.costCenter && <small>Cost Centre: {r.costCenter}</small>}
                            </div>
                          </td>
                          <td style={{ maxWidth: 260 }}>
                            <div className="truncate" title={r.description}>{r.description}</div>
                            <div className="text-[11px] text-[var(--px-muted)]">{r.paymentMode}</div>
                          </td>
                          <td>{r.hsnOrSac || '—'}</td>
                          <td className="num">₹{inr(r.taxableValue)}</td>
                          <td className="num">
                            ₹{inr(r.gstAmount)}
                            {r.gstPercent > 0 && (
                              <div className="text-[10.5px] text-[var(--px-muted)]">{r.gstPercent}%</div>
                            )}
                          </td>
                          <td className="num">{r.tdsAmount > 0 ? `₹${inr(r.tdsAmount)}` : '—'}</td>
                          <td className="num font-semibold text-[var(--px-navy)]">₹{inr(r.totalAmount)}</td>
                          <td><span className={statusPillClass(r.status)}>{r.status}</span></td>
                        </tr>
                      ))}
                      {!sortedRows.length && (
                        <tr>
                          <td colSpan={11} className="px-empty">No non-stock or expense purchases matched the selected filters.</td>
                        </tr>
                      )}
                    </tbody>
                    {sortedRows.length > 0 && (
                      <tfoot>
                        <tr className="px-list__total">
                          <td colSpan={6}>Total ({summary.entryCount} entries across {summary.docCount} docs)</td>
                          <td className="num">₹{inr(summary.taxableValue)}</td>
                          <td className="num">₹{inr(summary.gstAmount)}</td>
                          <td className="num">{summary.tdsAmount > 0 ? `₹${inr(summary.tdsAmount)}` : '—'}</td>
                          <td className="num">₹{inr(summary.totalAmount)}</td>
                          <td />
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
                {summary.tdsAmount > 0 && (
                  <p className="mt-2 text-xs text-[var(--px-muted)]">
                    Net Payable after TDS (₹{inr(summary.tdsAmount)}): <strong>₹{inr(summary.netPayable)}</strong>
                  </p>
                )}
              </>
            )}

            {/* 5b. PURCHASE ORDER ZOOM-IN */}
            {rep === 'po-zoom' && (() => {
              const poList = sortedRows as unknown as POZoomRow[];
              const po = data.selectedPo;
              return (
                <div className="space-y-4">
                  {/* PO Selector Strip */}
                  <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--px-line)] bg-[#f8fafc] p-3">
                    <label className="text-xs font-bold uppercase tracking-wider text-[var(--px-muted)]">
                      Inspect Purchase Order:
                    </label>
                    <select
                      className="px-input"
                      style={{ width: 'auto', minWidth: 280, maxWidth: 460 }}
                      aria-label="Select Purchase Order to zoom in"
                      value={po?.poId || ''}
                      onChange={e => openPoZoom(e.target.value)}
                    >
                      {poList.map(p => (
                        <option key={p.poId} value={p.poId}>
                          {p.poNumber} · {fmtDate(p.orderDate)} · {p.supplierName} (₹{inr(p.totalAmount)})
                        </option>
                      ))}
                      {!poList.length && <option value="">No Purchase Orders available</option>}
                    </select>
                    <span className="text-xs text-[var(--px-muted)]">
                      {poList.length} matching order{poList.length === 1 ? '' : 's'} in range
                    </span>
                  </div>

                  {po ? (
                    <>
                      <div className="grid gap-3 md:grid-cols-2">
                        <div className="rounded-lg border border-[var(--px-line)] bg-white p-3.5 space-y-1.5 text-xs">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--px-muted)]">
                            Supplier Information
                          </div>
                          <div className="text-sm font-bold text-[var(--px-navy)]">
                            {po.supplierName} {po.supplierCode ? `(${po.supplierCode})` : ''}
                          </div>
                          {po.supplierGstin && <div><strong>GSTIN:</strong> {po.supplierGstin}</div>}
                          {(po.supplierAddress || po.supplierCity) && (
                            <div className="text-[var(--px-muted)]">
                              {[po.supplierAddress, po.supplierCity].filter(Boolean).join(', ')}
                            </div>
                          )}
                          {po.supplierPhone && <div className="text-[var(--px-muted)]">{po.supplierPhone}</div>}
                          {po.notes && (
                            <div className="pt-1 text-[var(--px-muted)]"><strong>Notes:</strong> {po.notes}</div>
                          )}
                        </div>

                        <div className="rounded-lg border border-[var(--px-line)] bg-white p-3.5 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--px-muted)]">
                              Order &amp; Fulfillment Summary
                            </span>
                            <span className={statusPillClass(po.status)}>{po.status}</span>
                          </div>
                          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                            <div><strong>PO No:</strong> {po.poNumber}</div>
                            <div><strong>Order Date:</strong> {fmtDate(po.orderDate)}</div>
                            <div><strong>Expected Delivery:</strong> {fmtDate(po.expectedDeliveryDate)}</div>
                            <div><strong>Fulfillment:</strong> {po.fulfillmentPct.toFixed(1)}%</div>
                            <div><strong>Source:</strong> {po.sourceType}</div>
                            <div><strong>QC Required:</strong> {po.qualityCheckRequired ? 'Yes' : 'No'}</div>
                            {po.approvedByName && (
                              <div className="col-span-2">
                                <strong>Approved By:</strong> {po.approvedByName} ({po.approvedByRole}) {po.approvedAt ? `· ${fmtDate(po.approvedAt)}` : ''}
                              </div>
                            )}
                          </div>
                          {po.grnRefs.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1 pt-1">
                              <strong className="mr-1">GRNs:</strong>
                              {po.grnRefs.map(g => (
                                <button
                                  key={g.grnId}
                                  type="button"
                                  className="px-tag hover:underline cursor-pointer"
                                  onClick={() => openGrnZoom(g.grnId)}
                                >
                                  {g.grnNumber} ({g.status})
                                </button>
                              ))}
                            </div>
                          )}
                          {po.billRefs.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1 pt-0.5">
                              <strong className="mr-1">Bills:</strong>
                              {po.billRefs.map(b => (
                                <span key={b.billId} className="px-pill px-pill--info">
                                  {b.billNumber} · ₹{inr(b.totalAmount)} ({b.status})
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="px-table-wrap" style={{ maxHeight: '54vh' }}>
                        <table className="px-table">
                          <thead>
                            <tr>
                              <th>Line</th>
                              <th>Material / SKU</th>
                              <th>HSN</th>
                              <th>Due Date</th>
                              <th className="num">Ordered</th>
                              <th className="num">Received</th>
                              <th className="num">Billed</th>
                              <th className="num">Pending</th>
                              <th className="num">Fill %</th>
                              <th className="num">Rate</th>
                              <th className="num">Line Total</th>
                            </tr>
                          </thead>
                          <tbody>
                            {po.items.map(it => (
                              <tr key={it.lineNo}>
                                <td>{it.lineNo}</td>
                                <td>
                                  <div className="px-item">
                                    <span className="font-semibold text-[var(--px-navy)]">{it.itemName}</span>
                                    {it.sku && <small>{it.sku}</small>}
                                  </div>
                                </td>
                                <td>{it.hsnCode || '—'}</td>
                                <td>{fmtDate(it.deliveryDate)}</td>
                                <td className="num font-semibold">{qtyFmt(it.orderedQty)} {it.uom}</td>
                                <td className="num">{qtyFmt(it.receivedQty)}</td>
                                <td className="num">{qtyFmt(it.billedQty)}</td>
                                <td className={`num ${it.pendingQty > 0 ? 'font-semibold text-[var(--px-warn)]' : ''}`}>
                                  {it.pendingQty > 0 ? qtyFmt(it.pendingQty) : '—'}
                                </td>
                                <td className="num">{it.fulfillmentPct.toFixed(1)}%</td>
                                <td className="num">
                                  ₹{inr(it.unitPrice)}
                                  {it.discountPercent > 0 && (
                                    <div className="text-[10.5px] text-[var(--px-muted)]">-{it.discountPercent}%</div>
                                  )}
                                </td>
                                <td className="num font-semibold">₹{inr(it.totalPrice)}</td>
                              </tr>
                            ))}
                          </tbody>
                          {po.items.length > 0 && (
                            <tfoot>
                              <tr className="px-list__total">
                                <td colSpan={4}>Total ({po.itemCount} lines)</td>
                                <td className="num">{qtyFmt(po.orderedQty)}</td>
                                <td className="num">{qtyFmt(po.receivedQty)}</td>
                                <td className="num">{qtyFmt(po.billedQty)}</td>
                                <td className="num">{qtyFmt(po.pendingQty)}</td>
                                <td />
                                <td />
                                <td className="num">₹{inr(po.totalAmount)}</td>
                              </tr>
                            </tfoot>
                          )}
                        </table>
                      </div>
                    </>
                  ) : (
                    <div className="px-empty">No Purchase Order found for the selected filters.</div>
                  )}
                </div>
              );
            })()}

            {/* 6. GOODS RECEIPT ZOOM-IN */}
            {rep === 'grn-zoom' && (() => {
              const grnList = sortedRows as unknown as GRNZoomRow[];
              const grn = data.selectedGrn;
              return (
                <div className="space-y-4">
                  {/* GRN Selector Strip */}
                  <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--px-line)] bg-[#f8fafc] p-3">
                    <label className="text-xs font-bold uppercase tracking-wider text-[var(--px-muted)]">
                      Inspect GRN:
                    </label>
                    <select
                      className="px-input"
                      style={{ width: 'auto', minWidth: 280, maxWidth: 460 }}
                      aria-label="Select GRN to zoom in"
                      value={grn?.grnId || ''}
                      onChange={e => openGrnZoom(e.target.value)}
                    >
                      {grnList.map(g => (
                        <option key={g.grnId} value={g.grnId}>
                          {g.grnNumber} · {fmtDate(g.receiptDate)} · {g.supplierName} ({g.poNumber})
                        </option>
                      ))}
                      {!grnList.length && <option value="">No GRNs available</option>}
                    </select>
                    <span className="text-xs text-[var(--px-muted)]">
                      {grnList.length} matching receipt{grnList.length === 1 ? '' : 's'} in range
                    </span>
                  </div>

                  {grn ? (
                    <>
                      {/* Detailed GRN Header Cards */}
                      <div className="grid gap-3 md:grid-cols-2">
                        <div className="rounded-lg border border-[var(--px-line)] bg-white p-3.5 space-y-1.5 text-xs">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--px-muted)]">
                            Supplier Information
                          </div>
                          <div className="text-sm font-bold text-[var(--px-navy)]">
                            {grn.supplierName} {grn.supplierCode ? `(${grn.supplierCode})` : ''}
                          </div>
                          {grn.supplierGstin && (
                            <div><strong>GSTIN:</strong> {grn.supplierGstin}</div>
                          )}
                          {(grn.supplierAddress || grn.supplierCity) && (
                            <div className="text-[var(--px-muted)]">
                              {[grn.supplierAddress, grn.supplierCity].filter(Boolean).join(', ')}
                            </div>
                          )}
                          {grn.supplierPhone && (
                            <div className="text-[var(--px-muted)]">{grn.supplierPhone}</div>
                          )}
                        </div>

                        <div className="rounded-lg border border-[var(--px-line)] bg-white p-3.5 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--px-muted)]">
                              Receipt &amp; Gate References
                            </span>
                            <span className={statusPillClass(grn.status)}>{grn.status}</span>
                          </div>
                          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                            <div><strong>GRN No:</strong> {grn.grnNumber}</div>
                            <div><strong>Receipt Date:</strong> {fmtDate(grn.receiptDate)}</div>
                            <div><strong>PO Ref:</strong> {grn.poNumber || '—'}</div>
                            <div><strong>Gate Entry:</strong> {grn.gateEntryNo || '—'}</div>
                            <div><strong>Challan No:</strong> {grn.vendorChallanNo || '—'}</div>
                            <div><strong>Vehicle No:</strong> {grn.vehicleNo || '—'}</div>
                            <div><strong>Linked Bills:</strong> {grn.linkedBills || '—'}</div>
                            <div><strong>Inspected By:</strong> {grn.inspectedBy || '—'}</div>
                          </div>
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            <span className={`px-pill ${grn.checklist.quantityVerified ? 'px-pill--ok' : 'px-pill--warn'}`}>
                              Qty Verified: {grn.checklist.quantityVerified ? 'Yes' : 'No'}
                            </span>
                            <span className={`px-pill ${grn.checklist.packingIntact ? 'px-pill--ok' : 'px-pill--warn'}`}>
                              Packing Intact: {grn.checklist.packingIntact ? 'Yes' : 'No'}
                            </span>
                            <span className={`px-pill ${grn.checklist.documentsVerified ? 'px-pill--ok' : 'px-pill--warn'}`}>
                              Docs Verified: {grn.checklist.documentsVerified ? 'Yes' : 'No'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* GRN Line Items Table */}
                      <div className="px-table-wrap" style={{ maxHeight: '54vh' }}>
                        <table className="px-table">
                          <thead>
                            <tr>
                              <th>Material / SKU</th>
                              <th>HSN</th>
                              <th>Batch / Lot</th>
                              <th>Mfg / Expiry</th>
                              <th className="num">Ordered</th>
                              <th className="num">Received</th>
                              <th className="num">Accepted</th>
                              <th className="num">Returned / Scrap</th>
                              <th>QC Status</th>
                              <th>Put-Away Bin</th>
                              <th className="num">Rate</th>
                              <th className="num">Value</th>
                            </tr>
                          </thead>
                          <tbody>
                            {grn.items.map((it, idx) => (
                              <tr key={`${it.productId || idx}-${idx}`}>
                                <td>
                                  <div className="px-item">
                                    <span className="font-semibold text-[var(--px-navy)]">{it.itemName}</span>
                                    {it.sku && <small>{it.sku}{it.nonStock ? ' · NON-STOCK' : ''}</small>}
                                  </div>
                                </td>
                                <td>{it.hsnCode || '—'}</td>
                                <td>{it.supplierBatchNo || '—'}</td>
                                <td>
                                  <div className="text-[11px]">
                                    {it.manufacturingDate ? `Mfg: ${fmtDate(it.manufacturingDate)}` : '—'}
                                    {it.expiryDate && (
                                      <div className="text-[var(--px-muted)]">Exp: {fmtDate(it.expiryDate)}</div>
                                    )}
                                  </div>
                                </td>
                                <td className="num">{it.orderedQty ? `${qtyFmt(it.orderedQty)} ${it.uom}` : '—'}</td>
                                <td className="num font-semibold">{qtyFmt(it.receivedQty)} {it.uom}</td>
                                <td className="num text-[var(--px-ok)] font-semibold">{qtyFmt(it.acceptedQty)}</td>
                                <td className="num">
                                  {it.returnQty > 0 || it.scrapQty > 0
                                    ? `${qtyFmt(it.returnQty)} ret / ${qtyFmt(it.scrapQty)} scr`
                                    : '—'}
                                </td>
                                <td><span className={statusPillClass(it.inspection)}>{it.inspection}</span></td>
                                <td>{it.putAwayLocation || '—'}</td>
                                <td className="num">₹{inr(it.unitPrice)}</td>
                                <td className="num font-semibold">₹{inr(it.receivedValue)}</td>
                              </tr>
                            ))}
                          </tbody>
                          {grn.items.length > 0 && (
                            <tfoot>
                              <tr className="px-list__total">
                                <td colSpan={4}>Total ({grn.itemCount} items)</td>
                                <td className="num">{qtyFmt(grn.orderedQty)}</td>
                                <td className="num">{qtyFmt(grn.receivedQty)}</td>
                                <td className="num">{qtyFmt(grn.acceptedQty)}</td>
                                <td className="num">{qtyFmt(grn.rejectedQty)}</td>
                                <td colSpan={3} />
                                <td className="num">₹{inr(grn.totalValue)}</td>
                              </tr>
                            </tfoot>
                          )}
                        </table>
                      </div>
                    </>
                  ) : (
                    <div className="px-empty">No Goods Receipt Note found for the selected filters.</div>
                  )}
                </div>
              );
            })()}

            {/* 7. ITEM-WISE GOODS RECEIPT REGISTER */}
            {rep === 'grn-item-wise' && (
              <div className="px-table-wrap" style={{ maxHeight: '62vh' }}>
                <table className="px-table">
                  <thead>
                    <tr>
                      <th className="px-list__th" onClick={() => toggleSort('itemName')}>Material / Item {renderSortIcon('itemName')}</th>
                      <th>HSN</th>
                      <th className="px-list__th num" onClick={() => toggleSort('grnCount')}>GRNs {renderSortIcon('grnCount')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('supplierCount')}>Suppliers {renderSortIcon('supplierCount')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('receivedQty')}>Received {renderSortIcon('receivedQty')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('acceptedQty')}>Accepted {renderSortIcon('acceptedQty')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('rejectedQty')}>Rejected / Ret {renderSortIcon('rejectedQty')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('avgRate')}>Avg Rate {renderSortIcon('avgRate')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('receivedValue')}>Total Value {renderSortIcon('receivedValue')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('sharePct')}>Share % {renderSortIcon('sharePct')}</th>
                      <th className="px-list__th" onClick={() => toggleSort('lastReceiptDate')}>Last GRN {renderSortIcon('lastReceiptDate')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(sortedRows as unknown as ItemWiseGRNRow[]).map(r => {
                      const isOpen = Boolean(expanded[r.key]);
                      return (
                        <Fragment key={r.key}>
                          <tr
                            className="is-link"
                            onClick={() => setExpanded(prev => ({ ...prev, [r.key]: !isOpen }))}
                            title="Click to inspect individual GRN receipts"
                          >
                            <td>
                              <span className="inline-flex items-center gap-1">
                                {isOpen ? <ChevronDown className="h-3.5 w-3.5 text-[#1a86e8]" /> : <ChevronRight className="h-3.5 w-3.5 text-[var(--px-muted)]" />}
                                <span className="px-item">
                                  <span className="font-semibold text-[var(--px-navy)]">{r.itemName}</span>
                                  {r.sku && <small>{r.sku}</small>}
                                </span>
                              </span>
                            </td>
                            <td>{r.hsnCode || '—'}</td>
                            <td className="num">{r.grnCount}</td>
                            <td className="num">{r.supplierCount}</td>
                            <td className="num font-semibold">{qtyFmt(r.receivedQty)} {r.uom}</td>
                            <td className="num text-[var(--px-ok)]">{qtyFmt(r.acceptedQty)}</td>
                            <td className="num text-[var(--px-bad)]">{r.rejectedQty > 0 ? qtyFmt(r.rejectedQty) : '—'}</td>
                            <td className="num">₹{inr(r.avgRate)}</td>
                            <td className="num font-bold text-[var(--px-navy)]">₹{inr(r.receivedValue)}</td>
                            <td className="num">{r.sharePct.toFixed(1)}%</td>
                            <td>{fmtDate(r.lastReceiptDate)}</td>
                          </tr>
                          {isOpen && (
                            <tr>
                              <td colSpan={11} style={{ padding: '8px 16px', background: '#f8fafc', whiteSpace: 'normal' }}>
                                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--px-muted)] mb-1.5">
                                  GRN Receipts · {r.itemName}
                                </div>
                                <div className="overflow-x-auto">
                                  <table className="w-full text-xs border border-[var(--px-line)] bg-white">
                                    <thead>
                                      <tr className="bg-[#f4f7fb] text-[var(--px-muted)]">
                                        <th className="p-1.5 text-left">GRN No</th>
                                        <th className="p-1.5 text-left">Date</th>
                                        <th className="p-1.5 text-left">PO No</th>
                                        <th className="p-1.5 text-left">Supplier</th>
                                        <th className="p-1.5 text-right">Received</th>
                                        <th className="p-1.5 text-right">Accepted</th>
                                        <th className="p-1.5 text-right">Rate</th>
                                        <th className="p-1.5 text-right">Value</th>
                                        <th className="p-1.5 text-left">QC</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {r.receipts.map((rc, idx) => (
                                        <tr key={idx} className="border-t border-[#eef1f5]">
                                          <td className="p-1.5">
                                            <button
                                              type="button"
                                              className="font-semibold text-[#1a86e8] hover:underline"
                                              onClick={() => openGrnZoom(rc.grnId)}
                                            >
                                              {rc.grnNumber}
                                            </button>
                                          </td>
                                          <td className="p-1.5">{fmtDate(rc.receiptDate)}</td>
                                          <td className="p-1.5">{rc.poNumber}</td>
                                          <td className="p-1.5">{rc.supplierName}</td>
                                          <td className="p-1.5 text-right num">{qtyFmt(rc.receivedQty)} {r.uom}</td>
                                          <td className="p-1.5 text-right num">{qtyFmt(rc.acceptedQty)}</td>
                                          <td className="p-1.5 text-right num">₹{inr(rc.unitPrice)}</td>
                                          <td className="p-1.5 text-right num font-semibold">₹{inr(rc.value)}</td>
                                          <td className="p-1.5"><span className={statusPillClass(rc.inspection)}>{rc.inspection}</span></td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                    {!sortedRows.length && (
                      <tr>
                        <td colSpan={11} className="px-empty">No goods receipt item records found for the selected filters.</td>
                      </tr>
                    )}
                  </tbody>
                  {sortedRows.length > 0 && (
                    <tfoot>
                      <tr className="px-list__total">
                        <td colSpan={4}>Total ({summary.itemCount} items)</td>
                        <td className="num">{qtyFmt(summary.receivedQty)}</td>
                        <td className="num">{qtyFmt(summary.acceptedQty)}</td>
                        <td className="num">{qtyFmt(summary.rejectedQty)}</td>
                        <td className="num">—</td>
                        <td className="num">₹{inr(summary.receivedValue)}</td>
                        <td className="num">100.0%</td>
                        <td />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}

            {/* 8. PARTY-WISE GOODS RECEIPT REGISTER */}
            {rep === 'grn-party-wise' && (
              <div className="px-table-wrap" style={{ maxHeight: '62vh' }}>
                <table className="px-table">
                  <thead>
                    <tr>
                      <th className="px-list__th" onClick={() => toggleSort('supplierName')}>Supplier {renderSortIcon('supplierName')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('grnCount')}>GRNs {renderSortIcon('grnCount')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('poCount')}>POs {renderSortIcon('poCount')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('distinctItems')}>Items {renderSortIcon('distinctItems')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('totalReceivedQty')}>Received Qty {renderSortIcon('totalReceivedQty')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('totalAcceptedQty')}>Accepted {renderSortIcon('totalAcceptedQty')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('totalRejectedQty')}>Rejected / Ret {renderSortIcon('totalRejectedQty')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('totalReceivedValue')}>Receipt Value {renderSortIcon('totalReceivedValue')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('sharePct')}>Share % {renderSortIcon('sharePct')}</th>
                      <th className="px-list__th" onClick={() => toggleSort('lastReceiptDate')}>Last GRN {renderSortIcon('lastReceiptDate')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(sortedRows as unknown as PartyWiseGRNRow[]).map(r => {
                      const rowKey = r.supplierId || r.supplierName;
                      const isOpen = Boolean(expanded[rowKey]);
                      return (
                        <Fragment key={rowKey}>
                          <tr
                            className="is-link"
                            onClick={() => setExpanded(prev => ({ ...prev, [rowKey]: !isOpen }))}
                            title="Click to view supplier GRNs and zoom in"
                          >
                            <td>
                              <span className="inline-flex items-center gap-1">
                                {isOpen ? <ChevronDown className="h-3.5 w-3.5 text-[#1a86e8]" /> : <ChevronRight className="h-3.5 w-3.5 text-[var(--px-muted)]" />}
                                <span className="px-item">
                                  <span className="font-semibold text-[var(--px-navy)]">{r.supplierName}</span>
                                  <small>{[r.supplierCode, r.supplierGstin, r.supplierCity].filter(Boolean).join(' · ') || '—'}</small>
                                </span>
                              </span>
                            </td>
                            <td className="num font-semibold">{r.grnCount}</td>
                            <td className="num">{r.poCount}</td>
                            <td className="num">{r.distinctItems}</td>
                            <td className="num">{qtyFmt(r.totalReceivedQty)}</td>
                            <td className="num text-[var(--px-ok)]">{qtyFmt(r.totalAcceptedQty)}</td>
                            <td className="num text-[var(--px-bad)]">{r.totalRejectedQty > 0 ? qtyFmt(r.totalRejectedQty) : '—'}</td>
                            <td className="num font-bold text-[var(--px-navy)]">₹{inr(r.totalReceivedValue)}</td>
                            <td className="num">{r.sharePct.toFixed(1)}%</td>
                            <td>{fmtDate(r.lastReceiptDate)}</td>
                          </tr>
                          {isOpen && (
                            <tr>
                              <td colSpan={10} style={{ padding: '8px 16px', background: '#f8fafc', whiteSpace: 'normal' }}>
                                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--px-muted)] mb-1.5">
                                  Goods Receipts · {r.supplierName} (click any GRN to Zoom In)
                                </div>
                                <div className="overflow-x-auto">
                                  <table className="w-full text-xs border border-[var(--px-line)] bg-white">
                                    <thead>
                                      <tr className="bg-[#f4f7fb] text-[var(--px-muted)]">
                                        <th className="p-1.5 text-left">GRN No</th>
                                        <th className="p-1.5 text-left">Date</th>
                                        <th className="p-1.5 text-left">PO No</th>
                                        <th className="p-1.5 text-left">Challan / Gate</th>
                                        <th className="p-1.5 text-right">Received</th>
                                        <th className="p-1.5 text-right">Accepted</th>
                                        <th className="p-1.5 text-right">Value</th>
                                        <th className="p-1.5 text-left">Status</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {r.grns.map(g => (
                                        <tr key={g.grnId} className="border-t border-[#eef1f5]">
                                          <td className="p-1.5">
                                            <button
                                              type="button"
                                              className="font-semibold text-[#1a86e8] hover:underline"
                                              onClick={() => openGrnZoom(g.grnId)}
                                            >
                                              {g.grnNumber}
                                            </button>
                                          </td>
                                          <td className="p-1.5">{fmtDate(g.receiptDate)}</td>
                                          <td className="p-1.5">{g.poNumber}</td>
                                          <td className="p-1.5">{[g.vendorChallanNo, g.gateEntryNo].filter(Boolean).join(' · ') || '—'}</td>
                                          <td className="p-1.5 text-right num">{qtyFmt(g.receivedQty)}</td>
                                          <td className="p-1.5 text-right num">{qtyFmt(g.acceptedQty)}</td>
                                          <td className="p-1.5 text-right num font-semibold">₹{inr(g.receivedValue)}</td>
                                          <td className="p-1.5"><span className={statusPillClass(g.status)}>{g.status}</span></td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                    {!sortedRows.length && (
                      <tr>
                        <td colSpan={10} className="px-empty">No supplier goods receipts found for the selected filters.</td>
                      </tr>
                    )}
                  </tbody>
                  {sortedRows.length > 0 && (
                    <tfoot>
                      <tr className="px-list__total">
                        <td>Total ({summary.supplierCount} suppliers)</td>
                        <td className="num">{summary.grnCount}</td>
                        <td colSpan={2} />
                        <td className="num">{qtyFmt(summary.totalReceivedQty)}</td>
                        <td className="num">{qtyFmt(summary.totalAcceptedQty)}</td>
                        <td className="num">{qtyFmt(summary.totalRejectedQty)}</td>
                        <td className="num">₹{inr(summary.totalReceivedValue)}</td>
                        <td className="num">100.0%</td>
                        <td />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}

            {/* 9. PURCHASE ORDER VS GOODS RECEIPT REPORT */}
            {rep === 'po-vs-grn' && (
              <div className="px-table-wrap" style={{ maxHeight: '62vh' }}>
                <table className="px-table">
                  <thead>
                    <tr>
                      <th className="px-list__th" onClick={() => toggleSort('poNumber')}>PO / Date {renderSortIcon('poNumber')}</th>
                      <th className="px-list__th" onClick={() => toggleSort('supplierName')}>Supplier {renderSortIcon('supplierName')}</th>
                      <th className="px-list__th" onClick={() => toggleSort('itemName')}>Item {renderSortIcon('itemName')}</th>
                      <th>GRN Refs</th>
                      <th className="px-list__th num" onClick={() => toggleSort('orderedQty')}>Ordered {renderSortIcon('orderedQty')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('receivedQty')}>Received {renderSortIcon('receivedQty')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('pendingQty')}>Pending / Shortage {renderSortIcon('pendingQty')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('excessQty')}>Excess {renderSortIcon('excessQty')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('fulfillmentPct')}>Fill % {renderSortIcon('fulfillmentPct')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('pendingValue')}>Pending Val {renderSortIcon('pendingValue')}</th>
                      <th>Delivery Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(sortedRows as unknown as POVsGRNRow[]).map(r => (
                      <tr key={r.rowId}>
                        <td>
                          <button
                            type="button"
                            className="font-semibold text-[#1a86e8] hover:underline text-left"
                            onClick={() => openPoZoom(r.poId)}
                            title={`Zoom into ${r.poNumber}`}
                          >
                            {r.poNumber}
                          </button>
                          <div className="text-[11px] text-[var(--px-muted)]">
                            {fmtDate(r.orderDate)}
                            {r.expectedDeliveryDate ? ` · Due ${fmtDate(r.expectedDeliveryDate)}` : ''}
                          </div>
                        </td>
                        <td>
                          <div className="px-item">
                            <span>{r.supplierName}</span>
                            {r.supplierGstin && <small>{r.supplierGstin}</small>}
                          </div>
                        </td>
                        <td>
                          <div className="px-item">
                            <span>{r.itemName}</span>
                            {r.sku && <small>{r.sku}</small>}
                          </div>
                        </td>
                        <td style={{ whiteSpace: 'normal', maxWidth: 200 }}>
                          {r.grnRefs.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {r.grnRefs.map(g => (
                                <button
                                  key={g.grnId}
                                  type="button"
                                  className="px-tag hover:underline cursor-pointer"
                                  onClick={() => openGrnZoom(g.grnId)}
                                  title={`Zoom into ${g.grnNumber}`}
                                >
                                  {g.grnNumber}
                                </button>
                              ))}
                            </div>
                          ) : (
                            <span className="text-xs text-[var(--px-muted)]">No GRN yet</span>
                          )}
                        </td>
                        <td className="num">{qtyFmt(r.orderedQty)} {r.uom}</td>
                        <td className="num font-semibold">{qtyFmt(r.receivedQty)}</td>
                        <td className={`num ${r.pendingQty > 0 ? 'font-semibold text-[var(--px-warn)]' : ''}`}>
                          {r.pendingQty > 0 ? qtyFmt(r.pendingQty) : '—'}
                        </td>
                        <td className={`num ${r.excessQty > 0 ? 'font-bold text-[var(--px-bad)]' : ''}`}>
                          {r.excessQty > 0 ? qtyFmt(r.excessQty) : '—'}
                        </td>
                        <td className="num">{r.fulfillmentPct.toFixed(1)}%</td>
                        <td className="num">₹{inr(r.pendingValue)}</td>
                        <td><span className={statusPillClass(r.deliveryStatus)}>{r.deliveryStatus}</span></td>
                      </tr>
                    ))}
                    {!sortedRows.length && (
                      <tr>
                        <td colSpan={11} className="px-empty">No purchase order lines matched the selected filters.</td>
                      </tr>
                    )}
                  </tbody>
                  {sortedRows.length > 0 && (
                    <tfoot>
                      <tr className="px-list__total">
                        <td colSpan={4}>Total ({summary.lineCount} lines across {summary.poCount} POs)</td>
                        <td className="num">{qtyFmt(summary.orderedQty)}</td>
                        <td className="num">{qtyFmt(summary.receivedQty)}</td>
                        <td className="num">{qtyFmt(summary.pendingQty)}</td>
                        <td className="num">{qtyFmt(summary.excessQty)}</td>
                        <td />
                        <td className="num">₹{inr(summary.pendingValue)}</td>
                        <td />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}

            {/* 10. PURCHASE TAX SUMMARY & DETAIL */}
            {rep === 'purchase-tax' && (() => {
              const summaryRows = sortedRows as unknown as PurchaseTaxSummaryRow[];
              const allDetails = data.detailRows || [];
              const visibleDetails = selectedTaxSlabKey
                ? allDetails.filter(d => `${d.supplyType}|${d.gstRate}` === selectedTaxSlabKey)
                : allDetails;

              return (
                <div className="space-y-4">
                  {/* View Toggle + Summary CSV */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="px-seg" role="group" aria-label="Purchase tax view mode">
                      <button type="button" className={taxView === 'BOTH' ? 'is-on' : ''} onClick={() => setTaxView('BOTH')}>
                        Summary + Detail
                      </button>
                      <button type="button" className={taxView === 'SUMMARY' ? 'is-on' : ''} onClick={() => setTaxView('SUMMARY')}>
                        Summary Only
                      </button>
                      <button type="button" className={taxView === 'DETAIL' ? 'is-on' : ''} onClick={() => setTaxView('DETAIL')}>
                        Detail Only ({visibleDetails.length})
                      </button>
                    </div>
                    {summaryRows.length > 0 && (
                      <button
                        type="button"
                        className="px-btn"
                        onClick={() => {
                          downloadCsv(
                            `purchase-tax-summary-${from}_to_${to}`,
                            ['Tax Category', 'Supply Type', 'GST Rate %', 'Docs', 'Lines', 'Suppliers', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Expense GST', 'Total Input Tax', 'Total Value', 'Tax Share %'],
                            summaryRows.map(r => [r.categoryLabel, r.supplyTypeLabel, r.gstRate, r.docCount, r.lineCount, r.supplierCount, r.taxableValue, r.cgstAmount, r.sgstAmount, r.igstAmount, r.expenseGstAmount, r.totalTax, r.totalAmount, r.shareOfTaxPct])
                          );
                        }}
                      >
                        <Download />
                        <span>Export Summary CSV</span>
                      </button>
                    )}
                  </div>

                  {/* A. TAX SUMMARY */}
                  {(taxView === 'BOTH' || taxView === 'SUMMARY') && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h2 className="px-section-title" style={{ margin: 0 }}>
                          A. Tax Summary (Grouped by Category &amp; Rate)
                        </h2>
                        {selectedTaxSlabKey && (
                          <button type="button" className="px-btn" onClick={() => setSelectedTaxSlabKey(null)}>
                            Show All Slabs in Detail
                          </button>
                        )}
                      </div>
                      <div className="px-table-wrap">
                        <table className="px-table">
                          <thead>
                            <tr>
                              <th className="px-list__th" onClick={() => toggleSort('gstRate')}>Tax Category {renderSortIcon('gstRate')}</th>
                              <th className="px-list__th" onClick={() => toggleSort('supplyTypeLabel')}>Supply / Source Type {renderSortIcon('supplyTypeLabel')}</th>
                              <th className="px-list__th num" onClick={() => toggleSort('docCount')}>Docs {renderSortIcon('docCount')}</th>
                              <th className="px-list__th num" onClick={() => toggleSort('lineCount')}>Lines {renderSortIcon('lineCount')}</th>
                              <th className="px-list__th num" onClick={() => toggleSort('taxableValue')}>Taxable Value {renderSortIcon('taxableValue')}</th>
                              <th className="px-list__th num" onClick={() => toggleSort('cgstAmount')}>CGST {renderSortIcon('cgstAmount')}</th>
                              <th className="px-list__th num" onClick={() => toggleSort('sgstAmount')}>SGST {renderSortIcon('sgstAmount')}</th>
                              <th className="px-list__th num" onClick={() => toggleSort('igstAmount')}>IGST {renderSortIcon('igstAmount')}</th>
                              <th className="px-list__th num" onClick={() => toggleSort('expenseGstAmount')}>Exp GST {renderSortIcon('expenseGstAmount')}</th>
                              <th className="px-list__th num" onClick={() => toggleSort('totalTax')}>Total Input Tax {renderSortIcon('totalTax')}</th>
                              <th className="px-list__th num" onClick={() => toggleSort('shareOfTaxPct')}>ITC Share % {renderSortIcon('shareOfTaxPct')}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {summaryRows.map(r => {
                              const isSelected = selectedTaxSlabKey === r.key;
                              return (
                                <tr
                                  key={r.key}
                                  className={`is-link ${isSelected ? 'is-selected' : ''}`}
                                  onClick={() => setSelectedTaxSlabKey(prev => (prev === r.key ? null : r.key))}
                                  title="Click to filter Detail table to this tax category"
                                >
                                  <td className="font-semibold text-[var(--px-navy)]">{r.categoryLabel}</td>
                                  <td>{r.supplyTypeLabel}</td>
                                  <td className="num">{r.docCount}</td>
                                  <td className="num">{r.lineCount}</td>
                                  <td className="num">₹{inr(r.taxableValue)}</td>
                                  <td className="num">₹{inr(r.cgstAmount)}</td>
                                  <td className="num">₹{inr(r.sgstAmount)}</td>
                                  <td className="num">₹{inr(r.igstAmount)}</td>
                                  <td className="num">₹{inr(r.expenseGstAmount)}</td>
                                  <td className="num font-bold text-[var(--px-navy)]">₹{inr(r.totalTax)}</td>
                                  <td className="num">{r.shareOfTaxPct.toFixed(1)}%</td>
                                </tr>
                              );
                            })}
                            {!summaryRows.length && (
                              <tr>
                                <td colSpan={11} className="px-empty">No purchase tax categories found for the selected filters.</td>
                              </tr>
                            )}
                          </tbody>
                          {summaryRows.length > 0 && (
                            <tfoot>
                              <tr className="px-list__total">
                                <td colSpan={2}>Total ({summary.slabCount} categories)</td>
                                <td className="num">{summary.docCount}</td>
                                <td className="num">{summary.lineCount}</td>
                                <td className="num">₹{inr(summary.taxableValue)}</td>
                                <td className="num">₹{inr(summary.cgstAmount)}</td>
                                <td className="num">₹{inr(summary.sgstAmount)}</td>
                                <td className="num">₹{inr(summary.igstAmount)}</td>
                                <td className="num">₹{inr(summary.expenseGstAmount)}</td>
                                <td className="num">₹{inr(summary.totalTax)}</td>
                                <td className="num">100.0%</td>
                              </tr>
                            </tfoot>
                          )}
                        </table>
                      </div>

                      {summary.debitNoteTaxReversal > 0 && (
                        <div className="rounded-lg border border-[var(--px-line)] bg-[#f8fafc] px-3.5 py-2 text-xs text-[var(--px-ink)]">
                          Posted Debit Note ITC Reversal: <strong>-₹{inr(summary.debitNoteTaxReversal)}</strong> (Taxable: ₹{inr(summary.debitNoteTaxable)}) ·{' '}
                          Net Input Tax Credit Available: <strong className="text-[var(--px-navy)]">₹{inr(summary.netItcAvailable)}</strong>
                        </div>
                      )}
                    </div>
                  )}

                  {/* B. PURCHASE TAX DETAIL */}
                  {(taxView === 'BOTH' || taxView === 'DETAIL') && (
                    <div className="space-y-2">
                      <h2 className="px-section-title" style={{ margin: 0 }}>
                        B. Purchase Tax Detail Register ({visibleDetails.length} entries)
                      </h2>
                      <div className="px-table-wrap" style={{ maxHeight: '56vh' }}>
                        <table className="px-table">
                          <thead>
                            <tr>
                              <th>Date</th>
                              <th>Doc / Source</th>
                              <th>Supplier / Vendor</th>
                              <th>Item / Expense Head</th>
                              <th>HSN / SAC</th>
                              <th>Tax Category</th>
                              <th className="num">Taxable</th>
                              <th className="num">CGST</th>
                              <th className="num">SGST</th>
                              <th className="num">IGST / Exp GST</th>
                              <th className="num">Total Tax</th>
                              <th className="num">Total</th>
                              <th>Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {visibleDetails.map(d => (
                              <tr key={d.rowId}>
                                <td>{fmtDate(d.date)}</td>
                                <td className="font-semibold text-[var(--px-navy)]">
                                  {d.docNumber}
                                  <div className="text-[11px] font-normal text-[var(--px-muted)]">
                                    {[d.sourceLabel, d.vendorBillNumber ? `Ref: ${d.vendorBillNumber}` : ''].filter(Boolean).join(' · ')}
                                  </div>
                                </td>
                                <td>
                                  <div className="px-item">
                                    <span>{d.supplierName}</span>
                                    {d.supplierGstin && <small>{d.supplierGstin}</small>}
                                  </div>
                                </td>
                                <td>{d.itemOrHead}</td>
                                <td>{d.hsnOrSac || '—'}</td>
                                <td>{d.taxCategory}</td>
                                <td className="num">₹{inr(d.taxableValue)}</td>
                                <td className="num">₹{inr(d.cgstAmount)}</td>
                                <td className="num">₹{inr(d.sgstAmount)}</td>
                                <td className="num">₹{inr(d.igstAmount || d.expenseGstAmount)}</td>
                                <td className="num font-semibold text-[var(--px-navy)]">₹{inr(d.totalTax)}</td>
                                <td className="num font-semibold">₹{inr(d.totalAmount)}</td>
                                <td><span className={statusPillClass(d.status)}>{d.status}</span></td>
                              </tr>
                            ))}
                            {!visibleDetails.length && (
                              <tr>
                                <td colSpan={13} className="px-empty">No purchase tax line entries found for the selected criteria.</td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* 5. PURCHASE RETURN REGISTER */}
            {rep === 'purchase-return' && (
              <div className="px-table-wrap" style={{ maxHeight: '62vh' }}>
                <table className="px-table">
                  <thead>
                    <tr>
                      <th className="px-list__th" onClick={() => toggleSort('returnDate')}>Return Date {renderSortIcon('returnDate')}</th>
                      <th className="px-list__th" onClick={() => toggleSort('returnNumber')}>RTV / Note No {renderSortIcon('returnNumber')}</th>
                      <th className="px-list__th" onClick={() => toggleSort('supplierName')}>Supplier {renderSortIcon('supplierName')}</th>
                      <th>Original Refs</th>
                      <th className="px-list__th" onClick={() => toggleSort('reasonLabel')}>Reason {renderSortIcon('reasonLabel')}</th>
                      <th>Materials</th>
                      <th className="px-list__th num" onClick={() => toggleSort('quantity')}>Qty {renderSortIcon('quantity')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('taxableAmount')}>Base Value {renderSortIcon('taxableAmount')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('gstAmount')}>GST Reversal {renderSortIcon('gstAmount')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('totalAmount')}>Total Value {renderSortIcon('totalAmount')}</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(sortedRows as unknown as PurchaseReturnRow[]).map(r => {
                      const isOpen = Boolean(expanded[r.returnId]);
                      return (
                        <Fragment key={r.returnId}>
                          <tr
                            className="is-link"
                            onClick={() => setExpanded(prev => ({ ...prev, [r.returnId]: !isOpen }))}
                            title="Click to inspect returned materials"
                          >
                            <td>
                              <span className="inline-flex items-center gap-1">
                                {isOpen ? <ChevronDown className="h-3.5 w-3.5 text-[#1a86e8]" /> : <ChevronRight className="h-3.5 w-3.5 text-[var(--px-muted)]" />}
                                {fmtDate(r.returnDate)}
                              </span>
                            </td>
                            <td className="font-semibold text-[var(--px-navy)]">
                              {r.returnNumber}
                              {r.debitNoteNumber && r.debitNoteNumber !== r.returnNumber && (
                                <div className="text-[11px] font-normal text-[var(--px-muted)]">DN: {r.debitNoteNumber}</div>
                              )}
                            </td>
                            <td>
                              <div className="px-item">
                                <span>{r.supplierName}</span>
                                {r.supplierGstin && <small>{r.supplierGstin}</small>}
                              </div>
                            </td>
                            <td>
                              <div className="px-item">
                                <span>{r.billNumber || r.grnNumber || '—'}</span>
                                {(r.grnNumber || r.poNumber) && (
                                  <small>
                                    {[r.grnNumber && r.billNumber ? r.grnNumber : '', r.poNumber].filter(Boolean).join(' · ')}
                                  </small>
                                )}
                              </div>
                            </td>
                            <td>{r.reasonLabel}</td>
                            <td style={{ maxWidth: 260 }} title={r.productsSummary}>{r.productsSummary}</td>
                            <td className="num">{qtyFmt(r.quantity)} {r.uom}</td>
                            <td className="num">₹{inr(r.taxableAmount)}</td>
                            <td className="num">₹{inr(r.gstAmount)}</td>
                            <td className="num font-bold text-[var(--px-bad)]">₹{inr(r.totalAmount)}</td>
                            <td><span className={statusPillClass(r.status)}>{r.status}</span></td>
                          </tr>
                          {isOpen && (
                            <tr>
                              <td colSpan={11} style={{ padding: '8px 16px', background: '#f8fafc', whiteSpace: 'normal' }}>
                                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--px-muted)] mb-1.5">
                                  Returned Materials · {r.returnNumber}
                                </div>
                                {r.items.length > 0 ? (
                                  <div className="overflow-x-auto">
                                    <table className="w-full text-xs border border-[var(--px-line)] bg-white">
                                      <thead>
                                        <tr className="bg-[#f4f7fb] text-[var(--px-muted)]">
                                          <th className="p-1.5 text-left">Material</th>
                                          <th className="p-1.5 text-left">HSN</th>
                                          <th className="p-1.5 text-right">Qty</th>
                                          <th className="p-1.5 text-right">Rate</th>
                                          <th className="p-1.5 text-right">Line Value</th>
                                          <th className="p-1.5 text-left">Reason</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {r.items.map((it, idx) => (
                                          <tr key={idx} className="border-t border-[#eef1f5]">
                                            <td className="p-1.5">{it.itemName} {it.sku ? `(${it.sku})` : ''}</td>
                                            <td className="p-1.5">{it.hsnCode || '—'}</td>
                                            <td className="p-1.5 text-right num">{qtyFmt(it.quantity)} {it.uom}</td>
                                            <td className="p-1.5 text-right num">₹{inr(it.unitPrice)}</td>
                                            <td className="p-1.5 text-right num font-semibold">₹{inr(it.lineValue)}</td>
                                            <td className="p-1.5">{it.reason || '—'}</td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                ) : (
                                  <div className="text-xs text-[var(--px-muted)]">No item lines recorded on this debit adjustment.</div>
                                )}
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                    {!sortedRows.length && (
                      <tr>
                        <td colSpan={11} className="px-empty">No purchase returns or debit notes found for the selected filters.</td>
                      </tr>
                    )}
                  </tbody>
                  {sortedRows.length > 0 && (
                    <tfoot>
                      <tr className="px-list__total">
                        <td colSpan={6}>Total ({summary.returnCount} returns across {summary.supplierCount} suppliers)</td>
                        <td className="num">{qtyFmt(summary.totalQuantity)}</td>
                        <td className="num">₹{inr(summary.taxableAmount)}</td>
                        <td className="num">₹{inr(summary.gstAmount)}</td>
                        <td className="num">₹{inr(summary.totalAmount)}</td>
                        <td />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

export default function PurchaseReportsPage() {
  return (
    <Suspense fallback={<div className="p-4"><TableShimmer rows={8} cols={6} /></div>}>
      <PurchaseReportsContent />
    </Suspense>
  );
}
