'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowRight,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Factory,
  PackageCheck,
  PackagePlus,
  Play,
  Recycle,
  RefreshCcw,
} from 'lucide-react';
import { PageHeader, Alert } from '@/components/ui';
import JobCardButton from '@/components/common/JobCardButton';
import IssueSlipButton from '@/components/common/IssueSlipButton';
import ProductionSlipButton from '@/components/common/ProductionSlipButton';
import { PdfButton, pdfUrl } from '@/components/workspace/PdfButton';
import LineageDrawer from '@/components/common/LineageDrawer';
import AttachmentDrawer from '@/components/common/AttachmentDrawer';
import OtherOutputsPanel from '@/components/production/OtherOutputsPanel';

const field = 'input';
const btn = 'btn btn-sm';
const OUTPUT_CHECKS = ['Dimensions & alignment', 'Functional performance', 'Finish & appearance', 'Packaging'];

type TabKey = 'FLOW' | 'INPUT' | 'OUTPUT' | 'SFG' | 'SCRAP';

interface WipStageItem {
  seq: number;
  name: string;
  inQty?: number;
  good?: number;
  scrap?: number;
  rework?: number;
}
interface StageLogEntry {
  at: string;
  stageName?: string;
  seq?: number;
  input: number;
  good: number;
  scrap: number;
  rework: number;
  operator?: string;
  notes?: string;
}
interface WorkOrderItem {
  _id: string;
  woNumber: string;
  status: string;
  quantity: number;
  product?: { _id?: string; name?: string; sku?: string; uom?: string; productType?: string };
  stages?: WipStageItem[];
  stageLogs?: StageLogEntry[];
  materialCost?: number;
  costTransferred?: number;
  fgReceivedQty?: number;
  fgApprovedQty?: number;
  fgScrapQty?: number;
  fgQc?: { certificateNo?: string };
}
interface InputHoldItem { batchNumber: string; quantity: number }
interface InputRequiredLine {
  productId: string;
  name: string;
  sku?: string;
  uom?: string;
  requiredQty: number;
  reservedQty: number;
  issuedQty: number;
  pendingIssueQty: number;
  shortfallQty?: number;
  holds?: InputHoldItem[];
}
interface SfgReceivedItem { quantity: number; fromWorkOrder: string; batchCode: string; atStage: number; at: string }
interface InputViewState {
  readiness?: { status?: string };
  activeMrn?: { _id: string; number: string; status: string; shortfall?: boolean } | null;
  requiredLines?: InputRequiredLine[];
  materialCost?: number;
  sfgReceived?: SfgReceivedItem[];
}
interface OutputBatchItem {
  _id: string;
  batchNumber: string;
  store?: string;
  qualityStatus?: string;
  initialQuantity: number;
  currentQuantity?: number;
  purchasePrice: number;
}
interface OutputViewState {
  receivedFromStages?: number;
  approvedQty?: number;
  scrapQty?: number;
  costTransferred?: number;
  batches?: OutputBatchItem[];
  hasBomOtherOutputs?: boolean;
  otherOutputsRecorded?: boolean;
}
interface SfgLotItem {
  _id: string;
  batchCode: string;
  workOrder?: { woNumber?: string } | string;
  woNumber?: string;
  product?: { _id?: string; name?: string };
  stageName?: string;
  stageSeq?: number;
  quantity: number;
  remainingQty: number;
  conversionRatio?: number;
  qcStatus?: string;
  qcRejectedQty?: number;
  reissues?: { woNumber: string; quantity: number }[];
}
interface FinishedSfgBatch {
  _id: string;
  batchNumber: string;
  product?: { name?: string };
  currentQuantity: number;
  allocatedQuantity?: number;
  available: number;
}
interface ScrapRecord {
  _id: string;
  store: string;
  woNumber?: string;
  stageName?: string;
  product?: { name?: string };
  quantity: number;
  reason?: string;
  operator?: string;
  createdAt: string;
}
type StageFormState = { input: string; good: string; scrap: string; rework: string; operator: string; notes: string };

