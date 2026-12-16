'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  RadialBar,
  RadialBarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Boxes,
  CheckCircle2,
  Clock,
  DollarSign,
  Factory,
  Gauge,
  RefreshCcw,
  ShieldCheck,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  Truck,
  Users,
} from 'lucide-react';

type RangeKey = '30d' | '90d' | '6m' | '12m' | 'all';
type ModuleTab = 'ALL' | 'SALES' | 'PRODUCTION' | 'INVENTORY' | 'QUALITY_HR' | 'FINANCE';

interface AnalyticsPayload {
  generatedAt: string;
  range: RangeKey;
  canViewFinance: boolean;
  kpis: {
    revenue: number | null;
    revenueChangePct: number | null;
    procurementSpend: number | null;
    openPOsCount: number;
    openIndentsCount: number;
    pendingSOsCount: number;
    activeWorkOrders: number;
    firstPassYield: number | null;
    overallOEE: number | null;
    stockValue: number | null;
    activeItemsCount: number;
    lowStockCount: number;
    qcPassRate: number | null;
    openNCRs: number;
    receivables: number | null;
    payables: number | null;
    activeWorkers: number;
    quoteWinRate: number | null;
  };
  charts: {
    revenueVsSpend: { month: string; label: string; revenue: number; procurement: number; netSpread: number; invoiceCount: number; poCount: number }[];
    salesFunnel: { stage: string; count: number }[];
    soStatusCounts: { status: string; name: string; count: number }[];
    quotationStages: { name: string; count: number }[];
    topCustomers: { name: string; value: number; count: number }[];
    topSuppliers: { name: string; value: number; count: number }[];
    ageingBuckets: { bucket: string; receivables: number; payables: number }[];
    woStatusBreakdown: { status: string; name: string; count: number }[];
    productionTrend: { month: string; label: string; planned: number; approved: number; scrap: number }[];
    oeeMetrics: {
      runsCount: number;
      overallOEE: number | null;
      availability: number | null;
      performance: number | null;
      quality: number | null;
      downtimeBreakdown: { category: string; minutes: number }[];
    };
    stockHealth: { status: string; name: string; count: number }[];
    inventoryByType: { type: string; items: number; onHand: number; value: number }[];
    poStatusBreakdown: { status: string; name: string; count: number }[];
    qualityByType: { type: string; passed: number; failed: number; pending: number }[];
    ncrSummary: { totalOpen: number; critical: number; major: number; minor: number };
    workforceByDept: { department: string; count: number }[];
    attendanceSummary: { status: string; count: number }[];
    totalOvertimeHours: number;
  };
}

const PALETTE = ['#1a86e8', '#f56a0a', '#12805c', '#16243f', '#7c3aed', '#d97706', '#0891b2', '#c53030'];

const STATUS_COLORS: Record<string, string> = {
  OK: '#12805c',
  BELOW_REORDER: '#d97706',
  ALL_RESERVED: '#1a86e8',
  NOT_RELEASED: '#7c3aed',
  OUT: '#c53030',
  PLANNED: '#1a86e8',
  IN_PROGRESS: '#f56a0a',
  COMPLETED: '#12805c',
  ON_HOLD: '#d97706',
  CANCELLED: '#94a3b8',
  Present: '#12805c',
  'Half Day': '#d97706',
  Leave: '#1a86e8',
  Absent: '#c53030',
};

