'use client';

import { Fragment, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Calendar,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  FileSpreadsheet,
  Printer,
  RefreshCcw,
  Search,
  Truck,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TableShimmer } from '@/components/workspace/Shimmer';
import OfficialSalesReportPrint, { type CompanyPrintInfo } from '@/components/reports/OfficialSalesReportPrint';
import {
  SALES_REPORT_TYPES,
  type DailySalesRow,
  type DateWiseInvoiceRow,
  type ItemWiseSalesRow,
  type PartyDCSummaryRow,
  type SalesRegisterRow,
  type SalesReportType,
  type SalesReturnRow,
  type SalesTaxDetailLine,
  type SalesTaxSummaryRow,
  type SOZoomRow,
} from '@/lib/salesReports';

interface FilterOption {
  _id: string;
  name: string;
  code?: string;
  sku?: string;
}

interface ReportResponse {
  type: SalesReportType;
  from: string;
  to: string;
  rows: unknown[];
  detailRows?: SalesTaxDetailLine[];
  selectedSo?: SOZoomRow | null;
  summary: Record<string, number>;
  filterOptions?: {
    customers: FilterOption[];
    products: FilterOption[];
  };
  company?: CompanyPrintInfo;
  generatedBy?: string;
  error?: string;
}

const VALID_TABS = new Set<SalesReportType>(SALES_REPORT_TYPES.map(t => t.id));
const resolveTab = (raw: string | null): SalesReportType =>
  raw && VALID_TABS.has(raw as SalesReportType) ? (raw as SalesReportType) : 'sales-register';

const inr = (n: number | undefined | null) =>
  (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const qtyFmt = (n: number | undefined | null) =>
  (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 3 });