const fmtInr = (n: number | undefined | null) =>
  `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const fmtQty = (n: number | undefined | null) =>
  (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 3 });

async function api(url: string, method = 'GET', body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function ProductionExecutionContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlWoId = searchParams.get('woId') || '';
  const urlTab = (searchParams.get('tab') || '').toUpperCase() as TabKey;

  const validTabs: TabKey[] = ['FLOW', 'INPUT', 'OUTPUT', 'SFG', 'SCRAP'];
  const tab: TabKey = validTabs.includes(urlTab) ? urlTab : 'FLOW';

  const [orders, setOrders] = useState<WorkOrderItem[]>([]);
  const [manualWoId, setManualWoId] = useState('');
  const woId = urlWoId || manualWoId;
  const [userName, setUserName] = useState('');
  const [inputView, setInputView] = useState<InputViewState | null>(null);
  const [outputView, setOutputView] = useState<OutputViewState | null>(null);
  const [sfg, setSfg] = useState<SfgLotItem[]>([]);
  const [finishedSfg, setFinishedSfg] = useState<FinishedSfgBatch[]>([]);
  const [scrap, setScrap] = useState<ScrapRecord[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [loadingWo, setLoadingWo] = useState(false);

  // Input to Production modal state
  const [issueOpen, setIssueOpen] = useState(false);
  const [scans, setScans] = useState<Record<string, string>>({});

  // WIP Stages state
  const [routing, setRouting] = useState('Cutting, Welding, Powder Coating, Assembly');
  const [logStage, setLogStage] = useState<WipStageItem | null>(null);
  const [log, setLog] = useState<StageFormState>({ input: '', good: '', scrap: '', rework: '', operator: '', notes: '' });

  // Output to Production modal state
  const [outputModalOpen, setOutputModalOpen] = useState(false);
  const [outForm, setOutForm] = useState({
    approvedQty: '',
    scrapQty: '0',
    reason: '',
    signature: '',
    checks: OUTPUT_CHECKS.map(name => ({ name, result: 'PASS' })),
  });

  // SFG modal states
  const [reissue, setReissue] = useState<{ lot: SfgLotItem; workOrderId: string; quantity: string } | null>(null);
  const [qc, setQc] = useState<{ lot: SfgLotItem; rejectedQty: string; reason: string; signature: string } | null>(null);

  useEffect(() => {
    fetch('/api/auth/session')
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (d?.user?.name) setUserName(String(d.user.name));
      })
      .catch(() => {});
  }, []);

  const refreshData = useCallback(async (targetId: string) => {
    const get = (u: string) => api(u).then(d => (Array.isArray(d) ? d : [])).catch(() => []);
    const [o, s, c, f] = await Promise.all([
      get('/api/production'),
      get('/api/sfg'),
      get('/api/scrap'),
      get('/api/sfg/finished'),
    ]);
    const activeOrders = (o as WorkOrderItem[]).filter(w => !['CANCELLED'].includes(w.status));
    setOrders(activeOrders);
    setSfg(s as SfgLotItem[]);
    setScrap(c as ScrapRecord[]);
    setFinishedSfg(f as FinishedSfgBatch[]);

    if (!targetId) {
      setInputView(null);
      setOutputView(null);
      return;
    }
    const [inRes, outRes] = await Promise.all([
      api(`/api/production/${targetId}/input-to-production`).catch(() => null),
      api(`/api/production/${targetId}/output-to-production`).catch(() => null),
    ]);
    setInputView(inRes as InputViewState | null);
    setOutputView(outRes as OutputViewState | null);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const get = (u: string) => api(u).then(d => (Array.isArray(d) ? d : [])).catch(() => []);
      const [o, s, c, f] = await Promise.all([
        get('/api/production'),
        get('/api/sfg'),
        get('/api/scrap'),
        get('/api/sfg/finished'),
      ]);
      if (!active) return;
      const activeOrders = (o as WorkOrderItem[]).filter(w => !['CANCELLED'].includes(w.status));
      setOrders(activeOrders);
      setSfg(s as SfgLotItem[]);
      setScrap(c as ScrapRecord[]);
      setFinishedSfg(f as FinishedSfgBatch[]);

      if (!woId) {
        setInputView(null);
        setOutputView(null);
        return;
      }
      const [inRes, outRes] = await Promise.all([
        api(`/api/production/${woId}/input-to-production`).catch(() => null),
        api(`/api/production/${woId}/output-to-production`).catch(() => null),
      ]);
      if (!active) return;
      setInputView(inRes as InputViewState | null);
      setOutputView(outRes as OutputViewState | null);
    })();
    return () => { active = false; };
  }, [woId]);

  const load = useCallback(async () => {
    setLoadingWo(true);
    try {
      await refreshData(woId);
    } finally {
      setLoadingWo(false);
    }
  }, [woId, refreshData]);

  const selectWo = (nextId: string) => {
    setManualWoId(nextId);
    const qs = new URLSearchParams();
    if (tab !== 'FLOW') qs.set('tab', tab);
    if (nextId) qs.set('woId', nextId);
    router.replace(`/dashboard/production/wip${qs.toString() ? `?${qs.toString()}` : ''}`, { scroll: false });
  };

  const selectTab = (nextTab: TabKey) => {
    const qs = new URLSearchParams();
    qs.set('tab', nextTab);
    if (woId) qs.set('woId', woId);
    router.replace(`/dashboard/production/wip?${qs.toString()}`, { scroll: false });
  };

  const wo = orders.find(o => o._id === woId);

  const run = async (fn: () => Promise<void>, ok: string) => {
    setMsg(null);
    try {
      await fn();
      setMsg({ ok: true, text: ok });
      await load();
    } catch (e: unknown) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Operation failed.' });
    }
  };

  const stages = wo?.stages || [];
  const held = (s: WipStageItem) => Math.max(0, (s.inQty || 0) - (s.good || 0) - (s.scrap || 0));

  const readinessStatus = inputView?.readiness?.status || 'NO_MRN';
  const activeMrn = inputView?.activeMrn || null;
  const requiredLines = inputView?.requiredLines || [];
  const hasPendingIssue = requiredLines.some(l => l.pendingIssueQty > 0);
  const hasShortfall = Boolean(activeMrn?.shortfall);

  const fgReceived = outputView?.receivedFromStages ?? (wo?.fgReceivedQty || 0);
  const fgApproved = outputView?.approvedQty ?? (wo?.fgApprovedQty || 0);
  const fgScrap = outputView?.scrapQty ?? (wo?.fgScrapQty || 0);
  const fgPending = Math.max(0, fgReceived - fgApproved - fgScrap);
  const outputBatches = outputView?.batches || [];

  const renderInputToProduction = () => {
    if (!wo) return null;
    return (
      <div className="card space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                1
              </span>
              <h3 className="text-base font-bold text-slate-900">Input to Production</h3>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  readinessStatus === 'ISSUED'
                    ? 'bg-emerald-100 text-emerald-800'
                    : readinessStatus === 'READY'
                      ? 'bg-blue-100 text-blue-800'
                      : readinessStatus === 'SHORTFALL'
                        ? 'bg-red-100 text-red-700'
                        : 'bg-amber-100 text-amber-800'
                }`}
              >
                {readinessStatus === 'NO_MRN'
                  ? 'Not Reserved Yet'
                  : readinessStatus === 'ISSUED'
                    ? 'Inputs Issued'
                    : readinessStatus === 'READY'
                      ? 'Reserved · Ready to Issue'
                      : 'Stock Shortfall'}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Reserve BOM raw materials/sub-assemblies (FEFO batches) and confirm issue from stores to move input cost into WIP.
              {activeMrn ? ` Active Requisition: ${activeMrn.number}` : ''} · Issued Material Cost:{' '}
              <strong className="text-slate-900">{fmtInr(inputView?.materialCost ?? wo.materialCost)}</strong>
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {!activeMrn && !['COMPLETED', 'CANCELLED'].includes(wo.status) && (
              <button
                type="button"
                className={`${btn} btn-primary`}
                onClick={() =>
                  run(
                    () => api(`/api/production/${wo._id}/input-to-production`, 'POST', { action: 'create_mrn' }),
                    'Input materials requisition created and available batches reserved.'
                  )
                }
              >
                <PackagePlus className="h-3.5 w-3.5" /> Reserve Input Materials
              </button>
            )}

            {activeMrn && hasShortfall && activeMrn.status === 'RESERVED' && (
              <button
                type="button"
                className={`${btn} btn-secondary`}
                onClick={() =>
                  run(
                    () =>
                      api(`/api/production/${wo._id}/input-to-production`, 'POST', {
                        action: 'reserve_more',
                        mrnId: activeMrn._id,
                      }),
                    'Stock reservation topped up from newly arrived batches.'
                  )
                }
              >
                Top Up Shortfall
              </button>
            )}

            {activeMrn && hasPendingIssue && (
              <button
                type="button"
                className={`${btn} btn-success`}
                onClick={() => {
                  const initial: Record<string, string> = {};
                  for (const line of requiredLines) {
                    if (line.pendingIssueQty > 0) initial[line.productId] = '';
                  }
                  setScans(initial);
                  setIssueOpen(true);
                }}
              >
                <PackageCheck className="h-3.5 w-3.5" /> Issue Inputs to Production
              </button>
            )}

            {activeMrn && activeMrn.status === 'RESERVED' && (
              <button
                type="button"
                className={`${btn} btn-danger`}
                onClick={() =>
                  run(
                    () =>
                      api(`/api/production/${wo._id}/input-to-production`, 'POST', {
                        action: 'cancel_mrn',
                        mrnId: activeMrn._id,
                      }),
                    'Requisition cancelled and reserved batches released back to store.'
                  )
                }
              >
                Cancel Reservation
              </button>
            )}

            {wo.status === 'PLANNED' && (
              <button
                type="button"
                className={`${btn} btn-primary`}
                onClick={() =>
                  run(
                    () => api(`/api/production/${wo._id}`, 'PATCH', { status: 'IN_PROGRESS' }),
                    'Work order started (IN_PROGRESS).'
                  )
                }
              >
                <Play className="h-3.5 w-3.5" /> Start Production
              </button>
            )}

            <IssueSlipButton workOrderId={wo._id} label="Issue Slip" />
          </div>
        </div>

        {/* BOM Input Requirements Table */}
        <div className="table-wrap">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="p-2">Input Material</th>
                <th>SKU</th>
                <th className="text-right">BOM Required</th>
                <th className="text-right">Reserved</th>
                <th className="text-right">Issued to WO</th>
                <th className="text-right">Pending Issue</th>
                <th>Batch Allocations</th>
              </tr>
            </thead>
            <tbody>
              {requiredLines.map(line => (
                <tr key={line.productId} className="border-t border-slate-100">
                  <td className="p-2 font-medium text-slate-900">{line.name}</td>
                  <td className="num text-xs text-slate-500">{line.sku || '—'}</td>
                  <td className="text-right num">
                    {fmtQty(line.requiredQty)} {line.uom}
                  </td>
                  <td
                    className={`text-right num ${(line.shortfallQty ?? 0) > 0 ? 'font-bold text-red-600' : 'text-slate-700'}`}
                  >
                    {fmtQty(line.reservedQty)}
                    {(line.shortfallQty ?? 0) > 0 && (
                      <span className="ml-1 text-[11px] font-semibold">(-{fmtQty(line.shortfallQty)} short)</span>
                    )}
                  </td>
                  <td className="text-right num font-semibold text-emerald-700">{fmtQty(line.issuedQty)}</td>
                  <td className="text-right num">{fmtQty(line.pendingIssueQty)}</td>
                  <td className="text-xs text-slate-500">
                    {line.holds?.length
                      ? line.holds.map(h => `${h.batchNumber} (${fmtQty(h.quantity)})`).join(', ')
                      : '—'}
                  </td>
                </tr>
              ))}
              {!requiredLines.length && (
                <tr>
                  <td colSpan={7} className="p-4 text-center text-xs text-slate-400">
                    No BOM input lines found for this Work Order.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Re-issued SFG Inputs */}
        {(inputView?.sfgReceived?.length || 0) > 0 && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 space-y-1.5">
            <div className="text-xs font-bold uppercase text-emerald-800">Re-issued Semi-Finished Inputs</div>
            {(inputView?.sfgReceived ?? []).map((r, i) => (
              <div key={i} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span>
                  <b className="num">{r.quantity}</b> units from <strong>{r.fromWorkOrder}</strong> (Lot {r.batchCode})
                </span>
                <span className="text-slate-500">
                  Joined at stage {r.atStage} · {new Date(r.at).toLocaleDateString('en-IN')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderWipStages = () => {
    if (!wo) return null;
    return (
      <div className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-amber-500 text-xs font-bold text-slate-900">
                2
              </span>
              <h3 className="text-base font-bold text-slate-900">Shop Floor Stages (WIP)</h3>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Move units through production stages: record Good, Scrap, and Rework quantities at each station. Completed good units flow into Output to Production.
            </p>
          </div>
        </div>

        {!stages.length ? (
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <h4 className="text-sm font-bold text-slate-800">Configure Process Routing</h4>
            <input className={field} value={routing} onChange={e => setRouting(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={`${btn} btn-primary`}
                onClick={() =>
                  run(
                    () => api(`/api/production/${wo._id}/routing`, 'POST', { stages: routing.split(',') }),
                    'Routing saved.'
                  )
                }
              >
                Save Custom Routing
              </button>
              <button
                type="button"
                className={`${btn} btn-secondary`}
                onClick={() =>
                  run(
                    () => api(`/api/production/${wo._id}/routing`, 'POST', { fromBom: true }),
                    'Routing loaded from BOM.'
                  )
                }
              >
                Load Routing from BOM
              </button>
            </div>
          </div>
        ) : (
          <div className="flex gap-3 overflow-x-auto pb-2">
            {stages.map(s => (
              <div key={s.seq} className="min-w-[200px] flex-1 space-y-2 rounded-xl border border-slate-200 bg-white p-3.5">
                <div className="text-xs font-bold uppercase text-slate-500">Stage {s.seq}</div>
                <div className="font-bold text-slate-900">{s.name}</div>
                <div className="text-3xl font-extrabold text-blue-700">{fmtQty(held(s))}</div>
                <div className="text-xs text-slate-500">waiting at station</div>
                <div className="grid grid-cols-3 gap-1 text-center text-[11px] font-semibold">
                  <span className="rounded bg-emerald-50 p-1 text-emerald-700">Good {fmtQty(s.good)}</span>
                  <span className="rounded bg-red-50 p-1 text-red-700">Scrap {fmtQty(s.scrap)}</span>
                  <span className="rounded bg-amber-50 p-1 text-amber-700">Rework {fmtQty(s.rework)}</span>
                </div>
                <button
                  type="button"
                  disabled={held(s) <= 0 || wo.status !== 'IN_PROGRESS'}
                  className={`${btn} w-full btn-primary disabled:opacity-30`}
                  onClick={() => {
                    setLogStage(s);
                    setLog({ input: String(held(s)), good: String(held(s)), scrap: '0', rework: '0', operator: userName, notes: '' });
                  }}
                >
                  Log stage output
                </button>
              </div>
            ))}
          </div>
        )}

        {(wo.stageLogs?.length ?? 0) > 0 && (
          <div className="table-wrap">
            <table className="w-full text-left text-xs">
              <thead>
                <tr>
                  <th className="p-2">When</th>
                  <th>Stage</th>
                  <th>Input</th>
                  <th>Good</th>
                  <th>Scrap</th>
                  <th>Rework</th>
                  <th>Operator</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {[...(wo.stageLogs || [])].reverse().map((l, i) => (
                  <tr key={i} className="border-t border-slate-100">
                    <td className="p-2">{new Date(l.at).toLocaleString('en-IN')}</td>
                    <td>{l.stageName}</td>
                    <td className="num">{l.input}</td>
                    <td className="num">{l.good}</td>
                    <td className="num">{l.scrap}</td>
                    <td className="num">{l.rework}</td>
                    <td>{l.operator}</td>
                    <td>{l.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  const renderOutputToProduction = () => {
    if (!wo) return null;
    const canComplete =
      wo.status === 'IN_PROGRESS' &&
      fgPending <= 0 &&
      fgApproved + fgScrap > 0 &&
      (!outputView?.hasBomOtherOutputs || outputView?.otherOutputsRecorded);

    return (
      <div className="space-y-4">
        <div className="card space-y-4 border-2 border-emerald-200 bg-emerald-50/20">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white">
                  3
                </span>
                <h3 className="text-base font-bold text-slate-900">Output to Production</h3>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    wo.status === 'COMPLETED'
                      ? 'bg-emerald-100 text-emerald-800'
                      : fgPending > 0
                        ? 'bg-amber-100 text-amber-800'
                        : fgApproved > 0
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {wo.status === 'COMPLETED'
                    ? 'Work Order Completed'
                    : fgPending > 0
                      ? `${fmtQty(fgPending)} Awaiting Output Booking`
                      : fgApproved > 0
                        ? 'Output Booked to Store'
                        : 'Waiting for Stages'}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Receive final stage units into Finished Goods / Sub-Assembly stock at WIP unit cost, record production rejects, and finalize work order completion.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={fgPending <= 0}
                className={`${btn} btn-success disabled:opacity-30`}
                onClick={() => {
                  setOutForm({
                    approvedQty: String(fgPending),
                    scrapQty: '0',
                    reason: '',
                    signature: userName || '',
                    checks: OUTPUT_CHECKS.map(name => ({ name, result: 'PASS' })),
                  });
                  setOutputModalOpen(true);
                }}
              >
                <ClipboardCheck className="h-3.5 w-3.5" /> Record Output to Production
              </button>

              {canComplete && (
                <button
                  type="button"
                  className={`${btn} btn-primary`}
                  onClick={() =>
                    run(
                      () => api(`/api/production/${wo._id}`, 'PATCH', { status: 'COMPLETED' }),
                      `Work order ${wo.woNumber} marked COMPLETED.`
                    )
                  }
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Complete Work Order
                </button>
              )}

              {wo.fgQc?.certificateNo && (
                <PdfButton
                  url={pdfUrl.print('qc-certificate', wo._id)}
                  title={`Output & QC certificate ${wo.fgQc.certificateNo}`}
                  label={`Certificate ${wo.fgQc.certificateNo}`}
                  className={`${btn} btn-secondary text-slate-700`}
                />
              )}

              <ProductionSlipButton workOrderId={wo._id} label="Production Slip" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="text-[11px] font-bold uppercase text-slate-500">Ready from Stages</div>
              <div className="mt-1 text-xl font-extrabold text-slate-900 num">{fmtQty(fgReceived)}</div>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
              <div className="text-[11px] font-bold uppercase text-amber-800">Pending Output</div>
              <div className="mt-1 text-xl font-extrabold text-amber-800 num">{fmtQty(fgPending)}</div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
              <div className="text-[11px] font-bold uppercase text-emerald-800">Approved to Stock</div>
              <div className="mt-1 text-xl font-extrabold text-emerald-700 num">{fmtQty(fgApproved)}</div>
            </div>
            <div className="rounded-xl border border-red-200 bg-red-50/70 p-3">
              <div className="text-[11px] font-bold uppercase text-red-700">Output Scrap / Reject</div>
              <div className="mt-1 text-xl font-extrabold text-red-700 num">{fmtQty(fgScrap)}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="text-[11px] font-bold uppercase text-slate-500">WIP Cost Transferred</div>
              <div className="mt-1 text-xl font-extrabold text-slate-900 num">
                {fmtInr(outputView?.costTransferred ?? wo.costTransferred)}
              </div>
            </div>
          </div>

          {/* Output Batches Created */}
          {outputBatches.length > 0 && (
            <div className="space-y-1.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Output Stock Batches Created ({outputBatches.length})
              </h4>
              <div className="table-wrap bg-white">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr>
                      <th className="p-2">Batch No</th>
                      <th>Store</th>
                      <th>Quality</th>
                      <th className="text-right">Produced Qty</th>
                      <th className="text-right">Current Balance</th>
                      <th className="text-right">Unit Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {outputBatches.map(b => (
                      <tr key={b._id} className="border-t border-slate-100">
                        <td className="p-2 font-semibold num text-slate-900">{b.batchNumber}</td>
                        <td>{b.store}</td>
                        <td>{b.qualityStatus}</td>
                        <td className="text-right num">{fmtQty(b.initialQuantity)}</td>
                        <td className="text-right num font-semibold">{fmtQty(b.currentQuantity)}</td>
                        <td className="text-right num">{fmtInr(b.purchasePrice)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* BOM Scrap & By-Products belong cleanly inside Output to Production */}
        <OtherOutputsPanel
          workOrder={wo}
          onDone={text => {
            setMsg({ ok: true, text });
            load();
          }}
        />
      </div>
    );
  };

  return (
    <div className="ui-page">
      <PageHeader
        title="Production Flow · Input to Production & Output to Production"
        subtitle="Unified execution from material reservation & issue (Input) through shop-floor stages (WIP) to finished goods stock booking (Output)."
      />

      {/* Top Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['FLOW', 'Full Production Flow (Input → Stages → Output)'],
            ['INPUT', '1. Input to Production'],
            ['OUTPUT', '2. Output to Production'],
            ['SFG', 'SFG Store'],
            ['SCRAP', 'Scrap Stores'],
          ] as [TabKey, string][]
        ).map(([k, l]) => (
          <button
            key={k}
            type="button"
            onClick={() => selectTab(k)}
            className={`${tab === k ? 'tab tab-active' : 'tab'}`}
          >
            {l}
          </button>
        ))}
      </div>

      {msg && <Alert ok={msg.ok}>{msg.text}</Alert>}

      {(tab === 'FLOW' || tab === 'INPUT' || tab === 'OUTPUT') && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                className={`${field} md:w-[30rem]`}
                aria-label="Select work order"
                value={woId}
                onChange={e => selectWo(e.target.value)}
              >
                <option value="">Select a work order…</option>
                {orders.map(o => (
                  <option key={o._id} value={o._id}>
                    {o.woNumber} · {o.product?.name} × {o.quantity} · {o.status}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className={`${btn} btn-secondary`}
                onClick={load}
                disabled={loadingWo}
                title="Refresh Work Order State"
              >
                <RefreshCcw className={`h-3.5 w-3.5 ${loadingWo ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {wo && (
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/dashboard/production/${wo._id}`} className={`${btn} btn-secondary`}>
                  Work Order Details
                </Link>
                <JobCardButton workOrderId={wo._id} />
                <IssueSlipButton workOrderId={wo._id} />
                <ProductionSlipButton workOrderId={wo._id} />
                <LineageDrawer type="WORK_ORDER" id={wo._id} label="Chain" />
                <AttachmentDrawer entityType="WORK_ORDER" entityId={wo._id} label="Files" />
              </div>
            )}
          </div>

          {/* Visual 3-Step Summary Bar when WO selected */}
          {wo && (
            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 flex items-center gap-3">
                <Boxes className="h-5 w-5 text-indigo-600 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-bold uppercase text-indigo-800">1. Input to Production</div>
                  <div className="text-xs font-semibold text-slate-800 truncate">
                    {readinessStatus} · Material Cost {fmtInr(inputView?.materialCost ?? wo.materialCost)}
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-400 hidden md:block" />
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 flex items-center gap-3">
                <Factory className="h-5 w-5 text-amber-600 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-bold uppercase text-amber-800">2. WIP Stages</div>
                  <div className="text-xs font-semibold text-slate-800 truncate">
                    {stages.length ? `${stages.length} stages · ${wo.status}` : 'Routing not configured'}
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-400 hidden md:block" />
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 flex items-center gap-3">
                <Recycle className="h-5 w-5 text-emerald-600 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-bold uppercase text-emerald-800">3. Output to Production</div>
                  <div className="text-xs font-semibold text-slate-800 truncate">
                    Ready {fmtQty(fgPending)} · Approved {fmtQty(fgApproved)} · Scrap {fmtQty(fgScrap)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {!wo && (
            <div className="card p-8 text-center text-sm text-slate-500">
              Select a Work Order above to run <strong>Input to Production</strong>, process stages, and record{' '}
              <strong>Output to Production</strong>.
            </div>
          )}

          {wo && tab === 'FLOW' && (
            <div className="space-y-4">
              {renderInputToProduction()}
              {renderWipStages()}
              {renderOutputToProduction()}
            </div>
          )}

          {wo && tab === 'INPUT' && renderInputToProduction()}
          {wo && tab === 'OUTPUT' && renderOutputToProduction()}
        </div>
      )}

      {tab === 'SFG' && (
        <div className="space-y-6">
          <div className="space-y-2">
            <h2 className="text-[15px] font-bold">In-process lots</h2>
            <p className="text-sm text-slate-500">
              Semi-finished units waiting between stages. A quality inspector approves each lot (rejected units go to the SFG reject store); approved surplus can be re-issued into another work order as Input to Production.
            </p>
            <div className="table-wrap">
              <table className="text-left text-sm">
                <thead>
                  <tr>
                    <th>Batch code</th>
                    <th>Work order</th>
                    <th>Product</th>
                    <th>From stage</th>
                    <th className="text-right">Lot qty</th>
                    <th className="text-right">In store</th>
                    <th className="text-right">Yield</th>
                    <th>Quality</th>
                    <th>Re-issued to</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {sfg.map(s => (
                    <tr key={s._id}>
                      <td className="num text-xs">{s.batchCode}</td>
                      <td>{s.woNumber}</td>
                      <td>{s.product?.name}</td>
                      <td>{s.stageName}</td>
                      <td className="text-right num">{s.quantity}</td>
                      <td className="text-right num font-semibold">{s.remainingQty}</td>
                      <td className="text-right num">{Math.round((s.conversionRatio || 0) * 100)}%</td>
                      <td className="text-xs">
                        {s.qcStatus === 'PENDING' ? (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                            Awaiting QC
                          </span>
                        ) : s.qcStatus === 'REJECTED' ? (
                          <span className="rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-700">
                            Rejected
                          </span>
                        ) : (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
                            Approved{(s.qcRejectedQty ?? 0) > 0 ? ` (${s.qcRejectedQty} rejected)` : ''}
                          </span>
                        )}
                      </td>
                      <td className="text-xs text-slate-500">
                        {(s.reissues || []).map(r => `${r.woNumber} (${r.quantity})`).join(', ') || '—'}
                      </td>
                      <td className="text-right">
                        <div className="flex justify-end gap-1.5">
                          {s.qcStatus === 'PENDING' && s.remainingQty > 0 && (
                            <button
                              type="button"
                              className={`${btn} btn-accent`}
                              onClick={() => setQc({ lot: s, rejectedQty: '0', reason: '', signature: userName })}
                            >
                              QC
                            </button>
                          )}
                          {s.remainingQty > 0 && s.qcStatus !== 'PENDING' && s.qcStatus !== 'REJECTED' && (
                            <button
                              type="button"
                              className={`${btn} btn-secondary`}
                              onClick={() => setReissue({ lot: s, workOrderId: '', quantity: String(s.remainingQty) })}
                            >
                              Re-issue
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!sfg.length && (
                    <tr>
                      <td colSpan={10} className="p-8 text-center text-sm text-slate-400">
                        No semi-finished lots yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-2">
            <h2 className="text-[15px] font-bold">Finished sub-assemblies</h2>
            <p className="text-sm text-slate-500">
              Approved sub-assemblies produced via Output to Production. A parent assembly&apos;s Input to Production requisition reserves these automatically.
            </p>
            <div className="table-wrap">
              <table className="text-left text-sm">
                <thead>
                  <tr>
                    <th>Batch</th>
                    <th>Sub-assembly</th>
                    <th className="text-right">In store</th>
                    <th className="text-right">Reserved</th>
                    <th className="text-right">Available</th>
                  </tr>
                </thead>
                <tbody>
                  {finishedSfg.map(b => (
                    <tr key={b._id}>
                      <td className="num text-xs">{b.batchNumber}</td>
                      <td>{b.product?.name}</td>
                      <td className="text-right num">{b.currentQuantity}</td>
                      <td className="text-right num">{b.allocatedQuantity || 0}</td>
                      <td className="text-right num font-semibold">{b.available}</td>
                    </tr>
                  ))}
                  {!finishedSfg.length && (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-sm text-slate-400">
                        No finished sub-assemblies in store.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'SCRAP' && (
        <div className="table-wrap">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="p-3">Store</th>
                <th>Work order</th>
                <th>Stage</th>
                <th>Product</th>
                <th>Qty</th>
                <th>Reason</th>
                <th>Operator</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {scrap.map(s => (
                <tr key={s._id} className="border-t border-slate-100">
                  <td className="p-3 font-semibold">
                    {s.store === 'SFG_REJECT' ? 'SFG reject store' : s.store.replace('_', ' ')}
                  </td>
                  <td>{s.woNumber}</td>
                  <td>{s.stageName}</td>
                  <td>{s.product?.name}</td>
                  <td>{s.quantity}</td>
                  <td>{s.reason}</td>
                  <td>{s.operator}</td>
                  <td>{new Date(s.createdAt).toLocaleDateString('en-IN')}</td>
                </tr>
              ))}
              {!scrap.length && (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-sm text-slate-400">
                    No scrap recorded.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Issue Inputs to Production Modal */}
      {issueOpen && wo && activeMrn && (
        <div className="modal-overlay">
          <form
            className="w-full max-w-md space-y-3 modal"
            onSubmit={e => {
              e.preventDefault();
              run(async () => {
                await api(`/api/production/${wo._id}/input-to-production`, 'POST', {
                  action: 'issue_materials',
                  mrnId: activeMrn._id,
                  scans: Object.values(scans),
                });
                setIssueOpen(false);
              }, 'Inputs issued from store to WIP.');
            }}
          >
            <h2 className="text-lg font-bold">Issue Inputs to Production · {activeMrn.number}</h2>
            <p className="text-xs text-slate-500">
              Scan the barcode (or enter SKU) for each reserved item to confirm physical handover into WIP.
            </p>
            {requiredLines
              .filter(line => line.pendingIssueQty > 0)
              .map(line => (
                <label key={line.productId} className="block text-xs font-semibold">
                  {line.name} — {fmtQty(line.pendingIssueQty)} {line.uom}{' '}
                  <span className="font-normal text-slate-400">({line.sku})</span>
                  <input
                    required
                    autoComplete="off"
                    className={field}
                    placeholder="Scan barcode / SKU"
                    value={scans[line.productId] || ''}
                    onChange={e => setScans({ ...scans, [line.productId]: e.target.value })}
                  />
                </label>
              ))}
            <div className="flex justify-end gap-2">
              <button type="button" className={`${btn} btn-ghost`} onClick={() => setIssueOpen(false)}>
                Cancel
              </button>
              <button className={`${btn} btn-success`}>Confirm Input Issue</button>
            </div>
          </form>
        </div>
      )}

      {/* Log Stage Output Modal */}
      {logStage && wo && (
        <div className="modal-overlay">
          <form
            className="w-full max-w-md space-y-3 modal"
            onSubmit={e => {
              e.preventDefault();
              run(async () => {
                await api(`/api/production/${wo._id}/stage-output`, 'POST', { seq: logStage.seq, ...log });
                setLogStage(null);
              }, 'Stage output logged.');
            }}
          >
            <h2 className="text-lg font-bold">Log stage output · {logStage.name}</h2>
            <div className="grid grid-cols-2 gap-3 text-xs font-semibold">
              {(['input', 'good', 'scrap', 'rework'] as const).map(k => (
                <label key={k} className="capitalize">
                  {k === 'input' ? 'Input qty' : `${k} qty`}
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    className={field}
                    value={log[k]}
                    onChange={e => setLog({ ...log, [k]: e.target.value })}
                  />
                </label>
              ))}
            </div>
            <input
              required
              placeholder="Operator"
              className={field}
              value={log.operator}
              onChange={e => setLog({ ...log, operator: e.target.value })}
            />
            <input
              placeholder="Reason / notes (required if scrap)"
              className={field}
              value={log.notes}
              onChange={e => setLog({ ...log, notes: e.target.value })}
            />
            <div className="flex justify-end gap-2">
              <button type="button" className={`${btn} btn-ghost`} onClick={() => setLogStage(null)}>
                Cancel
              </button>
              <button className={`${btn} btn-primary`}>Save Stage Output</button>
            </div>
          </form>
        </div>
      )}

      {/* Output to Production Modal (Replaces Final FG QC sign-off) */}
      {outputModalOpen && wo && (
        <div className="modal-overlay">
          <form
            className="w-full max-w-md space-y-3 modal"
            onSubmit={e => {
              e.preventDefault();
              run(async () => {
                await api(`/api/production/${wo._id}/output-to-production`, 'POST', outForm);
                setOutputModalOpen(false);
              }, 'Output to Production recorded. Approved units moved into stock.');
            }}
          >
            <h2 className="text-lg font-bold">Record Output to Production</h2>
            <p className="text-xs text-slate-500">
              Move finished stage units into Finished Goods / Sub-Assembly stock and book production rejects.
            </p>
            <div className="grid grid-cols-2 gap-3 text-xs font-semibold">
              <label>
                Approved output qty
                <input
                  type="number"
                  min="0"
                  step="any"
                  className={field}
                  value={outForm.approvedQty}
                  onChange={e => setOutForm({ ...outForm, approvedQty: e.target.value })}
                />
              </label>
              <label>
                Rejected / scrap qty
                <input
                  type="number"
                  min="0"
                  step="any"
                  className={field}
                  value={outForm.scrapQty}
                  onChange={e => setOutForm({ ...outForm, scrapQty: e.target.value })}
                />
              </label>
            </div>
            {outForm.checks.map((c, i) => (
              <div key={c.name} className="flex items-center justify-between text-sm">
                <span>{c.name}</span>
                <select
                  className="rounded-lg border border-slate-200 p-1.5"
                  value={c.result}
                  onChange={e =>
                    setOutForm({
                      ...outForm,
                      checks: outForm.checks.map((x, n) => (n === i ? { ...x, result: e.target.value } : x)),
                    })
                  }
                >
                  <option>PASS</option>
                  <option>FAIL</option>
                </select>
              </div>
            ))}
            <input
              placeholder="Reason for rejected / scrap units"
              className={field}
              value={outForm.reason}
              onChange={e => setOutForm({ ...outForm, reason: e.target.value })}
            />
            <input
              required
              placeholder="Supervisor / inspector sign-off (full name)"
              className={field}
              value={outForm.signature}
              onChange={e => setOutForm({ ...outForm, signature: e.target.value })}
            />
            <div className="flex justify-end gap-2">
              <button type="button" className={`${btn} btn-ghost`} onClick={() => setOutputModalOpen(false)}>
                Cancel
              </button>
              <button className={`${btn} btn-success`}>Save Output to Production</button>
            </div>
          </form>
        </div>
      )}

      {/* SFG Lot QC Modal */}
      {qc && (
        <div className="modal-overlay">
          <form
            className="w-full max-w-md space-y-3 modal"
            onSubmit={e => {
              e.preventDefault();
              run(async () => {
                await api(`/api/sfg/${qc.lot._id}/qc`, 'POST', {
                  rejectedQty: Number(qc.rejectedQty) || 0,
                  reason: qc.reason,
                  signature: qc.signature,
                });
                setQc(null);
              }, 'SFG lot checked. Approved units stay in SFG store; rejects moved to SFG reject store.');
            }}
          >
            <h2>Quality check · {qc.lot.batchCode}</h2>
            <p className="text-sm text-slate-500">
              {qc.lot.product?.name} · {qc.lot.remainingQty} unit(s) after {qc.lot.stageName}. Units not rejected are approved.
            </p>
            <label className="lbl">
              Units to reject
              <input
                type="number"
                min="0"
                max={qc.lot.remainingQty}
                step="any"
                className={field}
                value={qc.rejectedQty}
                onChange={e => setQc({ ...qc, rejectedQty: e.target.value })}
              />
            </label>
            {Number(qc.rejectedQty) > 0 && (
              <label className="lbl">
                Reason for rejection
                <input
                  required
                  className={field}
                  value={qc.reason}
                  onChange={e => setQc({ ...qc, reason: e.target.value })}
                />
              </label>
            )}
            <label className="lbl">
              Supervisor / inspector signature
              <input
                required
                className={field}
                value={qc.signature}
                onChange={e => setQc({ ...qc, signature: e.target.value })}
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" className={`${btn} btn-ghost`} onClick={() => setQc(null)}>
                Cancel
              </button>
              <button className={`${btn} btn-primary`}>Record decision</button>
            </div>
          </form>
        </div>
      )}

      {/* Re-issue SFG Modal */}
      {reissue &&
        (() => {
          const lotProduct = String(reissue.lot.product?._id || reissue.lot.product);
          const targets = orders.filter(
            o =>
              String(o.product?._id || o.product) === lotProduct &&
              o._id !== String(reissue.lot.workOrder) &&
              ['PLANNED', 'IN_PROGRESS'].includes(o.status) &&
              (o.stages || []).length > (reissue.lot.stageSeq ?? 0)
          );
          const target = targets.find(o => o._id === reissue.workOrderId);
          const firstTargetStage = target?.stages?.[0];
          const waiting = firstTargetStage
            ? (firstTargetStage.inQty ?? 0) - (firstTargetStage.good ?? 0) - (firstTargetStage.scrap ?? 0)
            : 0;
          return (
            <div className="modal-overlay">
              <form
                className="w-full max-w-md space-y-3 modal"
                onSubmit={e => {
                  e.preventDefault();
                  run(async () => {
                    await api(`/api/sfg/${reissue.lot._id}/reissue`, 'POST', {
                      workOrderId: reissue.workOrderId,
                      quantity: Number(reissue.quantity),
                    });
                    setReissue(null);
                  }, 'Units re-issued as Input to target work order.');
                }}
              >
                <h2>Re-issue {reissue.lot.batchCode}</h2>
                <p className="text-sm text-slate-500">
                  {reissue.lot.product?.name} · {reissue.lot.remainingQty} unit(s) after {reissue.lot.stageName}.
                </p>
                <label className="lbl">
                  Target work order
                  <select
                    required
                    className={field}
                    value={reissue.workOrderId}
                    onChange={e => {
                      const t = targets.find(o => o._id === e.target.value);
                      const firstStage = t?.stages?.[0];
                      const room = firstStage
                        ? Math.max(0, (firstStage.inQty ?? 0) - (firstStage.good ?? 0) - (firstStage.scrap ?? 0))
                        : reissue.lot.remainingQty;
                      setReissue({
                        ...reissue,
                        workOrderId: e.target.value,
                        quantity: String(Math.min(reissue.lot.remainingQty, room)),
                      });
                    }}
                  >
                    <option value="">Select…</option>
                    {targets.map(o => (
                      <option key={o._id} value={o._id}>
                        {o.woNumber} · {o.quantity} units · {o.status}
                      </option>
                    ))}
                  </select>
                </label>
                {!targets.length && (
                  <p className="text-xs text-amber-700">
                    No other open work order for this product has a routing with a stage after {reissue.lot.stageName}.
                  </p>
                )}
                {target &&
                  (waiting > 0 ? (
                    <p className="text-xs text-slate-500">
                      {waiting} unit(s) are waiting at the target&apos;s first stage; re-issued units replace them.
                    </p>
                  ) : (
                    <p className="text-xs text-red-600">
                      Nothing is waiting at the target&apos;s first stage, so it cannot take re-issued units.
                    </p>
                  ))}
                <label className="lbl">
                  Quantity
                  <input
                    required
                    type="number"
                    min="0"
                    step="any"
                    max={target ? Math.min(reissue.lot.remainingQty, waiting) : reissue.lot.remainingQty}
                    className={field}
                    value={reissue.quantity}
                    onChange={e => setReissue({ ...reissue, quantity: e.target.value })}
                  />
                </label>
                <div className="flex justify-end gap-2">
                  <button type="button" className={`${btn} btn-ghost`} onClick={() => setReissue(null)}>
                    Cancel
                  </button>
                  <button
                    className={`${btn} btn-primary`}
                    disabled={!reissue.workOrderId || !(Number(reissue.quantity) > 0) || (!!target && waiting <= 0)}
                  >
                    Re-issue Input
                  </button>
                </div>
              </form>
            </div>
          );
        })()}
    </div>
  );
}

export default function WipPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading Production Flow…</div>}>
      <ProductionExecutionContent />
    </Suspense>
  );
}