const inr = (n: number | null | undefined) => {
  if (n === null || n === undefined) return '—';
  const abs = Math.abs(n);
  if (abs >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
  if (abs >= 1e5) return `₹${(n / 1e5).toFixed(2)} L`;
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
};

const inrFull = (n: number) => `₹${Math.round(n || 0).toLocaleString('en-IN')}`;

const RANGES: { key: RangeKey; label: string }[] = [
  { key: '30d', label: '30 Days' },
  { key: '90d', label: '90 Days' },
  { key: '6m', label: '6 Months' },
  { key: '12m', label: '12 Months' },
  { key: 'all', label: 'All Time' },
];

const TABS: { key: ModuleTab; label: string }[] = [
  { key: 'ALL', label: 'All Modules' },
  { key: 'SALES', label: 'Sales & CRM' },
  { key: 'PRODUCTION', label: 'Production & OEE' },
  { key: 'INVENTORY', label: 'Inventory & Supply' },
  { key: 'QUALITY_HR', label: 'Quality & People' },
  { key: 'FINANCE', label: 'Finance & Ageing' },
];

function ChartCard({
  title,
  subtitle,
  href,
  linkLabel = 'Open',
  badge,
  className = '',
  children,
}: {
  title: string;
  subtitle?: string;
  href?: string;
  linkLabel?: string;
  badge?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`flex flex-col rounded-xl border border-[var(--px-line)] bg-white p-4 shadow-xs transition-shadow hover:shadow-sm ${className}`}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[14px] font-bold text-[var(--px-navy)] leading-tight">{title}</h3>
          {subtitle && <p className="mt-0.5 text-[11.5px] text-[var(--px-muted)]">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {badge}
          {href && (
            <Link
              href={href}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--px-line)] bg-[#f8fafc] px-2 py-1 text-[11px] font-semibold text-[var(--px-blue-dark)] hover:border-[var(--px-blue)] hover:bg-[var(--px-blue-soft)]"
            >
              {linkLabel}
              <ArrowUpRight className="h-3 w-3" />
            </Link>
          )}
        </div>
      </div>
      <div className="flex-1 min-h-[230px] w-full">{children}</div>
    </div>
  );
}

function EmptyChart({ message, href, actionLabel }: { message: string; href?: string; actionLabel?: string }) {
  return (
    <div className="flex h-[230px] flex-col items-center justify-center rounded-lg border border-dashed border-[var(--px-line)] bg-[#fafbfd] px-4 text-center">
      <BarChart3 className="mb-2 h-7 w-7 text-[#b0bac9]" />
      <p className="text-[12.5px] font-medium text-[var(--px-muted)]">{message}</p>
      {href && actionLabel && (
        <Link href={href} className="mt-2 text-[12px] font-semibold text-[var(--px-blue)] hover:underline">
          {actionLabel} →
        </Link>
      )}
    </div>
  );
}

interface TooltipEntry {
  name?: string;
  value?: number | string;
  color?: string;
  fill?: string;
}