const fmtDate = (iso: string) => {
  if (!iso) return '—';
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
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
  if (status === 'PAID' || status === 'INVOICED' || status === 'POSTED' || status === 'FULFILLED') return 'px-pill px-pill--ok';
  if (status === 'ISSUED' || status === 'PARTIAL' || status === 'APPROVED' || status === 'IN_FULFILLMENT') return 'px-pill px-pill--info';
  if (status === 'CANCELLED' || status === 'VOIDED' || status === 'ON_HOLD') return 'px-pill px-pill--bad';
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

function SalesReportsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rep = resolveTab(searchParams.get('tab'));
  const urlSoId = searchParams.get('soId') || '';

  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [from, setFrom] = useState<string>(() => currentFyStart());
  const [to, setTo] = useState<string>(() => today);
  const [customerId, setCustomerId] = useState('');
  const [productId, setProductId] = useState('');
  const [statusByTab, setStatusByTab] = useState<Partial<Record<SalesReportType, string>>>({});
  const [reason, setReason] = useState('ALL');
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

  const selectedSoId = urlSoId;
  const status = statusByTab[rep] || 'ACTIVE';
  const setStatus = (next: string) => setStatusByTab(prev => ({ ...prev, [rep]: next }));

  const selectTab = (next: SalesReportType, extraQuery = '') => {
    setExpanded({});
    setSort(null);
    setLoading(true);
    router.replace(`/dashboard/reports/sales?tab=${next}${extraQuery}`, { scroll: false });
  };

  const openSoZoom = (soIdOrNo: string) => {
    selectTab('so-zoom', soIdOrNo ? `&soId=${encodeURIComponent(soIdOrNo)}` : '');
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
    if (customerId) sp.set('customerId', customerId);
    if (productId && (rep === 'sales-register' || rep === 'item-wise' || rep === 'sales-return' || rep === 'so-zoom' || rep === 'sales-tax')) sp.set('productId', productId);
    if (rep === 'sales-return' && reason !== 'ALL') sp.set('reason', reason);
    if (rep === 'so-zoom' && selectedSoId) sp.set('soId', selectedSoId);
    if (rep === 'sales-tax' && supplyType !== 'ALL') sp.set('supplyType', supplyType);
    if (rep === 'sales-tax' && taxRate !== 'ALL') sp.set('taxRate', taxRate);
    if (q.trim()) sp.set('q', q.trim());

    fetch(`/api/reports/sales?${sp.toString()}`, { cache: 'no-store' })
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
          setError(err instanceof Error ? err.message : 'Unable to load sales report.');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [rep, from, to, customerId, productId, status, reason, selectedSoId, supplyType, taxRate, q, reloadTick]);

  const activeMeta = SALES_REPORT_TYPES.find(t => t.id === rep) || SALES_REPORT_TYPES[0];
  const customers = data?.filterOptions?.customers || [];
  const products = data?.filterOptions?.products || [];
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

    if (rep === 'sales-register') {
      const rows = sortedRows as unknown as SalesRegisterRow[];
      downloadCsv(
        `sales-register-${stamp}`,
        ['Date', 'Invoice No', 'SO No', 'DC Ref', 'Customer', 'GSTIN', 'SKU', 'Item', 'HSN', 'UOM', 'Qty', 'Rate', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Tax', 'Total Amount', 'Status'],
        rows.map(r => [r.date, r.invoiceNumber, r.soNumber, r.dcRef, r.customerName, r.customerGstin, r.sku, r.itemName, r.hsnCode, r.uom, r.quantity, r.rate, r.taxableValue, r.cgstAmount, r.sgstAmount, r.igstAmount, r.taxAmount, r.totalAmount, r.status])
      );
    } else if (rep === 'daily-sales') {
      const rows = sortedRows as unknown as DailySalesRow[];
      downloadCsv(
        `daily-sales-${stamp}`,
        ['Date', 'Invoices', 'Unique Customers', 'Total Qty', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Tax', 'TCS', 'Total Revenue', 'Paid', 'Avg Invoice Value'],
        rows.map(r => [r.date, r.invoiceCount, r.customerCount, r.totalQuantity, r.taxableValue, r.cgstAmount, r.sgstAmount, r.igstAmount, r.taxAmount, r.tcsAmount, r.totalAmount, r.paidAmount, r.avgInvoiceValue])
      );
    } else if (rep === 'date-wise') {
      const rows = sortedRows as unknown as DateWiseInvoiceRow[];
      downloadCsv(
        `date-wise-sales-register-${stamp}`,
        ['Date', 'Invoice No', 'SO No', 'DC Ref', 'Customer', 'GSTIN', 'Items', 'Total Qty', 'Taxable Value', 'Total Tax', 'TCS', 'Total Amount', 'Amount Paid', 'Balance Due', 'Status'],
        rows.map(r => [r.date, r.invoiceNumber, r.soNumber, r.dcRef, r.customerName, r.customerGstin, r.itemCount, r.totalQuantity, r.taxableValue, r.taxAmount, r.tcsAmount, r.totalAmount, r.amountPaid, r.balanceDue, r.status])
      );
    } else if (rep === 'item-wise') {
      const rows = sortedRows as unknown as ItemWiseSalesRow[];
      downloadCsv(
        `item-wise-sales-register-${stamp}`,
        ['SKU', 'Item Name', 'HSN', 'UOM', 'Invoices (Freq)', 'Total Qty', 'Min Rate', 'Max Rate', 'Avg Rate', 'Taxable Value', 'Total Tax', 'Total Amount', 'Revenue Share %', 'Last Sold'],
        rows.map(r => [r.sku, r.itemName, r.hsnCode, r.uom, r.invoiceCount, r.totalQuantity, r.minRate, r.maxRate, r.avgRate, r.taxableValue, r.taxAmount, r.totalAmount, r.sharePct, r.lastSoldDate])
      );
    } else if (rep === 'so-zoom') {
      const so = data.selectedSo;
      if (!so) return;
      downloadCsv(
        `so-zoom-${so.soNumber}-${stamp}`,
        ['SO No', 'Order Date', 'Delivery Date', 'Status', 'Customer', 'GSTIN', 'Customer PO', 'Linked DCs', 'Linked Invoices', 'Line No', 'SKU', 'Item', 'HSN', 'UOM', 'Req Date', 'Ordered Qty', 'Dispatched Qty', 'Invoiced Qty', 'Pending Dispatch Qty', 'Fulfillment %', 'Rate', 'Line Total'],
        so.items.map(it => [so.soNumber, so.orderDate, so.deliveryDate, so.status, so.customerName, so.customerGstin, so.customerPoNumber, so.dcNumbers, so.invoiceNumbers, it.lineNo, it.sku, it.itemName, it.hsnCode, it.uom, it.requiredDeliveryDate, it.orderedQty, it.dispatchedQty, it.invoicedQty, it.pendingDispatchQty, it.fulfillmentPct, it.unitPrice, it.totalPrice])
      );
    } else if (rep === 'sales-tax') {
      const detail = data.detailRows || [];
      downloadCsv(
        `sales-tax-detail-${stamp}`,
        ['Tax Category', 'GST Rate %', 'Date', 'Invoice No', 'Customer', 'GSTIN', 'SKU', 'Item', 'HSN', 'Qty', 'UOM', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Output Tax', 'Line Total', 'Status'],
        detail.map(d => [d.taxCategory, d.gstRate, d.date, d.invoiceNumber, d.customerName, d.customerGstin, d.sku, d.itemName, d.hsnCode, d.quantity, d.uom, d.taxableValue, d.cgstAmount, d.sgstAmount, d.igstAmount, d.totalTax, d.totalAmount, d.status])
      );
    } else if (rep === 'sales-return') {
      const rows = sortedRows as unknown as SalesReturnRow[];
      downloadCsv(
        `sales-return-register-${stamp}`,
        ['Return Date', 'Credit Note No', 'Customer', 'GSTIN', 'Reason', 'Original Invoice', 'Invoice Date', 'SO No', 'DC Ref', 'Customer DN No', 'Products', 'Qty', 'UOM', 'Taxable Impact', 'GST %', 'GST Reversal', 'Total Credit Impact', 'Status', 'Narration'],
        rows.map(r => [r.returnDate, r.returnNumber, r.customerName, r.customerGstin, r.reasonLabel, r.invoiceNumber, r.invoiceDate, r.soNumber, r.dcRef, r.partyNoteNo, r.productsSummary, r.quantity, r.uom, r.taxableAmount, r.gstPercent, r.gstAmount, r.totalAmount, r.status, r.narration])
      );
    } else {
      const rows = sortedRows as unknown as PartyDCSummaryRow[];
      const flat: (string | number)[][] = [];
      for (const party of rows) {
        for (const ch of party.challans) {
          flat.push([party.customerName, party.customerCode, party.customerGstin, ch.number, ch.date, ch.soNumber, ch.reason, ch.transporterName, ch.vehicleNo, ch.lrNo, ch.totalQuantity, ch.totalTaxable, ch.status, ch.invoiceNumber]);
        }
      }
      downloadCsv(
        `party-wise-dc-register-${stamp}`,
        ['Customer', 'Code', 'GSTIN', 'Challan No', 'Date', 'SO No', 'Reason', 'Transporter', 'Vehicle No', 'LR No', 'Total Qty', 'Taxable Value', 'Status', 'Invoice No'],
        flat
      );
    }
  };

  const activeCustomerLabel = customerId ? customers.find(c => c._id === customerId)?.name : undefined;
  const activeProductLabel = productId ? products.find(p => p._id === productId)?.name : undefined;
  const statusLabels: Record<string, string> = {
    ACTIVE: rep === 'dc-party-wise' ? 'Active (Excl. Cancelled)' : rep === 'sales-return' ? 'Posted (Active)' : rep === 'so-zoom' ? 'Active SOs (Excl. Draft/Cancelled)' : 'Posted (Excl. Draft/Cancelled)',
    APPROVED: 'Approved',
    IN_FULFILLMENT: 'In Fulfillment',
    FULFILLED: 'Fulfilled',
    ON_HOLD: 'On Hold',
    ISSUED: 'Issued',
    PARTIAL: 'Partial Paid',
    PAID: 'Paid',
    INVOICED: 'Invoiced',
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
      {/* Official Company Print Document (rendered only in print media) */}
      {data && (
        <OfficialSalesReportPrint
          reportType={rep}
          reportTitle={activeMeta.label}
          from={from}
          to={to}
          statusLabel={statusLabels[status] || status}
          customerLabel={activeCustomerLabel}
          productLabel={activeProductLabel}
          searchQuery={q.trim() || undefined}
          company={data.company}
          generatedBy={data.generatedBy}
          generatedAt={previewStamp || undefined}
          selectedSo={data.selectedSo}
          rows={sortedRows}
          detailRows={data.detailRows}
          summary={summary}
        />
      )}

      {/* Print Preview Modal */}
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
              <button
                type="button"
                className="px-btn px-btn--primary"
                onClick={() => window.print()}
              >
                <Printer className="h-4 w-4" />
                <span>Print</span>
              </button>
              <button
                type="button"
                className="px-btn"
                onClick={handleExport}
                disabled={!sortedRows.length}
              >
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
                <OfficialSalesReportPrint
                  preview
                  reportType={rep}
                  reportTitle={activeMeta.label}
                  from={from}
                  to={to}
                  statusLabel={statusLabels[status] || status}
                  customerLabel={activeCustomerLabel}
                  productLabel={activeProductLabel}
                  searchQuery={q.trim() || undefined}
                  company={data.company}
                  generatedBy={data.generatedBy}
                  generatedAt={previewStamp}
                  selectedSo={data.selectedSo}
                  rows={sortedRows}
                  detailRows={data.detailRows}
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
            <div className="px-doc__kind">Sales &amp; Dispatch Analytics</div>
            <h1 className="px-doc__no flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-[#1a86e8] shrink-0" />
              <span>Sales Reports</span>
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

        {/* 5 Report Tabs */}
        <div className="px-tabs no-print" role="tablist" aria-label="Sales report types">
          {SALES_REPORT_TYPES.map(t => (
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
              aria-label="Filter by customer"
              value={customerId}
              onChange={e => setCustomerId(e.target.value)}
            >
              <option value="">All Customers</option>
              {customers.map(c => (
                <option key={c._id} value={c._id}>
                  {c.name} {c.code ? `(${c.code})` : ''}
                </option>
              ))}
            </select>

            {(rep === 'sales-register' || rep === 'item-wise' || rep === 'sales-return' || rep === 'so-zoom' || rep === 'sales-tax') && (
              <select
                className="px-input"
                style={{ width: 'auto', minWidth: 180, maxWidth: 260 }}
                aria-label="Filter by item"
                value={productId}
                onChange={e => setProductId(e.target.value)}
              >
                <option value="">All Items / Products</option>
                {products.map(p => (
                  <option key={p._id} value={p._id}>
                    {p.name} {p.sku ? `(${p.sku})` : ''}
                  </option>
                ))}
              </select>
            )}

            {rep === 'sales-tax' && (
              <>
                <select
                  className="px-input"
                  style={{ width: 'auto', minWidth: 175 }}
                  aria-label="Filter by supply type"
                  value={supplyType}
                  onChange={e => setSupplyType(e.target.value)}
                >
                  <option value="ALL">All Supply Types</option>
                  <option value="INTRA_STATE">Intra-State (CGST + SGST)</option>
                  <option value="INTER_STATE">Inter-State (IGST)</option>
                  <option value="ZERO_EXEMPT">0% / Exempt / Nil-Rated</option>
                </select>
                <select
                  className="px-input"
                  style={{ width: 'auto', minWidth: 130 }}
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

            {rep === 'sales-return' && (
              <select
                className="px-input"
                style={{ width: 'auto', minWidth: 170 }}
                aria-label="Filter by return reason"
                value={reason}
                onChange={e => setReason(e.target.value)}
              >
                <option value="ALL">All Reasons</option>
                <option value="SALES_RETURN">Sales return</option>
                <option value="DEFICIENCY">Deficiency in goods/services</option>
                <option value="RATE_DIFFERENCE">Rate difference</option>
                <option value="POST_SALE_DISCOUNT">Post-sale discount</option>
                <option value="CORRECTION">Correction in invoice</option>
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
              {rep === 'dc-party-wise' ? (
                <>
                  <option value="ACTIVE">Active (Excl. Cancelled)</option>
                  <option value="ISSUED">Issued (Open)</option>
                  <option value="INVOICED">Invoiced</option>
                  <option value="CANCELLED">Cancelled</option>
                  <option value="ALL">All Statuses</option>
                </>
              ) : rep === 'sales-return' ? (
                <>
                  <option value="ACTIVE">Posted (Active)</option>
                  <option value="VOIDED">Voided</option>
                  <option value="ALL">All Statuses</option>
                </>
              ) : rep === 'so-zoom' ? (
                <>
                  <option value="ACTIVE">Active SOs (Excl. Draft/Cancelled)</option>
                  <option value="APPROVED">Approved</option>
                  <option value="IN_FULFILLMENT">In Fulfillment</option>
                  <option value="FULFILLED">Fulfilled</option>
                  <option value="ON_HOLD">On Hold</option>
                  <option value="DRAFT">Draft</option>
                  <option value="CANCELLED">Cancelled</option>
                  <option value="ALL">All Statuses</option>
                </>
              ) : (
                <>
                  <option value="ACTIVE">Posted (Excl. Draft/Cancelled)</option>
                  <option value="ISSUED">Issued</option>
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
                placeholder="Search invoice, DC, party, item, SO…"
                aria-label="Search report"
                value={q}
                onChange={e => setQ(e.target.value)}
              />
            </div>

            {(customerId || productId || q || status !== 'ACTIVE' || (rep === 'sales-return' && reason !== 'ALL') || (rep === 'so-zoom' && selectedSoId) || (rep === 'sales-tax' && (supplyType !== 'ALL' || taxRate !== 'ALL' || selectedTaxSlabKey))) && (
              <button
                type="button"
                className="px-btn"
                onClick={() => {
                  setCustomerId('');
                  setProductId('');
                  setStatus('ACTIVE');
                  setReason('ALL');
                  setSupplyType('ALL');
                  setTaxRate('ALL');
                  setSelectedTaxSlabKey(null);
                  setQ('');
                  if (selectedSoId) selectTab(rep);
                }}
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Summary KPI Tiles */}
        <div className="px-doc__section">
          {rep === 'so-zoom' ? (
            <div className="px-tiles">
              <div className="px-tile">
                <div className="px-tile__label">Matching SOs</div>
                <div className="px-tile__value">{summary.soCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Order Lines</div>
                <div className="px-tile__value">{data?.selectedSo?.itemCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Ordered / Disp</div>
                <div className="px-tile__value">
                  {qtyFmt(data?.selectedSo?.orderedQty)} / {qtyFmt(data?.selectedSo?.dispatchedQty)}
                </div>
              </div>
              <div className="px-tile px-tile--warn">
                <div className="px-tile__label">Pending Dispatch</div>
                <div className="px-tile__value">{qtyFmt(data?.selectedSo?.pendingDispatchQty)}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Order Total</div>
                <div className="px-tile__value">₹{inr(data?.selectedSo?.totalAmount)}</div>
              </div>
            </div>
          ) : rep === 'dc-party-wise' ? (
            <div className="px-tiles">
              <div className="px-tile">
                <div className="px-tile__label">Parties Dispatched</div>
                <div className="px-tile__value">{summary.partyCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Delivery Challans</div>
                <div className="px-tile__value">{summary.challanCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Open / Invoiced</div>
                <div className="px-tile__value">
                  {summary.issuedCount ?? 0} / {summary.invoicedCount ?? 0}
                </div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Dispatched Qty</div>
                <div className="px-tile__value">{qtyFmt(summary.totalQuantity)}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Taxable Value</div>
                <div className="px-tile__value">₹{inr(summary.totalTaxable)}</div>
              </div>
            </div>
          ) : rep === 'sales-return' ? (
            <div className="px-tiles">
              <div className="px-tile">
                <div className="px-tile__label">Return / Credit Notes</div>
                <div className="px-tile__value">{summary.returnCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Customers</div>
                <div className="px-tile__value">{summary.customerCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Linked Qty</div>
                <div className="px-tile__value">{qtyFmt(summary.totalQuantity)}</div>
              </div>
              <div className="px-tile px-tile--warn">
                <div className="px-tile__label">Taxable Impact</div>
                <div className="px-tile__value">₹{inr(summary.taxableAmount)}</div>
              </div>
              <div className="px-tile px-tile--bad">
                <div className="px-tile__label">Total Credit Impact</div>
                <div className="px-tile__value">₹{inr(summary.totalAmount)}</div>
              </div>
            </div>
          ) : rep === 'sales-tax' ? (
            <div className="px-tiles">
              <div className="px-tile">
                <div className="px-tile__label">Tax Categories</div>
                <div className="px-tile__value">{summary.slabCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Invoices</div>
                <div className="px-tile__value">{summary.invoiceCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Taxable Sales</div>
                <div className="px-tile__value">₹{inr(summary.taxableValue)}</div>
              </div>
              <div className="px-tile px-tile--info">
                <div className="px-tile__label">Total Output GST</div>
                <div className="px-tile__value">₹{inr(summary.totalTax)}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Net Output Tax</div>
                <div className="px-tile__value">₹{inr(summary.netOutputTax ?? summary.totalTax)}</div>
              </div>
            </div>
          ) : (
            <div className="px-tiles">
              <div className="px-tile">
                <div className="px-tile__label">
                  {rep === 'item-wise' ? 'Distinct Items' : rep === 'daily-sales' ? 'Active Days' : 'Invoices'}
                </div>
                <div className="px-tile__value">
                  {rep === 'item-wise'
                    ? (summary.itemCount ?? 0)
                    : rep === 'daily-sales'
                      ? (summary.daysCount ?? 0)
                      : (summary.invoiceCount ?? 0)}
                </div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">
                  {rep === 'daily-sales' ? 'Total Invoices' : 'Total Quantity'}
                </div>
                <div className="px-tile__value">
                  {rep === 'daily-sales' ? (summary.invoiceCount ?? 0) : qtyFmt(summary.totalQuantity)}
                </div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Taxable Value</div>
                <div className="px-tile__value">
                  ₹{inr(rep === 'sales-register' ? summary.lineTaxable : summary.taxableValue)}
                </div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Total GST</div>
                <div className="px-tile__value">
                  ₹{inr(rep === 'sales-register' ? summary.lineTax : summary.taxAmount)}
                </div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">
                  {rep === 'daily-sales' ? 'Total Revenue' : 'Total Sales'}
                </div>
                <div className="px-tile__value">
                  ₹{inr(rep === 'sales-register' ? summary.invoiceGrandTotal : summary.totalAmount)}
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

        {/* Daily Sales Chart */}
        {data && rep === 'daily-sales' && (sortedRows as unknown as DailySalesRow[]).length > 0 && (
          <div className="px-doc__section">
            <div className="rounded-lg border border-[var(--px-line)] bg-[#fafbfd] p-3 sm:p-4">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--px-navy)]">
                  <BarChart3 className="h-4 w-4 text-[#1a86e8]" />
                  <span>Daily Revenue vs Taxable Trend</span>
                </div>
                <span className="text-xs text-[var(--px-muted)]">
                  Avg/day: <strong>₹{inr(summary.avgDailyRevenue)}</strong>
                </span>
              </div>
              <div className="h-[230px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={sortedRows as unknown as DailySalesRow[]}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#dfe5ee" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={v => `₹${(Number(v) / 1000).toFixed(0)}k`} />
                    <Tooltip
                      formatter={(val, name) => [`₹${inr(Number(val))}`, String(name)]}
                      contentStyle={{ borderRadius: 8, border: '1px solid #dfe5ee', fontSize: 12 }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="taxableValue" name="Taxable Value" fill="#1a86e8" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="totalAmount" name="Total Revenue" fill="#16243f" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}

        {/* Report Body */}
        {data && (
          <div className="px-doc__section">
            {/* 1. SALES REGISTER REPORT */}
            {rep === 'sales-register' && (
              <>
                <div className="px-table-wrap" style={{ maxHeight: '62vh' }}>
                  <table className="px-table">
                    <thead>
                      <tr>
                        <th className="px-list__th" onClick={() => toggleSort('date')}>Date {renderSortIcon('date')}</th>
                        <th className="px-list__th" onClick={() => toggleSort('invoiceNumber')}>Invoice No {renderSortIcon('invoiceNumber')}</th>
                        <th className="px-list__th" onClick={() => toggleSort('customerName')}>Customer {renderSortIcon('customerName')}</th>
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
                      {(sortedRows as unknown as SalesRegisterRow[]).map((r, idx) => (
                        <tr key={`${r.invoiceId}-${r.productId || idx}-${idx}`}>
                          <td>{fmtDate(r.date)}</td>
                          <td className="font-semibold text-[var(--px-navy)]">
                            {r.invoiceNumber}
                            {r.soNumber && <div className="text-[11px] font-normal text-[var(--px-muted)]">{r.soNumber}</div>}
                          </td>
                          <td>
                            <div className="px-item">
                              <span>{r.customerName}</span>
                              {r.customerGstin && <small>{r.customerGstin}</small>}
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
                          <td colSpan={11} className="px-empty">No sales transactions matched the selected filters.</td>
                        </tr>
                      )}
                    </tbody>
                    {sortedRows.length > 0 && (
                      <tfoot>
                        <tr className="px-list__total">
                          <td colSpan={5}>Lines Total ({summary.lineCount} lines across {summary.invoiceCount} invoices)</td>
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
                {(summary.invoiceCharges > 0 || summary.invoiceTcs > 0) && (
                  <p className="mt-2 text-xs text-[var(--px-muted)]">
                    Note: Invoice grand total (<strong>₹{inr(summary.invoiceGrandTotal)}</strong>) also includes invoice-level charges (₹{inr(summary.invoiceCharges)}) and TCS (₹{inr(summary.invoiceTcs)}).
                  </p>
                )}
              </>
            )}

            {/* 2. DAILY SALES REPORT */}
            {rep === 'daily-sales' && (
              <div className="px-table-wrap" style={{ maxHeight: '55vh' }}>
                <table className="px-table">
                  <thead>
                    <tr>
                      <th className="px-list__th" onClick={() => toggleSort('date')}>Date {renderSortIcon('date')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('invoiceCount')}>Invoices {renderSortIcon('invoiceCount')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('customerCount')}>Customers {renderSortIcon('customerCount')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('totalQuantity')}>Total Qty {renderSortIcon('totalQuantity')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('taxableValue')}>Taxable {renderSortIcon('taxableValue')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('taxAmount')}>GST {renderSortIcon('taxAmount')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('totalAmount')}>Total Revenue {renderSortIcon('totalAmount')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('paidAmount')}>Collected {renderSortIcon('paidAmount')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('avgInvoiceValue')}>Avg Invoice {renderSortIcon('avgInvoiceValue')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(sortedRows as unknown as DailySalesRow[]).map(r => (
                      <tr key={r.date}>
                        <td className="font-semibold text-[var(--px-navy)]">{fmtDate(r.date)}</td>
                        <td className="num">{r.invoiceCount}</td>
                        <td className="num">{r.customerCount}</td>
                        <td className="num">{qtyFmt(r.totalQuantity)}</td>
                        <td className="num">₹{inr(r.taxableValue)}</td>
                        <td className="num">₹{inr(r.taxAmount)}</td>
                        <td className="num font-bold text-[var(--px-navy)]">₹{inr(r.totalAmount)}</td>
                        <td className="num text-[var(--px-ok)]">₹{inr(r.paidAmount)}</td>
                        <td className="num">₹{inr(r.avgInvoiceValue)}</td>
                      </tr>
                    ))}
                    {!sortedRows.length && (
                      <tr>
                        <td colSpan={9} className="px-empty">No daily sales activity found in this period.</td>
                      </tr>
                    )}
                  </tbody>
                  {sortedRows.length > 0 && (
                    <tfoot>
                      <tr className="px-list__total">
                        <td>Total ({summary.daysCount} days)</td>
                        <td className="num">{summary.invoiceCount}</td>
                        <td className="num">—</td>
                        <td className="num">{qtyFmt(summary.totalQuantity)}</td>
                        <td className="num">₹{inr(summary.taxableValue)}</td>
                        <td className="num">₹{inr(summary.taxAmount)}</td>
                        <td className="num">₹{inr(summary.totalAmount)}</td>
                        <td className="num">₹{inr(summary.paidAmount)}</td>
                        <td className="num">₹{inr(summary.avgDailyRevenue)}/day</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}

            {/* 3. DATE-WISE SALES REGISTER */}
            {rep === 'date-wise' && (
              <div className="px-table-wrap" style={{ maxHeight: '62vh' }}>
                <table className="px-table">
                  <thead>
                    <tr>
                      <th className="px-list__th" onClick={() => toggleSort('date')}>Date {renderSortIcon('date')}</th>
                      <th className="px-list__th" onClick={() => toggleSort('invoiceNumber')}>Invoice No {renderSortIcon('invoiceNumber')}</th>
                      <th className="px-list__th" onClick={() => toggleSort('customerName')}>Customer {renderSortIcon('customerName')}</th>
                      <th>Refs (SO / DC)</th>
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
                    {(sortedRows as unknown as DateWiseInvoiceRow[]).map(r => {
                      const isOpen = Boolean(expanded[r.invoiceId]);
                      return (
                        <Fragment key={r.invoiceId}>
                          <tr
                            className="is-link"
                            onClick={() => setExpanded(prev => ({ ...prev, [r.invoiceId]: !isOpen }))}
                            title="Click to view invoice line items"
                          >
                            <td>
                              <span className="inline-flex items-center gap-1">
                                {isOpen ? <ChevronDown className="h-3.5 w-3.5 text-[#1a86e8]" /> : <ChevronRight className="h-3.5 w-3.5 text-[var(--px-muted)]" />}
                                {fmtDate(r.date)}
                              </span>
                            </td>
                            <td className="font-semibold text-[var(--px-navy)]">{r.invoiceNumber}</td>
                            <td>
                              <div className="px-item">
                                <span>{r.customerName}</span>
                                {r.customerGstin && <small>{r.customerGstin}</small>}
                              </div>
                            </td>
                            <td>
                              <div className="px-item">
                                <span>{r.soNumber || '—'}</span>
                                {r.dcRef && <small>DC: {r.dcRef}</small>}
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
                                  Line Items · {r.invoiceNumber}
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
                        <td colSpan={11} className="px-empty">No invoices found for this period.</td>
                      </tr>
                    )}
                  </tbody>
                  {sortedRows.length > 0 && (
                    <tfoot>
                      <tr className="px-list__total">
                        <td colSpan={5}>Total ({summary.invoiceCount} invoices)</td>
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

            {/* 4. ITEM-WISE SALES REGISTER */}
            {rep === 'item-wise' && (
              <div className="px-table-wrap" style={{ maxHeight: '62vh' }}>
                <table className="px-table">
                  <thead>
                    <tr>
                      <th className="px-list__th" onClick={() => toggleSort('itemName')}>Product / Item {renderSortIcon('itemName')}</th>
                      <th>HSN</th>
                      <th className="px-list__th num" onClick={() => toggleSort('invoiceCount')}>Invoices (Freq) {renderSortIcon('invoiceCount')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('totalQuantity')}>Qty Sold {renderSortIcon('totalQuantity')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('avgRate')}>Avg Rate {renderSortIcon('avgRate')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('taxableValue')}>Taxable Value {renderSortIcon('taxableValue')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('taxAmount')}>Tax {renderSortIcon('taxAmount')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('totalAmount')}>Total Sales {renderSortIcon('totalAmount')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('sharePct')}>Share % {renderSortIcon('sharePct')}</th>
                      <th className="px-list__th" onClick={() => toggleSort('lastSoldDate')}>Last Sold {renderSortIcon('lastSoldDate')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(sortedRows as unknown as ItemWiseSalesRow[]).map(r => (
                      <tr key={r.key}>
                        <td>
                          <div className="px-item">
                            <span className="font-semibold text-[var(--px-navy)]">{r.itemName}</span>
                            {r.sku && <small>{r.sku}</small>}
                          </div>
                        </td>
                        <td>{r.hsnCode || '—'}</td>
                        <td className="num">{r.invoiceCount}</td>
                        <td className="num font-semibold">{qtyFmt(r.totalQuantity)} {r.uom}</td>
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
                        <td>{fmtDate(r.lastSoldDate)}</td>
                      </tr>
                    ))}
                    {!sortedRows.length && (
                      <tr>
                        <td colSpan={10} className="px-empty">No item sales found for the selected filters.</td>
                      </tr>
                    )}
                  </tbody>
                  {sortedRows.length > 0 && (
                    <tfoot>
                      <tr className="px-list__total">
                        <td colSpan={3}>Total ({summary.itemCount} items)</td>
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

            {/* 4b. SALES ORDER ZOOM-IN */}
            {rep === 'so-zoom' && (() => {
              const soList = sortedRows as unknown as SOZoomRow[];
              const so = data.selectedSo;
              return (
                <div className="space-y-4">
                  {/* SO Selector Strip */}
                  <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--px-line)] bg-[#f8fafc] p-3">
                    <label className="text-xs font-bold uppercase tracking-wider text-[var(--px-muted)]">
                      Inspect Sales Order:
                    </label>
                    <select
                      className="px-input"
                      style={{ width: 'auto', minWidth: 280, maxWidth: 460 }}
                      aria-label="Select Sales Order to zoom in"
                      value={so?.soId || ''}
                      onChange={e => openSoZoom(e.target.value)}
                    >
                      {soList.map(s => (
                        <option key={s.soId} value={s.soId}>
                          {s.soNumber} · {fmtDate(s.orderDate)} · {s.customerName} (₹{inr(s.totalAmount)})
                        </option>
                      ))}
                      {!soList.length && <option value="">No Sales Orders available</option>}
                    </select>
                    <span className="text-xs text-[var(--px-muted)]">
                      {soList.length} matching order{soList.length === 1 ? '' : 's'} in range
                    </span>
                  </div>

                  {so ? (
                    <>
                      <div className="grid gap-3 md:grid-cols-2">
                        <div className="rounded-lg border border-[var(--px-line)] bg-white p-3.5 space-y-1.5 text-xs">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--px-muted)]">
                            Customer Information
                          </div>
                          <div className="text-sm font-bold text-[var(--px-navy)]">
                            {so.customerName} {so.customerCode ? `(${so.customerCode})` : ''}
                          </div>
                          {so.customerGstin && <div><strong>GSTIN:</strong> {so.customerGstin}</div>}
                          {(so.customerAddress || so.customerCity) && (
                            <div className="text-[var(--px-muted)]">
                              {[so.customerAddress, so.customerCity].filter(Boolean).join(', ')}
                            </div>
                          )}
                          {(so.customerPhone || so.customerEmail) && (
                            <div className="text-[var(--px-muted)]">
                              {[so.customerPhone, so.customerEmail].filter(Boolean).join(' · ')}
                            </div>
                          )}
                          {so.terms && (
                            <div className="pt-1 text-[var(--px-muted)]"><strong>Terms:</strong> {so.terms}</div>
                          )}
                        </div>

                        <div className="rounded-lg border border-[var(--px-line)] bg-white p-3.5 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--px-muted)]">
                              Order &amp; Fulfillment Summary
                            </span>
                            <span className={statusPillClass(so.status)}>{so.status}</span>
                          </div>
                          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                            <div><strong>SO No:</strong> {so.soNumber}</div>
                            <div><strong>Order Date:</strong> {fmtDate(so.orderDate)}</div>
                            <div><strong>Delivery Date:</strong> {fmtDate(so.deliveryDate)}</div>
                            <div><strong>Fulfillment:</strong> {so.fulfillmentPct.toFixed(1)}%</div>
                            <div><strong>Customer PO:</strong> {so.customerPoNumber || '—'}</div>
                            <div><strong>Invoice Status:</strong> {so.taxInvoiceStatus}</div>
                            <div><strong>Quotation Ref:</strong> {so.quotationRef || '—'}</div>
                            <div><strong>Proforma Ref:</strong> {so.proformaNumber || '—'}</div>
                          </div>
                          {so.dcRefs.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1 pt-1">
                              <strong className="mr-1">Delivery Challans:</strong>
                              {so.dcRefs.map(d => (
                                <span key={d.dcId} className="px-tag">
                                  {d.dcNumber} ({d.status})
                                </span>
                              ))}
                            </div>
                          )}
                          {so.invoiceRefs.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1 pt-0.5">
                              <strong className="mr-1">Tax Invoices:</strong>
                              {so.invoiceRefs.map(inv => (
                                <span key={inv.invoiceId} className="px-pill px-pill--ok">
                                  {inv.invoiceNumber} · ₹{inr(inv.totalAmount)} ({inv.status})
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
                              <th>Product / SKU</th>
                              <th>HSN</th>
                              <th>Req Date</th>
                              <th className="num">Ordered</th>
                              <th className="num">Dispatched</th>
                              <th className="num">Invoiced</th>
                              <th className="num">Pending</th>
                              <th className="num">Fill %</th>
                              <th className="num">Rate</th>
                              <th className="num">Line Total</th>
                            </tr>
                          </thead>
                          <tbody>
                            {so.items.map(it => (
                              <tr key={it.lineNo}>
                                <td>{it.lineNo}</td>
                                <td>
                                  <div className="px-item">
                                    <span className="font-semibold text-[var(--px-navy)]">{it.itemName}</span>
                                    {it.sku && <small>{it.sku}</small>}
                                  </div>
                                </td>
                                <td>{it.hsnCode || '—'}</td>
                                <td>{fmtDate(it.requiredDeliveryDate)}</td>
                                <td className="num font-semibold">{qtyFmt(it.orderedQty)} {it.uom}</td>
                                <td className="num">{qtyFmt(it.dispatchedQty)}</td>
                                <td className="num">{qtyFmt(it.invoicedQty)}</td>
                                <td className={`num ${it.pendingDispatchQty > 0 ? 'font-semibold text-[var(--px-warn)]' : ''}`}>
                                  {it.pendingDispatchQty > 0 ? qtyFmt(it.pendingDispatchQty) : '—'}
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
                          {so.items.length > 0 && (
                            <tfoot>
                              <tr className="px-list__total">
                                <td colSpan={4}>Total ({so.itemCount} lines)</td>
                                <td className="num">{qtyFmt(so.orderedQty)}</td>
                                <td className="num">{qtyFmt(so.dispatchedQty)}</td>
                                <td className="num">{qtyFmt(so.invoicedQty)}</td>
                                <td className="num">{qtyFmt(so.pendingDispatchQty)}</td>
                                <td />
                                <td />
                                <td className="num">₹{inr(so.totalAmount)}</td>
                              </tr>
                            </tfoot>
                          )}
                        </table>
                      </div>
                    </>
                  ) : (
                    <div className="px-empty">No Sales Order found for the selected filters.</div>
                  )}
                </div>
              );
            })()}

            {/* 5. PARTY-WISE DELIVERY CHALLAN REGISTER */}
            {rep === 'dc-party-wise' && (
              <div className="px-table-wrap" style={{ maxHeight: '62vh' }}>
                <table className="px-table">
                  <thead>
                    <tr>
                      <th className="px-list__th" onClick={() => toggleSort('customerName')}>Party / Customer {renderSortIcon('customerName')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('challanCount')}>Challans {renderSortIcon('challanCount')}</th>
                      <th className="num">Open / Invoiced</th>
                      <th className="px-list__th num" onClick={() => toggleSort('totalQuantity')}>Total Qty {renderSortIcon('totalQuantity')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('totalTaxable')}>Taxable Value {renderSortIcon('totalTaxable')}</th>
                      <th className="px-list__th" onClick={() => toggleSort('lastDispatchDate')}>Last Dispatch {renderSortIcon('lastDispatchDate')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(sortedRows as unknown as PartyDCSummaryRow[]).map(party => {
                      const key = party.customerId || party.customerName;
                      const isOpen = Boolean(expanded[key]);
                      return (
                        <Fragment key={key}>
                          <tr
                            className="is-link"
                            onClick={() => setExpanded(prev => ({ ...prev, [key]: !isOpen }))}
                            title="Click to view party delivery challans"
                          >
                            <td>
                              <div className="flex items-center gap-1.5">
                                {isOpen ? <ChevronDown className="h-4 w-4 text-[#1a86e8] shrink-0" /> : <ChevronRight className="h-4 w-4 text-[var(--px-muted)] shrink-0" />}
                                <div className="px-item">
                                  <span className="font-semibold text-[var(--px-navy)]">{party.customerName}</span>
                                  <small>
                                    {[party.customerCode, party.customerGstin, party.customerCity].filter(Boolean).join(' · ') || '—'}
                                  </small>
                                </div>
                              </div>
                            </td>
                            <td className="num font-semibold">{party.challanCount}</td>
                            <td className="num">
                              <span className="px-pill px-pill--info mr-1">{party.issuedCount} Open</span>
                              <span className="px-pill px-pill--ok">{party.invoicedCount} Inv</span>
                            </td>
                            <td className="num">{qtyFmt(party.totalQuantity)}</td>
                            <td className="num font-bold text-[var(--px-navy)]">₹{inr(party.totalTaxable)}</td>
                            <td>{fmtDate(party.lastDispatchDate)}</td>
                          </tr>
                          {isOpen && (
                            <tr>
                              <td colSpan={6} style={{ padding: '8px 16px', background: '#f8fafc', whiteSpace: 'normal' }}>
                                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--px-muted)] mb-1.5">
                                  <Truck className="h-3.5 w-3.5 text-[#1a86e8]" />
                                  <span>Dispatches for {party.customerName}</span>
                                </div>
                                <div className="overflow-x-auto">
                                  <table className="w-full text-xs border border-[var(--px-line)] bg-white">
                                    <thead>
                                      <tr className="bg-[#f4f7fb] text-[var(--px-muted)]">
                                        <th className="p-1.5 text-left">Challan No</th>
                                        <th className="p-1.5 text-left">Date</th>
                                        <th className="p-1.5 text-left">SO No</th>
                                        <th className="p-1.5 text-left">Transporter / Vehicle / LR</th>
                                        <th className="p-1.5 text-right">Qty</th>
                                        <th className="p-1.5 text-right">Taxable</th>
                                        <th className="p-1.5 text-left">Status</th>
                                        <th className="p-1.5 text-left">Invoice Ref</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {party.challans.map(ch => (
                                        <tr key={ch.challanId} className="border-t border-[#eef1f5]">
                                          <td className="p-1.5 font-semibold text-[var(--px-navy)]">{ch.number}</td>
                                          <td className="p-1.5">{fmtDate(ch.date)}</td>
                                          <td className="p-1.5">{ch.soNumber || '—'}</td>
                                          <td className="p-1.5">
                                            {[ch.transporterName, ch.vehicleNo, ch.lrNo ? `LR ${ch.lrNo}` : ''].filter(Boolean).join(' · ') || '—'}
                                          </td>
                                          <td className="p-1.5 text-right num">{qtyFmt(ch.totalQuantity)}</td>
                                          <td className="p-1.5 text-right num font-semibold">₹{inr(ch.totalTaxable)}</td>
                                          <td className="p-1.5"><span className={statusPillClass(ch.status)}>{ch.status}</span></td>
                                          <td className="p-1.5">{ch.invoiceNumber || '—'}</td>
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
                        <td colSpan={6} className="px-empty">No delivery challans found for the selected filters.</td>
                      </tr>
                    )}
                  </tbody>
                  {sortedRows.length > 0 && (
                    <tfoot>
                      <tr className="px-list__total">
                        <td>Total ({summary.partyCount} parties)</td>
                        <td className="num">{summary.challanCount}</td>
                        <td className="num">{summary.issuedCount} / {summary.invoicedCount}</td>
                        <td className="num">{qtyFmt(summary.totalQuantity)}</td>
                        <td className="num">₹{inr(summary.totalTaxable)}</td>
                        <td />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}
            {/* 6. SALES RETURN REGISTER */}
            {rep === 'sales-return' && (
              <div className="px-table-wrap" style={{ maxHeight: '62vh' }}>
                <table className="px-table">
                  <thead>
                    <tr>
                      <th className="px-list__th" onClick={() => toggleSort('returnDate')}>Return Date {renderSortIcon('returnDate')}</th>
                      <th className="px-list__th" onClick={() => toggleSort('returnNumber')}>Credit Note No {renderSortIcon('returnNumber')}</th>
                      <th className="px-list__th" onClick={() => toggleSort('customerName')}>Customer {renderSortIcon('customerName')}</th>
                      <th>Associated Docs</th>
                      <th className="px-list__th" onClick={() => toggleSort('reasonLabel')}>Reason {renderSortIcon('reasonLabel')}</th>
                      <th>Products</th>
                      <th className="px-list__th num" onClick={() => toggleSort('quantity')}>Qty {renderSortIcon('quantity')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('taxableAmount')}>Taxable Impact {renderSortIcon('taxableAmount')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('gstAmount')}>GST Reversal {renderSortIcon('gstAmount')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('totalAmount')}>Total Credit {renderSortIcon('totalAmount')}</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(sortedRows as unknown as SalesReturnRow[]).map(r => {
                      const isOpen = Boolean(expanded[r.voucherId]);
                      return (
                        <Fragment key={r.voucherId}>
                          <tr
                            className="is-link"
                            onClick={() => setExpanded(prev => ({ ...prev, [r.voucherId]: !isOpen }))}
                            title="Click to inspect returned products and linked invoice items"
                          >
                            <td>
                              <span className="inline-flex items-center gap-1">
                                {isOpen ? <ChevronDown className="h-3.5 w-3.5 text-[#1a86e8]" /> : <ChevronRight className="h-3.5 w-3.5 text-[var(--px-muted)]" />}
                                {fmtDate(r.returnDate)}
                              </span>
                            </td>
                            <td className="font-semibold text-[var(--px-navy)]">{r.returnNumber}</td>
                            <td>
                              <div className="px-item">
                                <span>{r.customerName}</span>
                                {r.customerGstin && <small>{r.customerGstin}</small>}
                              </div>
                            </td>
                            <td>
                              <div className="px-item">
                                <span>{r.invoiceNumber || '—'}{r.invoiceDate ? ` (${fmtDate(r.invoiceDate)})` : ''}</span>
                                {(r.soNumber || r.dcRef || r.partyNoteNo) && (
                                  <small>
                                    {[r.soNumber, r.dcRef ? `DC: ${r.dcRef}` : '', r.partyNoteNo ? `Cust DN: ${r.partyNoteNo}` : ''].filter(Boolean).join(' · ')}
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
                                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5 text-xs">
                                  <span className="font-bold uppercase tracking-wider text-[var(--px-muted)] text-[11px]">
                                    Linked Invoice Items · {r.invoiceNumber || r.returnNumber}
                                    {r.invoiceTotal > 0 ? ` (Invoice Total: ₹${inr(r.invoiceTotal)})` : ''}
                                  </span>
                                  {r.narration && <span className="text-[var(--px-ink)]">Note: {r.narration}</span>}
                                </div>
                                {r.items.length > 0 ? (
                                  <div className="overflow-x-auto">
                                    <table className="w-full text-xs border border-[var(--px-line)] bg-white">
                                      <thead>
                                        <tr className="bg-[#f4f7fb] text-[var(--px-muted)]">
                                          <th className="p-1.5 text-left">Item</th>
                                          <th className="p-1.5 text-left">HSN</th>
                                          <th className="p-1.5 text-right">Billed Qty</th>
                                          <th className="p-1.5 text-right">Rate</th>
                                          <th className="p-1.5 text-right">Taxable</th>
                                          <th className="p-1.5 text-right">Invoice Line Total</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {r.items.map((it, idx) => (
                                          <tr key={idx} className="border-t border-[#eef1f5]">
                                            <td className="p-1.5">{it.itemName} {it.sku ? `(${it.sku})` : ''}</td>
                                            <td className="p-1.5">{it.hsnCode || '—'}</td>
                                            <td className="p-1.5 text-right num">{qtyFmt(it.billedQty)} {it.uom}</td>
                                            <td className="p-1.5 text-right num">₹{inr(it.unitPrice)}</td>
                                            <td className="p-1.5 text-right num">₹{inr(it.taxableValue)}</td>
                                            <td className="p-1.5 text-right num font-semibold">₹{inr(it.totalAmount)}</td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                ) : (
                                  <div className="text-xs text-[var(--px-muted)]">No item lines recorded on referenced invoice.</div>
                                )}
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                    {!sortedRows.length && (
                      <tr>
                        <td colSpan={11} className="px-empty">No sales returns or credit notes found for the selected filters.</td>
                      </tr>
                    )}
                  </tbody>
                  {sortedRows.length > 0 && (
                    <tfoot>
                      <tr className="px-list__total">
                        <td colSpan={6}>Total ({summary.returnCount} credit notes across {summary.invoiceCount} invoices)</td>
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

            {/* 7. SALES TAX SUMMARY & DETAIL */}
            {rep === 'sales-tax' && (() => {
              const summaryRows = sortedRows as unknown as SalesTaxSummaryRow[];
              const allDetails = data.detailRows || [];
              const visibleDetails = selectedTaxSlabKey
                ? allDetails.filter(d => `${d.supplyType}|${d.gstRate}` === selectedTaxSlabKey)
                : allDetails;

              return (
                <div className="space-y-4">
                  {/* View Toggle + Summary CSV */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="px-seg" role="group" aria-label="Sales tax view mode">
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
                            `sales-tax-summary-${from}_to_${to}`,
                            ['Tax Category', 'Supply Type', 'GST Rate %', 'Invoices', 'Lines', 'Customers', 'HSN Count', 'Total Qty', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Output Tax', 'Gross Value', 'Tax Share %'],
                            summaryRows.map(r => [r.categoryLabel, r.supplyTypeLabel, r.gstRate, r.invoiceCount, r.lineCount, r.customerCount, r.hsnCount, r.totalQuantity, r.taxableValue, r.cgstAmount, r.sgstAmount, r.igstAmount, r.totalTax, r.totalAmount, r.shareOfTaxPct])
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
                              <th className="px-list__th" onClick={() => toggleSort('gstRate')}>Tax Category / Rate {renderSortIcon('gstRate')}</th>
                              <th className="px-list__th" onClick={() => toggleSort('supplyTypeLabel')}>Supply Type {renderSortIcon('supplyTypeLabel')}</th>
                              <th className="px-list__th num" onClick={() => toggleSort('invoiceCount')}>Invoices {renderSortIcon('invoiceCount')}</th>
                              <th className="px-list__th num" onClick={() => toggleSort('lineCount')}>Lines {renderSortIcon('lineCount')}</th>
                              <th className="px-list__th num" onClick={() => toggleSort('taxableValue')}>Taxable Value {renderSortIcon('taxableValue')}</th>
                              <th className="px-list__th num" onClick={() => toggleSort('cgstAmount')}>CGST {renderSortIcon('cgstAmount')}</th>
                              <th className="px-list__th num" onClick={() => toggleSort('sgstAmount')}>SGST {renderSortIcon('sgstAmount')}</th>
                              <th className="px-list__th num" onClick={() => toggleSort('igstAmount')}>IGST {renderSortIcon('igstAmount')}</th>
                              <th className="px-list__th num" onClick={() => toggleSort('totalTax')}>Total Tax {renderSortIcon('totalTax')}</th>
                              <th className="px-list__th num" onClick={() => toggleSort('totalAmount')}>Gross Value {renderSortIcon('totalAmount')}</th>
                              <th className="px-list__th num" onClick={() => toggleSort('shareOfTaxPct')}>Tax Share % {renderSortIcon('shareOfTaxPct')}</th>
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
                                  <td className="num">{r.invoiceCount}</td>
                                  <td className="num">{r.lineCount}</td>
                                  <td className="num">₹{inr(r.taxableValue)}</td>
                                  <td className="num">₹{inr(r.cgstAmount)}</td>
                                  <td className="num">₹{inr(r.sgstAmount)}</td>
                                  <td className="num">₹{inr(r.igstAmount)}</td>
                                  <td className="num font-bold text-[var(--px-navy)]">₹{inr(r.totalTax)}</td>
                                  <td className="num font-semibold">₹{inr(r.totalAmount)}</td>
                                  <td className="num">{r.shareOfTaxPct.toFixed(1)}%</td>
                                </tr>
                              );
                            })}
                            {!summaryRows.length && (
                              <tr>
                                <td colSpan={11} className="px-empty">No sales tax categories found for the selected filters.</td>
                              </tr>
                            )}
                          </tbody>
                          {summaryRows.length > 0 && (
                            <tfoot>
                              <tr className="px-list__total">
                                <td colSpan={2}>Total ({summary.slabCount} categories)</td>
                                <td className="num">{summary.invoiceCount}</td>
                                <td className="num">{summary.lineCount}</td>
                                <td className="num">₹{inr(summary.taxableValue)}</td>
                                <td className="num">₹{inr(summary.cgstAmount)}</td>
                                <td className="num">₹{inr(summary.sgstAmount)}</td>
                                <td className="num">₹{inr(summary.igstAmount)}</td>
                                <td className="num">₹{inr(summary.totalTax)}</td>
                                <td className="num">₹{inr(summary.totalAmount)}</td>
                                <td className="num">100.0%</td>
                              </tr>
                            </tfoot>
                          )}
                        </table>
                      </div>

                      {(summary.creditNoteTax > 0 || summary.tcsAmount > 0) && (
                        <div className="rounded-lg border border-[var(--px-line)] bg-[#f8fafc] px-3.5 py-2 text-xs text-[var(--px-ink)] flex flex-wrap gap-4">
                          {summary.creditNoteTax > 0 && (
                            <span>
                              Posted Credit Note Tax Reversal: <strong>-₹{inr(summary.creditNoteTax)}</strong> (Taxable: ₹{inr(summary.creditNoteTaxable)}) ·{' '}
                              Net Output Tax Payable: <strong className="text-[var(--px-navy)]">₹{inr(summary.netOutputTax)}</strong>
                            </span>
                          )}
                          {summary.tcsAmount > 0 && (
                            <span>TCS Collected u/s 206C: <strong>₹{inr(summary.tcsAmount)}</strong></span>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* B. SALES TAX DETAIL */}
                  {(taxView === 'BOTH' || taxView === 'DETAIL') && (
                    <div className="space-y-2">
                      <h2 className="px-section-title" style={{ margin: 0 }}>
                        B. Sales Tax Detail Register ({visibleDetails.length} entries)
                      </h2>
                      <div className="px-table-wrap" style={{ maxHeight: '56vh' }}>
                        <table className="px-table">
                          <thead>
                            <tr>
                              <th>Date</th>
                              <th>Invoice No</th>
                              <th>Customer</th>
                              <th>Item / HSN</th>
                              <th>Tax Category</th>
                              <th className="num">Qty</th>
                              <th className="num">Taxable</th>
                              <th className="num">CGST</th>
                              <th className="num">SGST</th>
                              <th className="num">IGST</th>
                              <th className="num">Total Tax</th>
                              <th className="num">Total</th>
                              <th>Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {visibleDetails.map(d => (
                              <tr key={d.rowId}>
                                <td>{fmtDate(d.date)}</td>
                                <td className="font-semibold text-[var(--px-navy)]">{d.invoiceNumber}</td>
                                <td>
                                  <div className="px-item">
                                    <span>{d.customerName}</span>
                                    {d.customerGstin && <small>{d.customerGstin}</small>}
                                  </div>
                                </td>
                                <td>
                                  <div className="px-item">
                                    <span>{d.itemName}</span>
                                    {(d.sku || d.hsnCode) && <small>{[d.sku, d.hsnCode ? `HSN ${d.hsnCode}` : ''].filter(Boolean).join(' · ')}</small>}
                                  </div>
                                </td>
                                <td>{d.taxCategory}</td>
                                <td className="num">{qtyFmt(d.quantity)} {d.uom}</td>
                                <td className="num">₹{inr(d.taxableValue)}</td>
                                <td className="num">₹{inr(d.cgstAmount)}</td>
                                <td className="num">₹{inr(d.sgstAmount)}</td>
                                <td className="num">₹{inr(d.igstAmount)}</td>
                                <td className="num font-semibold text-[var(--px-navy)]">₹{inr(d.totalTax)}</td>
                                <td className="num font-semibold">₹{inr(d.totalAmount)}</td>
                                <td><span className={statusPillClass(d.status)}>{d.status}</span></td>
                              </tr>
                            ))}
                            {!visibleDetails.length && (
                              <tr>
                                <td colSpan={13} className="px-empty">No sales tax line entries found for the selected criteria.</td>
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
          </div>
        )}
      </section>
    </div>
  );
}

export default function SalesReportsPage() {
  return (
    <Suspense fallback={<div className="p-4"><TableShimmer rows={8} cols={6} /></div>}>
      <SalesReportsContent />
    </Suspense>
  );
}
