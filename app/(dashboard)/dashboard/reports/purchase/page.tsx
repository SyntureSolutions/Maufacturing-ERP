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
  type ItemWisePurchaseRow,
  type PurchaseRegisterRow,
  type PurchaseReportType,
  type PurchaseReturnRow,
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
  if (status === 'PAID' || status === 'DISPATCHED' || status === 'POSTED') return 'px-pill px-pill--ok';
  if (status === 'ISSUED' || status === 'PARTIAL' || status === 'RAISED') return 'px-pill px-pill--info';
  if (status === 'CANCELLED' || status === 'VOIDED') return 'px-pill px-pill--bad';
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

  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [from, setFrom] = useState<string>(() => currentFyStart());
  const [to, setTo] = useState<string>(() => today);
  const [supplierId, setSupplierId] = useState('');
  const [productId, setProductId] = useState('');
  const [statusByTab, setStatusByTab] = useState<Partial<Record<PurchaseReportType, string>>>({});
  const [reason, setReason] = useState('ALL');
  const [source, setSource] = useState('ALL');
  const [q, setQ] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  const [data, setData] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [sort, setSort] = useState<{ key: string; desc: boolean } | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewStamp, setPreviewStamp] = useState('');

  const status = statusByTab[rep] || 'ACTIVE';
  const setStatus = (next: string) => setStatusByTab(prev => ({ ...prev, [rep]: next }));

  const selectTab = (next: PurchaseReportType) => {
    setExpanded({});
    setSort(null);
    setLoading(true);
    router.replace(`/dashboard/reports/purchase?tab=${next}`, { scroll: false });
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
    if (
      productId &&
      (rep === 'purchase-register' ||
        rep === 'item-wise' ||
        rep === 'expense-purchase' ||
        rep === 'purchase-return')
    ) {
      sp.set('productId', productId);
    }
    if (rep === 'purchase-return' && reason !== 'ALL') sp.set('reason', reason);
    if (rep === 'expense-purchase' && source !== 'ALL') sp.set('source', source);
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
  }, [rep, from, to, supplierId, productId, status, reason, source, q, reloadTick]);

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
  const statusLabels: Record<string, string> = {
    ACTIVE:
      rep === 'purchase-return'
        ? 'Active'
        : rep === 'expense-purchase'
          ? 'Posted Vouchers & Booked Bills'
          : 'Booked (Excl. Draft/Cancelled)',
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
          supplierLabel={activeSupplierLabel}
          productLabel={activeProductLabel}
          searchQuery={q.trim() || undefined}
          company={data.company}
          generatedBy={data.generatedBy}
          generatedAt={previewStamp || undefined}
          rows={sortedRows}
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
                  supplierLabel={activeSupplierLabel}
                  productLabel={activeProductLabel}
                  searchQuery={q.trim() || undefined}
                  company={data.company}
                  generatedBy={data.generatedBy}
                  generatedAt={previewStamp}
                  rows={sortedRows}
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
        <div className="px-tabs no-print" role="tablist" aria-label="Purchase report types">
          {PURCHASE_REPORT_TYPES.map(t => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={rep === t.id}
              onClick={() => selectTab(t.id)}
              className={`px-tab ${rep === t.id ? 'is-active' : ''}`}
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

            {(rep === 'purchase-register' || rep === 'item-wise' || rep === 'expense-purchase' || rep === 'purchase-return') && (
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

            {rep === 'expense-purchase' && (
              <select
                className="px-input"
                style={{ width: 'auto', minWidth: 175 }}
                aria-label="Filter by expense source"
                value={source}
                onChange={e => setSource(e.target.value)}
              >
                <option value="ALL">All Non-Stock Sources</option>
                <option value="EXPENSE_VOUCHER">Expense Vouchers</option>
                <option value="NON_STOCK_BILL">Service / Non-Stock Bills</option>
              </select>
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
              ) : rep === 'expense-purchase' ? (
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
                placeholder="Search bill, voucher, PO, GRN, supplier, head…"
                aria-label="Search purchase report"
                value={q}
                onChange={e => setQ(e.target.value)}
              />
            </div>

            {(supplierId || productId || q || status !== 'ACTIVE' || (rep === 'purchase-return' && reason !== 'ALL') || (rep === 'expense-purchase' && source !== 'ALL')) && (
              <button
                type="button"
                className="px-btn"
                onClick={() => {
                  setSupplierId('');
                  setProductId('');
                  setStatus('ACTIVE');
                  setReason('ALL');
                  setSource('ALL');
                  setQ('');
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
