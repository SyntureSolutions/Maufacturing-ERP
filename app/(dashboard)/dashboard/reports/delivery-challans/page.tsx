'use client';

import { Fragment, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  Eye,
  Printer,
  RefreshCcw,
  Search,
  Truck,
  X,
} from 'lucide-react';
import { TableShimmer } from '@/components/workspace/Shimmer';
import OfficialDCReportPrint from '@/components/reports/OfficialDCReportPrint';
import type { CompanyPrintInfo } from '@/components/reports/OfficialSalesReportPrint';
import {
  DC_REASON_LABELS,
  DC_REPORT_TYPES,
  type DCItemWiseRow,
  type DCPartyWiseRow,
  type DCRegisterRow,
  type DCReportType,
} from '@/lib/deliveryChallanReports';

interface FilterOption {
  _id: string;
  name: string;
  code?: string;
  sku?: string;
}

interface ReportResponse {
  type: DCReportType;
  from: string;
  to: string;
  rows: unknown[];
  summary: Record<string, number>;
  filterOptions?: {
    customers: FilterOption[];
    products: FilterOption[];
  };
  company?: CompanyPrintInfo;
  generatedBy?: string;
  error?: string;
}

const VALID_TABS = new Set<DCReportType>(DC_REPORT_TYPES.map(t => t.id));
const resolveTab = (raw: string | null): DCReportType =>
  raw && VALID_TABS.has(raw as DCReportType) ? (raw as DCReportType) : 'dc-register';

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
  if (status === 'INVOICED') return 'px-pill px-pill--ok';
  if (status === 'ISSUED') return 'px-pill px-pill--warn';
  if (status === 'CANCELLED') return 'px-pill px-pill--bad';
  return 'px-pill px-pill--info';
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

function DeliveryChallanReportsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rep = resolveTab(searchParams.get('tab'));

  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [from, setFrom] = useState<string>(() => currentFyStart());
  const [to, setTo] = useState<string>(() => today);
  const [customerId, setCustomerId] = useState('');
  const [productId, setProductId] = useState('');
  const [status, setStatus] = useState('ACTIVE');
  const [reason, setReason] = useState('ALL');
  const [pendingOnly, setPendingOnly] = useState(() => searchParams.get('pendingOnly') === '1');
  const [q, setQ] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  const [data, setData] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [sort, setSort] = useState<{ key: string; desc: boolean } | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewStamp, setPreviewStamp] = useState('');

  const selectTab = (next: DCReportType) => {
    setExpanded({});
    setSort(null);
    setLoading(true);
    router.replace(`/dashboard/reports/delivery-challans?tab=${next}${pendingOnly ? '&pendingOnly=1' : ''}`, {
      scroll: false,
    });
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
      status: pendingOnly ? 'ISSUED' : status,
    });
    if (pendingOnly) sp.set('pendingOnly', '1');
    if (customerId) sp.set('customerId', customerId);
    if (productId) sp.set('productId', productId);
    if (reason !== 'ALL') sp.set('reason', reason);
    if (q.trim()) sp.set('q', q.trim());

    fetch(`/api/reports/delivery-challans?${sp.toString()}`, { cache: 'no-store' })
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
          setError(err instanceof Error ? err.message : 'Unable to load delivery challan report.');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [rep, from, to, customerId, productId, status, reason, pendingOnly, q, reloadTick]);

  const activeMeta = DC_REPORT_TYPES.find(t => t.id === rep) || DC_REPORT_TYPES[0];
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

    if (rep === 'dc-register') {
      const rows = sortedRows as unknown as DCRegisterRow[];
      downloadCsv(
        `delivery-challan-register-${stamp}`,
        ['Date', 'Challan No', 'SO No', 'Reason', 'Customer', 'GSTIN', 'Items', 'Transporter', 'Vehicle No', 'LR No', 'Qty', 'Taxable Value', 'COGS Value', 'Status', 'Days Pending', 'Invoice No'],
        rows.map(r => [r.date, r.number, r.soNumber, r.reasonLabel, r.customerName, r.customerGstin, r.itemsSummary, r.transporterName, r.vehicleNo, r.lrNo, r.totalQuantity, r.totalTaxable, r.cogsValue, r.status, r.daysPending, r.invoiceNumber])
      );
    } else if (rep === 'item-wise') {
      const rows = sortedRows as unknown as DCItemWiseRow[];
      downloadCsv(
        `item-wise-dc-register-${stamp}`,
        ['SKU', 'Item Name', 'HSN', 'UOM', 'Total Challans', 'Pending Challans', 'Parties', 'Total Qty', 'Pending Qty', 'Invoiced Qty', 'Avg Rate', 'Pending Taxable', 'Invoiced Taxable', 'Total Taxable', 'Last Dispatch'],
        rows.map(r => [r.sku, r.itemName, r.hsnCode, r.uom, r.challanCount, r.pendingChallanCount, r.partyCount, r.totalQuantity, r.pendingQuantity, r.invoicedQuantity, r.avgRate, r.pendingTaxable, r.invoicedTaxable, r.totalTaxable, r.lastDispatchDate])
      );
    } else {
      const rows = sortedRows as unknown as DCPartyWiseRow[];
      const flat: (string | number)[][] = [];
      for (const party of rows) {
        for (const ch of party.challans) {
          flat.push([party.customerName, party.customerCode, party.customerGstin, ch.number, ch.date, ch.soNumber, ch.reasonLabel, ch.transporterName, ch.vehicleNo, ch.lrNo, ch.totalQuantity, ch.totalTaxable, ch.status, ch.daysPending, ch.invoiceNumber]);
        }
      }
      downloadCsv(
        `party-wise-dc-register-${stamp}`,
        ['Customer', 'Code', 'GSTIN', 'Challan No', 'Date', 'SO No', 'Reason', 'Transporter', 'Vehicle No', 'LR No', 'Qty', 'Taxable Value', 'Status', 'Days Pending', 'Invoice No'],
        flat
      );
    }
  };

  const activeCustomerLabel = customerId ? customers.find(c => c._id === customerId)?.name : undefined;
  const activeProductLabel = productId ? products.find(p => p._id === productId)?.name : undefined;
  const activeReasonLabel = reason !== 'ALL' ? DC_REASON_LABELS[reason] || reason : undefined;
  const statusLabels: Record<string, string> = {
    ACTIVE: 'Active (Excl. Cancelled)',
    ISSUED: 'Pending Invoice (Issued)',
    INVOICED: 'Converted to Invoice',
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
        <OfficialDCReportPrint
          reportType={rep}
          reportTitle={activeMeta.label}
          from={from}
          to={to}
          statusLabel={statusLabels[status] || status}
          pendingOnly={pendingOnly}
          customerLabel={activeCustomerLabel}
          productLabel={activeProductLabel}
          reasonLabel={activeReasonLabel}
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
                <OfficialDCReportPrint
                  preview
                  reportType={rep}
                  reportTitle={activeMeta.label}
                  from={from}
                  to={to}
                  statusLabel={statusLabels[status] || status}
                  pendingOnly={pendingOnly}
                  customerLabel={activeCustomerLabel}
                  productLabel={activeProductLabel}
                  reasonLabel={activeReasonLabel}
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
            <div className="px-doc__kind">Dispatch &amp; Unbilled Goods Tracking</div>
            <h1 className="px-doc__no flex items-center gap-2">
              <Truck className="h-5 w-5 text-[#1a86e8] shrink-0" />
              <span>Delivery Challan Reports</span>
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
        <div className="px-tabs no-print" role="tablist" aria-label="Delivery challan report types">
          {DC_REPORT_TYPES.map(t => (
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
          <div className="flex flex-wrap items-center justify-between gap-2">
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

            <button
              type="button"
              onClick={() => setPendingOnly(p => !p)}
              aria-pressed={pendingOnly}
              className={`px-chip ${pendingOnly ? 'is-on' : ''}`}
              style={{ paddingLeft: 10 }}
            >
              <Clock className="h-3.5 w-3.5 text-[#b26a00]" />
              <span>Pending Invoice Only (Uninvoiced)</span>
            </button>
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

            <select
              className="px-input"
              style={{ width: 'auto', minWidth: 145 }}
              aria-label="Filter by dispatch reason"
              value={reason}
              onChange={e => setReason(e.target.value)}
            >
              <option value="ALL">All Reasons</option>
              <option value="SUPPLY">Supply</option>
              <option value="JOB_WORK">Job Work</option>
              <option value="SALE_ON_APPROVAL">Sale on Approval</option>
              <option value="OTHER">Other</option>
            </select>

            {!pendingOnly && (
              <select
                className="px-input"
                style={{ width: 'auto', minWidth: 155 }}
                aria-label="Filter by challan status"
                value={status}
                onChange={e => setStatus(e.target.value)}
              >
                <option value="ACTIVE">Active (Excl. Cancelled)</option>
                <option value="ISSUED">Pending Invoice (Issued)</option>
                <option value="INVOICED">Converted to Invoice</option>
                <option value="CANCELLED">Cancelled</option>
                <option value="ALL">All Statuses</option>
              </select>
            )}

            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--px-muted)]" />
              <input
                className="px-input"
                style={{ paddingLeft: 30 }}
                placeholder="Search DC, SO, invoice, vehicle, LR, party, item…"
                aria-label="Search delivery challans"
                value={q}
                onChange={e => setQ(e.target.value)}
              />
            </div>

            {(customerId || productId || q || reason !== 'ALL' || status !== 'ACTIVE' || pendingOnly) && (
              <button
                type="button"
                className="px-btn"
                onClick={() => {
                  setCustomerId('');
                  setProductId('');
                  setReason('ALL');
                  setStatus('ACTIVE');
                  setPendingOnly(false);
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
          {rep === 'item-wise' ? (
            <div className="px-tiles">
              <div className="px-tile">
                <div className="px-tile__label">Distinct Items</div>
                <div className="px-tile__value">{summary.itemCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Total Qty Dispatched</div>
                <div className="px-tile__value">{qtyFmt(summary.totalQuantity)}</div>
              </div>
              <div className="px-tile px-tile--warn">
                <div className="px-tile__label">Pending Invoice Qty</div>
                <div className="px-tile__value">{qtyFmt(summary.pendingQuantity)}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Total Dispatched Value</div>
                <div className="px-tile__value">₹{inr(summary.totalTaxable)}</div>
              </div>
              <div className="px-tile px-tile--warn">
                <div className="px-tile__label">Pending Invoice Value</div>
                <div className="px-tile__value">₹{inr(summary.pendingTaxable)}</div>
              </div>
            </div>
          ) : rep === 'party-wise' ? (
            <div className="px-tiles">
              <div className="px-tile">
                <div className="px-tile__label">Parties Dispatched</div>
                <div className="px-tile__value">{summary.partyCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Total Challans</div>
                <div className="px-tile__value">{summary.challanCount ?? 0}</div>
              </div>
              <div className="px-tile px-tile--warn">
                <div className="px-tile__label">Pending / Invoiced</div>
                <div className="px-tile__value">
                  {summary.pendingCount ?? 0} / {summary.invoicedCount ?? 0}
                </div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Total Dispatched Value</div>
                <div className="px-tile__value">₹{inr(summary.totalTaxable)}</div>
              </div>
              <div className="px-tile px-tile--warn">
                <div className="px-tile__label">Pending Invoice Value</div>
                <div className="px-tile__value">₹{inr(summary.pendingTaxable)}</div>
              </div>
            </div>
          ) : (
            <div className="px-tiles">
              <div className="px-tile">
                <div className="px-tile__label">Total Challans</div>
                <div className="px-tile__value">{summary.challanCount ?? 0}</div>
              </div>
              <div className="px-tile px-tile--warn">
                <div className="px-tile__label">Pending Invoice (Open)</div>
                <div className="px-tile__value">{summary.pendingCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Converted to Invoice</div>
                <div className="px-tile__value">{summary.invoicedCount ?? 0}</div>
              </div>
              <div className="px-tile">
                <div className="px-tile__label">Total Dispatched Value</div>
                <div className="px-tile__value">₹{inr(summary.totalTaxable)}</div>
              </div>
              <div className="px-tile px-tile--warn">
                <div className="px-tile__label">Pending Invoice Value</div>
                <div className="px-tile__value">₹{inr(summary.pendingTaxable)}</div>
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
            {/* 1. DELIVERY CHALLAN REGISTER */}
            {rep === 'dc-register' && (
              <div className="px-table-wrap" style={{ maxHeight: '62vh' }}>
                <table className="px-table">
                  <thead>
                    <tr>
                      <th className="px-list__th" onClick={() => toggleSort('date')}>Date {renderSortIcon('date')}</th>
                      <th className="px-list__th" onClick={() => toggleSort('number')}>Challan No {renderSortIcon('number')}</th>
                      <th className="px-list__th" onClick={() => toggleSort('customerName')}>Customer {renderSortIcon('customerName')}</th>
                      <th>Reason / SO</th>
                      <th>Items Dispatched</th>
                      <th>Transport / Vehicle / LR</th>
                      <th className="px-list__th num" onClick={() => toggleSort('totalQuantity')}>Qty {renderSortIcon('totalQuantity')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('totalTaxable')}>Taxable Value {renderSortIcon('totalTaxable')}</th>
                      <th className="px-list__th" onClick={() => toggleSort('status')}>Invoice Status {renderSortIcon('status')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(sortedRows as unknown as DCRegisterRow[]).map(r => {
                      const isOpen = Boolean(expanded[r.challanId]);
                      return (
                        <Fragment key={r.challanId}>
                          <tr
                            className="is-link"
                            onClick={() => setExpanded(prev => ({ ...prev, [r.challanId]: !isOpen }))}
                            title="Click to inspect dispatched items"
                          >
                            <td>
                              <span className="inline-flex items-center gap-1">
                                {isOpen ? <ChevronDown className="h-3.5 w-3.5 text-[#1a86e8]" /> : <ChevronRight className="h-3.5 w-3.5 text-[var(--px-muted)]" />}
                                {fmtDate(r.date)}
                              </span>
                            </td>
                            <td className="font-semibold text-[var(--px-navy)]">{r.number}</td>
                            <td>
                              <div className="px-item">
                                <span>{r.customerName}</span>
                                {r.customerGstin && <small>{r.customerGstin}</small>}
                              </div>
                            </td>
                            <td>
                              <div className="px-item">
                                <span>{r.soNumber || '—'}</span>
                                <small>{r.reasonLabel}</small>
                              </div>
                            </td>
                            <td style={{ maxWidth: 250 }} title={r.itemsSummary}>{r.itemsSummary}</td>
                            <td>
                              {[r.transporterName, r.vehicleNo, r.lrNo ? `LR ${r.lrNo}` : ''].filter(Boolean).join(' · ') || '—'}
                            </td>
                            <td className="num">{qtyFmt(r.totalQuantity)}</td>
                            <td className="num font-semibold">₹{inr(r.totalTaxable)}</td>
                            <td>
                              <div className="px-item">
                                <span className={statusPillClass(r.status)}>
                                  {r.pendingInvoice ? 'PENDING INV' : r.status}
                                </span>
                                <small>
                                  {r.pendingInvoice
                                    ? `${r.daysPending} days without invoice`
                                    : r.invoiceNumber || ''}
                                </small>
                              </div>
                            </td>
                          </tr>
                          {isOpen && (
                            <tr>
                              <td colSpan={9} style={{ padding: '8px 16px', background: '#f8fafc', whiteSpace: 'normal' }}>
                                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--px-muted)] mb-1.5">
                                  Dispatched Items · {r.number}
                                  {r.cogsValue > 0 ? ` · COGS: ₹${inr(r.cogsValue)}` : ''}
                                </div>
                                <div className="overflow-x-auto">
                                  <table className="w-full text-xs border border-[var(--px-line)] bg-white">
                                    <thead>
                                      <tr className="bg-[#f4f7fb] text-[var(--px-muted)]">
                                        <th className="p-1.5 text-left">Item</th>
                                        <th className="p-1.5 text-left">HSN</th>
                                        <th className="p-1.5 text-right">Qty</th>
                                        <th className="p-1.5 text-right">Rate</th>
                                        <th className="p-1.5 text-right">Taxable Value</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {r.items.map((it, idx) => (
                                        <tr key={idx} className="border-t border-[#eef1f5]">
                                          <td className="p-1.5">{it.itemName} {it.sku ? `(${it.sku})` : ''}</td>
                                          <td className="p-1.5">{it.hsnCode || '—'}</td>
                                          <td className="p-1.5 text-right num">{qtyFmt(it.quantity)} {it.uom}</td>
                                          <td className="p-1.5 text-right num">₹{inr(it.unitPrice)}</td>
                                          <td className="p-1.5 text-right num font-semibold">₹{inr(it.taxableValue)}</td>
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
                        <td colSpan={9} className="px-empty">No delivery challans matched the selected filters.</td>
                      </tr>
                    )}
                  </tbody>
                  {sortedRows.length > 0 && (
                    <tfoot>
                      <tr className="px-list__total">
                        <td colSpan={6}>Total ({summary.challanCount} challans · {summary.pendingCount} pending invoice)</td>
                        <td className="num">{qtyFmt(summary.totalQuantity)}</td>
                        <td className="num">₹{inr(summary.totalTaxable)}</td>
                        <td>Pending: ₹{inr(summary.pendingTaxable)}</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}

            {/* 2. ITEM-WISE DELIVERY CHALLAN REGISTER */}
            {rep === 'item-wise' && (
              <div className="px-table-wrap" style={{ maxHeight: '62vh' }}>
                <table className="px-table">
                  <thead>
                    <tr>
                      <th className="px-list__th" onClick={() => toggleSort('itemName')}>Item / Product {renderSortIcon('itemName')}</th>
                      <th>HSN</th>
                      <th className="px-list__th num" onClick={() => toggleSort('challanCount')}>Challans {renderSortIcon('challanCount')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('partyCount')}>Parties {renderSortIcon('partyCount')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('totalQuantity')}>Total Qty {renderSortIcon('totalQuantity')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('pendingQuantity')}>Pending Inv Qty {renderSortIcon('pendingQuantity')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('invoicedQuantity')}>Invoiced Qty {renderSortIcon('invoicedQuantity')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('avgRate')}>Avg Rate {renderSortIcon('avgRate')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('pendingTaxable')}>Pending Value {renderSortIcon('pendingTaxable')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('totalTaxable')}>Total Taxable {renderSortIcon('totalTaxable')}</th>
                      <th className="px-list__th" onClick={() => toggleSort('lastDispatchDate')}>Last Dispatch {renderSortIcon('lastDispatchDate')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(sortedRows as unknown as DCItemWiseRow[]).map(r => (
                      <tr key={r.key}>
                        <td>
                          <div className="px-item">
                            <span className="font-semibold text-[var(--px-navy)]">{r.itemName}</span>
                            {r.sku && <small>{r.sku}</small>}
                          </div>
                        </td>
                        <td>{r.hsnCode || '—'}</td>
                        <td className="num">
                          {r.challanCount}
                          {r.pendingChallanCount > 0 && (
                            <div className="text-[10.5px] text-[var(--px-warn)]">{r.pendingChallanCount} pend</div>
                          )}
                        </td>
                        <td className="num">{r.partyCount}</td>
                        <td className="num font-semibold">{qtyFmt(r.totalQuantity)} {r.uom}</td>
                        <td className="num font-semibold text-[var(--px-warn)]">{qtyFmt(r.pendingQuantity)} {r.uom}</td>
                        <td className="num text-[var(--px-ok)]">{qtyFmt(r.invoicedQuantity)} {r.uom}</td>
                        <td className="num">₹{inr(r.avgRate)}</td>
                        <td className="num font-semibold text-[var(--px-warn)]">₹{inr(r.pendingTaxable)}</td>
                        <td className="num font-bold text-[var(--px-navy)]">₹{inr(r.totalTaxable)}</td>
                        <td>{fmtDate(r.lastDispatchDate)}</td>
                      </tr>
                    ))}
                    {!sortedRows.length && (
                      <tr>
                        <td colSpan={11} className="px-empty">No dispatched items matched the selected filters.</td>
                      </tr>
                    )}
                  </tbody>
                  {sortedRows.length > 0 && (
                    <tfoot>
                      <tr className="px-list__total">
                        <td colSpan={4}>Total ({summary.itemCount} items)</td>
                        <td className="num">{qtyFmt(summary.totalQuantity)}</td>
                        <td className="num">{qtyFmt(summary.pendingQuantity)}</td>
                        <td className="num">{qtyFmt(summary.invoicedQuantity)}</td>
                        <td className="num">—</td>
                        <td className="num">₹{inr(summary.pendingTaxable)}</td>
                        <td className="num">₹{inr(summary.totalTaxable)}</td>
                        <td />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}

            {/* 3. PARTY-WISE DELIVERY CHALLAN REGISTER */}
            {rep === 'party-wise' && (
              <div className="px-table-wrap" style={{ maxHeight: '62vh' }}>
                <table className="px-table">
                  <thead>
                    <tr>
                      <th className="px-list__th" onClick={() => toggleSort('customerName')}>Party / Customer {renderSortIcon('customerName')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('challanCount')}>Challans {renderSortIcon('challanCount')}</th>
                      <th className="num">Pending / Invoiced</th>
                      <th className="px-list__th num" onClick={() => toggleSort('totalQuantity')}>Total Qty {renderSortIcon('totalQuantity')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('pendingTaxable')}>Pending Inv Value {renderSortIcon('pendingTaxable')}</th>
                      <th className="px-list__th num" onClick={() => toggleSort('totalTaxable')}>Total Taxable {renderSortIcon('totalTaxable')}</th>
                      <th className="px-list__th" onClick={() => toggleSort('lastDispatchDate')}>Last Dispatch {renderSortIcon('lastDispatchDate')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(sortedRows as unknown as DCPartyWiseRow[]).map(party => {
                      const key = party.customerId || party.customerName;
                      const isOpen = Boolean(expanded[key]);
                      return (
                        <Fragment key={key}>
                          <tr
                            className="is-link"
                            onClick={() => setExpanded(prev => ({ ...prev, [key]: !isOpen }))}
                            title="Click to inspect party delivery challans"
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
                              <span className="px-pill px-pill--warn mr-1">{party.pendingCount} Pend</span>
                              <span className="px-pill px-pill--ok">{party.invoicedCount} Inv</span>
                            </td>
                            <td className="num">{qtyFmt(party.totalQuantity)}</td>
                            <td className="num font-semibold text-[var(--px-warn)]">₹{inr(party.pendingTaxable)}</td>
                            <td className="num font-bold text-[var(--px-navy)]">₹{inr(party.totalTaxable)}</td>
                            <td>{fmtDate(party.lastDispatchDate)}</td>
                          </tr>
                          {isOpen && (
                            <tr>
                              <td colSpan={7} style={{ padding: '8px 16px', background: '#f8fafc', whiteSpace: 'normal' }}>
                                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--px-muted)] mb-1.5">
                                  <Truck className="h-3.5 w-3.5 text-[#1a86e8]" />
                                  <span>Delivery Challans for {party.customerName}</span>
                                </div>
                                <div className="overflow-x-auto">
                                  <table className="w-full text-xs border border-[var(--px-line)] bg-white">
                                    <thead>
                                      <tr className="bg-[#f4f7fb] text-[var(--px-muted)]">
                                        <th className="p-1.5 text-left">Challan No</th>
                                        <th className="p-1.5 text-left">Date</th>
                                        <th className="p-1.5 text-left">SO / Reason</th>
                                        <th className="p-1.5 text-left">Transport / Vehicle / LR</th>
                                        <th className="p-1.5 text-right">Qty</th>
                                        <th className="p-1.5 text-right">Taxable</th>
                                        <th className="p-1.5 text-left">Status / Invoice Ref</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {party.challans.map(ch => (
                                        <tr key={ch.challanId} className="border-t border-[#eef1f5]">
                                          <td className="p-1.5 font-semibold text-[var(--px-navy)]">{ch.number}</td>
                                          <td className="p-1.5">{fmtDate(ch.date)}</td>
                                          <td className="p-1.5">{[ch.soNumber, ch.reasonLabel].filter(Boolean).join(' · ') || '—'}</td>
                                          <td className="p-1.5">
                                            {[ch.transporterName, ch.vehicleNo, ch.lrNo ? `LR ${ch.lrNo}` : ''].filter(Boolean).join(' · ') || '—'}
                                          </td>
                                          <td className="p-1.5 text-right num">{qtyFmt(ch.totalQuantity)}</td>
                                          <td className="p-1.5 text-right num font-semibold">₹{inr(ch.totalTaxable)}</td>
                                          <td className="p-1.5">
                                            <span className={`${statusPillClass(ch.status)} mr-1.5`}>
                                              {ch.pendingInvoice ? 'PENDING INV' : ch.status}
                                            </span>
                                            {ch.pendingInvoice ? `${ch.daysPending}d open` : ch.invoiceNumber}
                                          </td>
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
                        <td colSpan={7} className="px-empty">No delivery challans matched the selected filters.</td>
                      </tr>
                    )}
                  </tbody>
                  {sortedRows.length > 0 && (
                    <tfoot>
                      <tr className="px-list__total">
                        <td>Total ({summary.partyCount} parties)</td>
                        <td className="num">{summary.challanCount}</td>
                        <td className="num">{summary.pendingCount} / {summary.invoicedCount}</td>
                        <td className="num">{qtyFmt(summary.totalQuantity)}</td>
                        <td className="num">₹{inr(summary.pendingTaxable)}</td>
                        <td className="num">₹{inr(summary.totalTaxable)}</td>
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

export default function DeliveryChallanReportsPage() {
  return (
    <Suspense fallback={<div className="p-4"><TableShimmer rows={8} cols={6} /></div>}>
      <DeliveryChallanReportsContent />
    </Suspense>
  );
}