function CurrencyTooltip({
  active,
  payload,
  label,
  isCurrency = true,
}: {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: string;
  isCurrency?: boolean;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-[var(--px-line)] bg-white/95 px-3 py-2 text-[12px] shadow-md backdrop-blur-xs">
      {label && <div className="mb-1 font-bold text-[var(--px-navy)]">{label}</div>}
      {payload.map((entry, i) => (
        <div key={i} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-[var(--px-muted)]">
            <span className="h-2 w-2 rounded-full" style={{ background: entry.color || entry.fill }} />
            {entry.name}
          </span>
          <span className="font-semibold text-[var(--px-ink)] tabular-nums">
            {isCurrency && typeof entry.value === 'number' ? inrFull(entry.value) : Number(entry.value).toLocaleString('en-IN')}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function PlatformAnalytics({ showHeader = true }: { showHeader?: boolean }) {
  const [range, setRange] = useState<RangeKey>('6m');
  const [tab, setTab] = useState<ModuleTab>('ALL');
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const loadAnalytics = useCallback(async (selectedRange: RangeKey) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/dashboard/analytics?range=${selectedRange}`, { cache: 'no-store' });
      const text = await res.text();
      let json: any = null;
      try {
        json = JSON.parse(text);
      } catch {
        throw new Error(`Server returned HTTP ${res.status} (non-JSON response). If you just added or updated routes, restart the dev server.`);
      }
      if (!res.ok) throw new Error(json?.error || `Failed to load analytics (HTTP ${res.status})`);
      setData(json);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Unable to fetch analytics data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAnalytics(range);
  }, [range, loadAnalytics]);

  const showSection = (section: ModuleTab) => tab === 'ALL' || tab === section;

  const oeeRadialData = useMemo(() => {
    if (!data?.charts.oeeMetrics) return [];
    const { availability, performance, quality } = data.charts.oeeMetrics;
    return [
      { name: 'Quality', value: quality ?? 0, fill: '#12805c' },
      { name: 'Performance', value: performance ?? 0, fill: '#f56a0a' },
      { name: 'Availability', value: availability ?? 0, fill: '#1a86e8' },
    ];
  }, [data]);

  if (loading && !data) {
    return (
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="h-8 w-56 animate-pulse rounded-lg bg-slate-200" />
          <div className="h-8 w-72 animate-pulse rounded-lg bg-slate-200" />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl border border-[var(--px-line)] bg-white p-4" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-72 animate-pulse rounded-xl border border-[var(--px-line)] bg-white p-4" />
          ))}
        </div>
      </section>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-red-800">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-5 w-5" />
            <span>Failed to load platform analytics: {error}</span>
          </div>
          <button
            type="button"
            onClick={() => loadAnalytics(range)}
            className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const { kpis, charts, canViewFinance } = data;

  const kpiCards = [
    canViewFinance
      ? {
        label: 'Sales Revenue',
        value: inr(kpis.revenue),
        sub:
          kpis.revenueChangePct !== null
            ? `${kpis.revenueChangePct >= 0 ? '+' : ''}${kpis.revenueChangePct}% vs prev`
            : `${charts.salesFunnel[3]?.count ?? 0} tax invoices`,
        trendUp: (kpis.revenueChangePct ?? 0) >= 0,
        icon: DollarSign,
        accent: 'text-[#12805c] bg-emerald-50',
        href: '/dashboard/dispatch?tab=INV',
      }
      : {
        label: 'Tax Invoices',
        value: String(charts.salesFunnel[3]?.count ?? 0),
        sub: `${kpis.pendingSOsCount} pending sales orders`,
        trendUp: true,
        icon: ShoppingCart,
        accent: 'text-[#1a86e8] bg-blue-50',
        href: '/dashboard/dispatch?tab=INV',
      },
    {
      label: 'Pending Sales Orders',
      value: String(kpis.pendingSOsCount),
      sub: kpis.quoteWinRate !== null ? `${kpis.quoteWinRate}% quote win rate` : `${charts.salesFunnel[1]?.count ?? 0} quotations`,
      trendUp: true,
      icon: Truck,
      accent: 'text-[#1a86e8] bg-blue-50',
      href: '/dashboard/order-desk',
    },
    {
      label: 'Active Work Orders',
      value: String(kpis.activeWorkOrders),
      sub: kpis.firstPassYield !== null ? `${kpis.firstPassYield}% first-pass yield` : 'Production floor',
      trendUp: (kpis.firstPassYield ?? 100) >= 90,
      icon: Factory,
      accent: 'text-[#f56a0a] bg-orange-50',
      href: '/dashboard/production',
    },
    {
      label: 'Overall OEE',
      value: kpis.overallOEE !== null ? `${kpis.overallOEE}%` : '—',
      sub: `${charts.oeeMetrics.runsCount} shift runs logged`,
      trendUp: (kpis.overallOEE ?? 0) >= 75,
      icon: Gauge,
      accent: 'text-violet-700 bg-violet-50',
      href: '/dashboard/oee',
    },
    {
      label: 'Inventory & Reorder',
      value: canViewFinance && kpis.stockValue !== null ? inr(kpis.stockValue) : `${kpis.activeItemsCount} SKUs`,
      sub: `${kpis.lowStockCount} below reorder / alert`,
      trendUp: kpis.lowStockCount === 0,
      icon: Boxes,
      accent: kpis.lowStockCount > 0 ? 'text-amber-700 bg-amber-50' : 'text-[#12805c] bg-emerald-50',
      href: '/dashboard/inventory',
    },
    {
      label: 'Quality & NCRs',
      value: kpis.qcPassRate !== null ? `${kpis.qcPassRate}%` : '—',
      sub: `${kpis.openNCRs} open NCR${kpis.openNCRs === 1 ? '' : 's'}`,
      trendUp: kpis.openNCRs === 0,
      icon: ShieldCheck,
      accent: kpis.openNCRs > 0 ? 'text-red-700 bg-red-50' : 'text-[#12805c] bg-emerald-50',
      href: '/dashboard/quality',
    },
  ];

  const hasRevenueSeries = charts.revenueVsSpend.some(d => d.revenue > 0 || d.procurement > 0);
  const hasProdTrend = charts.productionTrend.some(d => d.planned > 0 || d.approved > 0 || d.scrap > 0);
  const hasQualityChecks = charts.qualityByType.some(d => d.passed > 0 || d.failed > 0 || d.pending > 0);
  const hasAgeing = charts.ageingBuckets.some(d => d.receivables > 0 || d.payables > 0);

  return (
    <section className="space-y-4">
      {/* Toolbar: Header + Module Filter + Time Range + Refresh */}
      <div className="flex flex-col gap-3 rounded-xl border border-[var(--px-line)] bg-white p-3.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {showHeader ? (
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--px-navy)] text-white">
                <Activity className="h-5 w-5 text-[var(--px-orange)]" />
              </div>
              <div>
                <h2 className="text-[16px] font-bold text-[var(--px-navy)] leading-tight">Platform Analytics &amp; Intelligence</h2>
                <p className="text-[11.5px] text-[var(--px-muted)]">
                  Live database metrics across Sales, Production, Inventory, Quality, Finance &amp; People
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-[12px] font-semibold text-[var(--px-muted)]">
              <Activity className="h-4 w-4 text-[var(--px-blue)]" />
              <span>Live Analytics Overview</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-[var(--px-line)] bg-[#f8fafc] p-0.5">
              {RANGES.map(r => (
                <button
                  key={r.key}
                  type="button"
                  onClick={() => setRange(r.key)}
                  className={`rounded-md px-2.5 py-1 text-[11.5px] font-semibold transition-colors ${range === r.key
                      ? 'bg-[var(--px-navy)] text-white shadow-xs'
                      : 'text-[var(--px-muted)] hover:text-[var(--px-ink)]'
                    }`}
                >
                  {r.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => loadAnalytics(range)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--px-line)] bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-[var(--px-ink)] hover:bg-[#f8fafc] disabled:opacity-50"
              title="Refresh live data"
            >
              <RefreshCcw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Module Filter Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--px-line)] pt-2.5">
          <div className="flex flex-wrap gap-1.5">
            {TABS.filter(t => t.key !== 'FINANCE' || canViewFinance).map(t => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`rounded-full px-3 py-1 text-[11.5px] font-semibold transition-colors ${tab === t.key
                    ? 'bg-[var(--px-blue)] text-white'
                    : 'bg-[#f1f5f9] text-[var(--px-muted)] hover:bg-[var(--px-blue-soft)] hover:text-[var(--px-blue-dark)]'
                  }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <span className="flex items-center gap-1 text-[11px] text-[var(--px-muted)]">
            <Clock className="h-3 w-3" />
            Updated {new Date(data.generatedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
          </span>
        </div>
      </div>

      {/* Priority 1: Executive KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {kpiCards.map(k => {
          const Icon = k.icon;
          return (
            <Link
              key={k.label}
              href={k.href}
              className="group flex flex-col justify-between rounded-xl border border-[var(--px-line)] bg-white p-3.5 shadow-xs transition-all hover:border-[var(--px-blue)] hover:shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--px-muted)]">{k.label}</span>
                <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${k.accent}`}>
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-2 text-[20px] font-extrabold text-[var(--px-navy)] tabular-nums leading-none">
                {k.value}
              </div>
              <div className="mt-1.5 flex items-center gap-1 text-[11px] text-[var(--px-muted)]">
                {k.trendUp ? (
                  <TrendingUp className="h-3 w-3 shrink-0 text-[#12805c]" />
                ) : (
                  <TrendingDown className="h-3 w-3 shrink-0 text-[#d97706]" />
                )}
                <span className="truncate">{k.sub}</span>
              </div>
            </Link>
          );
        })}
      </div>

      {/* Priority 2: Revenue vs Procurement + Order-to-Cash Funnel */}
      {(showSection('FINANCE') || showSection('SALES')) && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {canViewFinance && (showSection('FINANCE') || tab === 'ALL') && (
            <ChartCard
              title="Revenue vs Procurement Spend"
              subtitle="Monthly invoiced sales, procurement spend & net spread"
              href="/dashboard/accounting-reports"
              linkLabel="Statements"
              className="lg:col-span-7"
              badge={
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#12805c]">
                  Spend: {inr(kpis.procurementSpend)}
                </span>
              }
            >
              {mounted && hasRevenueSeries ? (
                <ResponsiveContainer width="100%" height={240}>
                  <ComposedChart data={charts.revenueVsSpend} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5eaf2" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#66758a' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#66758a' }} axisLine={false} tickLine={false} tickFormatter={v => inr(v)} />
                    <Tooltip content={<CurrencyTooltip isCurrency />} />
                    <Legend wrapperStyle={{ fontSize: 11.5 }} />
                    <Bar dataKey="revenue" name="Sales Revenue" fill="#1a86e8" radius={[4, 4, 0, 0]} maxBarSize={32} />
                    <Bar dataKey="procurement" name="Procurement" fill="#f56a0a" radius={[4, 4, 0, 0]} maxBarSize={32} />
                    <Line type="monotone" dataKey="netSpread" name="Net Spread" stroke="#12805c" strokeWidth={2.5} dot={{ r: 3 }} />
                  </ComposedChart>
                </ResponsiveContainer>
              ) : (
                <EmptyChart message="No sales invoices or purchase orders recorded in this period." href="/dashboard/dispatch?tab=INV" actionLabel="Open Tax Invoices" />
              )}
            </ChartCard>
          )}

          {showSection('SALES') && (
            <ChartCard
              title="Order-to-Cash Pipeline Funnel"
              subtitle="Enquiries → Quotations → Sales Orders → Tax Invoices"
              href="/dashboard/crm?tab=QUOTES"
              linkLabel="CRM"
              className={canViewFinance && (showSection('FINANCE') || tab === 'ALL') ? 'lg:col-span-5' : 'lg:col-span-12'}
              badge={
                kpis.quoteWinRate !== null ? (
                  <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#1a86e8]">
                    Win Rate: {kpis.quoteWinRate}%
                  </span>
                ) : null
              }
            >
              {mounted && charts.salesFunnel.some(s => s.count > 0) ? (
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={charts.salesFunnel} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5eaf2" vertical={false} />
                    <XAxis dataKey="stage" tick={{ fontSize: 11, fill: '#66758a' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#66758a' }} axisLine={false} tickLine={false} />
                    <Tooltip content={<CurrencyTooltip isCurrency={false} />} />
                    <Bar dataKey="count" name="Documents" radius={[6, 6, 0, 0]} maxBarSize={44}>
                      {charts.salesFunnel.map((_, i) => (
                        <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <EmptyChart message="No sales pipeline documents in this period." href="/dashboard/sales" actionLabel="Create Enquiry" />
              )}
            </ChartCard>
          )}
        </div>
      )}

      {/* Priority 2B: Sales Breakdown, Top Customers & AR/AP Ageing */}
      {(showSection('SALES') || showSection('FINANCE')) && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {showSection('SALES') && (
            <ChartCard
              title="Top 5 Customers"
              subtitle={canViewFinance ? 'By invoiced revenue' : 'By invoice volume'}
              href="/dashboard/dispatch?tab=CUSTOMERS"
              linkLabel="Customers"
            >
              {mounted && charts.topCustomers.length > 0 ? (
                <ResponsiveContainer width="100%" height={230}>
                  <BarChart data={charts.topCustomers} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5eaf2" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 10.5, fill: '#66758a' }} tickFormatter={v => (canViewFinance ? inr(v) : String(v))} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="name" width={105} tick={{ fontSize: 11, fill: '#1b2533' }} axisLine={false} tickLine={false} />
                    <Tooltip content={<CurrencyTooltip isCurrency={canViewFinance} />} />
                    <Bar dataKey="value" name={canViewFinance ? 'Revenue' : 'Invoices'} fill="#1a86e8" radius={[0, 4, 4, 0]} maxBarSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <EmptyChart message="No customer invoices in this period." href="/dashboard/dispatch?tab=INV" actionLabel="View Invoices" />
              )}
            </ChartCard>
          )}

          {showSection('SALES') && (
            <ChartCard
              title="Sales Order Status"
              subtitle="Distribution of customer orders"
              href="/dashboard/transactions/sales-order"
              linkLabel="Orders"
            >
              {mounted && charts.soStatusCounts.length > 0 ? (
                <ResponsiveContainer width="100%" height={230}>
                  <PieChart>
                    <Pie
                      data={charts.soStatusCounts}
                      dataKey="count"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={82}
                      paddingAngle={3}
                    >
                      {charts.soStatusCounts.map((_, i) => (
                        <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
                      ))}
                    </Pie>
                    <Tooltip content={<CurrencyTooltip isCurrency={false} />} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <EmptyChart message="No sales orders found for this period." href="/dashboard/transactions/sales-order" actionLabel="Open Sales Orders" />
              )}
            </ChartCard>
          )}

          {canViewFinance && showSection('FINANCE') && (
            <ChartCard
              title="Receivables vs Payables Ageing"
              subtitle={`AR: ${inr(kpis.receivables)} · AP: ${inr(kpis.payables)}`}
              href="/dashboard/finance?tab=AR_AGING"
              linkLabel="Ageing"
            >
              {mounted && hasAgeing ? (
                <ResponsiveContainer width="100%" height={230}>
                  <BarChart data={charts.ageingBuckets} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5eaf2" vertical={false} />
                    <XAxis dataKey="bucket" tick={{ fontSize: 11, fill: '#66758a' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 10.5, fill: '#66758a' }} tickFormatter={v => inr(v)} axisLine={false} tickLine={false} />
                    <Tooltip content={<CurrencyTooltip isCurrency />} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="receivables" name="Receivables" fill="#12805c" radius={[4, 4, 0, 0]} maxBarSize={24} />
                    <Bar dataKey="payables" name="Payables" fill="#c53030" radius={[4, 4, 0, 0]} maxBarSize={24} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <EmptyChart message="No outstanding receivables or payables." href="/dashboard/finance?tab=AR_AGING" actionLabel="View Ledger" />
              )}
            </ChartCard>
          )}
        </div>
      )}

      {/* Priority 3: Production, Shop Floor & Machine OEE */}
      {showSection('PRODUCTION') && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <ChartCard
            title="Production Output & Scrap Trend"
            subtitle="Planned quantity vs approved finished goods & scrap"
            href="/dashboard/production"
            linkLabel="Work Orders"
            className="lg:col-span-6"
          >
            {mounted && hasProdTrend ? (
              <ResponsiveContainer width="100%" height={235}>
                <AreaChart data={charts.productionTrend} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gradPlanned" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#1a86e8" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#1a86e8" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gradApproved" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#12805c" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#12805c" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5eaf2" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#66758a' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#66758a' }} axisLine={false} tickLine={false} />
                  <Tooltip content={<CurrencyTooltip isCurrency={false} />} />
                  <Legend wrapperStyle={{ fontSize: 11.5 }} />
                  <Area type="monotone" dataKey="planned" name="Planned Qty" stroke="#1a86e8" fill="url(#gradPlanned)" strokeWidth={2} />
                  <Area type="monotone" dataKey="approved" name="Approved FG" stroke="#12805c" fill="url(#gradApproved)" strokeWidth={2} />
                  <Area type="monotone" dataKey="scrap" name="Scrap Qty" stroke="#c53030" fill="#fee2e2" strokeWidth={1.5} />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChart message="No work orders recorded in this period." href="/dashboard/production" actionLabel="Open Work Orders" />
            )}
          </ChartCard>

          <ChartCard
            title="Machine OEE Breakdown"
            subtitle={`Availability, Performance & Quality (${charts.oeeMetrics.runsCount} runs)`}
            href="/dashboard/oee"
            linkLabel="OEE"
            className="lg:col-span-3"
            badge={
              charts.oeeMetrics.overallOEE !== null ? (
                <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-700">
                  OEE {charts.oeeMetrics.overallOEE}%
                </span>
              ) : null
            }
          >
            {mounted && charts.oeeMetrics.runsCount > 0 ? (
              <div className="flex h-[235px] flex-col justify-between">
                <ResponsiveContainer width="100%" height={175}>
                  <RadialBarChart cx="50%" cy="55%" innerRadius="28%" outerRadius="92%" barSize={13} data={oeeRadialData} startAngle={180} endAngle={0}>
                    <RadialBar background={{ fill: '#f1f5f9' }} dataKey="value" cornerRadius={6} />
                    <Tooltip content={<CurrencyTooltip isCurrency={false} />} />
                  </RadialBarChart>
                </ResponsiveContainer>
                <div className="grid grid-cols-3 gap-1 border-t border-[var(--px-line)] pt-2 text-center text-[11px]">
                  <div>
                    <div className="text-[var(--px-muted)]">Availability</div>
                    <div className="font-bold text-[#1a86e8]">{charts.oeeMetrics.availability ?? '—'}%</div>
                  </div>
                  <div>
                    <div className="text-[var(--px-muted)]">Performance</div>
                    <div className="font-bold text-[#f56a0a]">{charts.oeeMetrics.performance ?? '—'}%</div>
                  </div>
                  <div>
                    <div className="text-[var(--px-muted)]">Quality</div>
                    <div className="font-bold text-[#12805c]">{charts.oeeMetrics.quality ?? '—'}%</div>
                  </div>
                </div>
              </div>
            ) : (
              <EmptyChart message="No machine shift runs logged." href="/dashboard/oee" actionLabel="Log Machine Run" />
            )}
          </ChartCard>

          <ChartCard
            title="Work Order Status"
            subtitle="Shop floor execution mix"
            href="/dashboard/production/wip"
            linkLabel="WIP"
            className="lg:col-span-3"
          >
            {mounted && charts.woStatusBreakdown.length > 0 ? (
              <ResponsiveContainer width="100%" height={235}>
                <PieChart>
                  <Pie
                    data={charts.woStatusBreakdown}
                    dataKey="count"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={76}
                    paddingAngle={3}
                  >
                    {charts.woStatusBreakdown.map((entry, i) => (
                      <Cell key={i} fill={STATUS_COLORS[entry.status] || PALETTE[i % PALETTE.length]} />
                    ))}
                  </Pie>
                  <Tooltip content={<CurrencyTooltip isCurrency={false} />} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChart message="No work orders in this period." href="/dashboard/production" actionLabel="Plan Work Order" />
            )}
          </ChartCard>
        </div>
      )}

      {/* Downtime causes if machine runs exist */}
      {showSection('PRODUCTION') && charts.oeeMetrics.downtimeBreakdown.length > 0 && (
        <ChartCard
          title="Top Machine Downtime Causes (Minutes)"
          subtitle="Unplanned and planned stops across logged shift runs"
          href="/dashboard/oee"
          linkLabel="Inspect OEE"
        >
          {mounted && (
            <ResponsiveContainer width="100%" height={210}>
              <BarChart data={charts.oeeMetrics.downtimeBreakdown} layout="vertical" margin={{ top: 4, right: 20, left: 10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5eaf2" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#66758a' }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="category" width={140} tick={{ fontSize: 11, fill: '#1b2533' }} axisLine={false} tickLine={false} />
                <Tooltip content={<CurrencyTooltip isCurrency={false} />} />
                <Bar dataKey="minutes" name="Downtime (min)" fill="#f56a0a" radius={[0, 4, 4, 0]} maxBarSize={20} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>
      )}

      {/* Priority 4: Inventory & Supply Chain */}
      {showSection('INVENTORY') && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          <ChartCard
            title="Inventory Health Status"
            subtitle={`${kpis.activeItemsCount} active SKUs tracked across batches`}
            href="/dashboard/inventory/items"
            linkLabel="Stock"
          >
            {mounted && charts.stockHealth.length > 0 ? (
              <ResponsiveContainer width="100%" height={230}>
                <PieChart>
                  <Pie
                    data={charts.stockHealth}
                    dataKey="count"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={3}
                  >
                    {charts.stockHealth.map((entry, i) => (
                      <Cell key={i} fill={STATUS_COLORS[entry.status] || PALETTE[i % PALETTE.length]} />
                    ))}
                  </Pie>
                  <Tooltip content={<CurrencyTooltip isCurrency={false} />} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChart message="No active inventory items found." href="/dashboard/masters/items" actionLabel="Add Items" />
            )}
          </ChartCard>

          <ChartCard
            title={canViewFinance ? 'Stock Value by Item Type' : 'Active SKUs by Item Type'}
            subtitle="Raw materials, SFG, finished goods & consumables"
            href="/dashboard/inventory"
            linkLabel="Batches"
          >
            {mounted && charts.inventoryByType.length > 0 ? (
              <ResponsiveContainer width="100%" height={230}>
                <BarChart data={charts.inventoryByType} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5eaf2" vertical={false} />
                  <XAxis dataKey="type" tick={{ fontSize: 10.5, fill: '#66758a' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10.5, fill: '#66758a' }} tickFormatter={v => (canViewFinance ? inr(v) : String(v))} axisLine={false} tickLine={false} />
                  <Tooltip content={<CurrencyTooltip isCurrency={canViewFinance} />} />
                  <Bar dataKey="value" name={canViewFinance ? 'Stock Value' : 'SKU Count'} fill="#16243f" radius={[4, 4, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChart message="No stock valuation data available." href="/dashboard/inventory" actionLabel="Open Inventory" />
            )}
          </ChartCard>

          <ChartCard
            title="Top 5 Suppliers"
            subtitle={`${kpis.openPOsCount} open POs · ${kpis.openIndentsCount} open indents`}
            href="/dashboard/transactions/purchase-order"
            linkLabel="Purchase Orders"
          >
            {mounted && charts.topSuppliers.length > 0 ? (
              <ResponsiveContainer width="100%" height={230}>
                <BarChart data={charts.topSuppliers} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5eaf2" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 10.5, fill: '#66758a' }} tickFormatter={v => (canViewFinance ? inr(v) : String(v))} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" width={105} tick={{ fontSize: 11, fill: '#1b2533' }} axisLine={false} tickLine={false} />
                  <Tooltip content={<CurrencyTooltip isCurrency={canViewFinance} />} />
                  <Bar dataKey="value" name={canViewFinance ? 'PO Spend' : 'PO Count'} fill="#f56a0a" radius={[0, 4, 4, 0]} maxBarSize={22} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChart message="No purchase orders recorded in this period." href="/dashboard/transactions/purchase-order" actionLabel="Create PO" />
            )}
          </ChartCard>
        </div>
      )}

      {/* Priority 5: Quality Assurance & Workforce */}
      {showSection('QUALITY_HR') && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          <ChartCard
            title="Quality Inspections by Stage"
            subtitle="Incoming, In-Process & Final QC outcomes"
            href="/dashboard/quality"
            linkLabel="Quality"
            badge={
              charts.ncrSummary.totalOpen > 0 ? (
                <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                  {charts.ncrSummary.totalOpen} Open NCR
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-[#12805c]">
                  <CheckCircle2 className="h-3 w-3" /> 0 Open NCR
                </span>
              )
            }
          >
            {mounted && hasQualityChecks ? (
              <ResponsiveContainer width="100%" height={230}>
                <BarChart data={charts.qualityByType} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5eaf2" vertical={false} />
                  <XAxis dataKey="type" tick={{ fontSize: 11, fill: '#66758a' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#66758a' }} axisLine={false} tickLine={false} />
                  <Tooltip content={<CurrencyTooltip isCurrency={false} />} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="passed" name="Passed" stackId="qc" fill="#12805c" maxBarSize={36} />
                  <Bar dataKey="pending" name="Pending" stackId="qc" fill="#d97706" maxBarSize={36} />
                  <Bar dataKey="failed" name="Failed" stackId="qc" fill="#c53030" radius={[4, 4, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChart message="No quality checks recorded in this period." href="/dashboard/quality" actionLabel="Open Quality" />
            )}
          </ChartCard>

          <ChartCard
            title="Active Workforce by Department"
            subtitle={`${kpis.activeWorkers} active employees across shifts`}
            href="/dashboard/labour?tab=WORKFORCE"
            linkLabel="People"
          >
            {mounted && charts.workforceByDept.length > 0 ? (
              <ResponsiveContainer width="100%" height={230}>
                <BarChart data={charts.workforceByDept} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5eaf2" vertical={false} />
                  <XAxis dataKey="department" tick={{ fontSize: 11, fill: '#66758a' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#66758a' }} axisLine={false} tickLine={false} />
                  <Tooltip content={<CurrencyTooltip isCurrency={false} />} />
                  <Bar dataKey="count" name="Employees" fill="#1a86e8" radius={[4, 4, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChart message="No active workforce records found." href="/dashboard/labour?tab=WORKFORCE" actionLabel="Add Employees" />
            )}
          </ChartCard>

          <ChartCard
            title="Attendance & Overtime"
            subtitle={`Overtime logged: ${charts.totalOvertimeHours} hrs`}
            href="/dashboard/labour?tab=ATTENDANCE"
            linkLabel="Attendance"
            badge={
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-[var(--px-navy)]">
                <Users className="h-3 w-3" /> {charts.totalOvertimeHours}h OT
              </span>
            }
          >
            {mounted && charts.attendanceSummary.length > 0 ? (
              <ResponsiveContainer width="100%" height={230}>
                <PieChart>
                  <Pie
                    data={charts.attendanceSummary}
                    dataKey="count"
                    nameKey="status"
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={3}
                  >
                    {charts.attendanceSummary.map((entry, i) => (
                      <Cell key={i} fill={STATUS_COLORS[entry.status] || PALETTE[i % PALETTE.length]} />
                    ))}
                  </Pie>
                  <Tooltip content={<CurrencyTooltip isCurrency={false} />} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChart message="No attendance records logged in this period." href="/dashboard/labour?tab=ATTENDANCE" actionLabel="Log Attendance" />
            )}
          </ChartCard>
        </div>
      )}
    </section>
  );
}
