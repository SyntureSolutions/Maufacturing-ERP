'use client';

import type { DCItemWiseRow, DCPartyWiseRow, DCRegisterRow, DCReportType } from '@/lib/deliveryChallanReports';
import type { CompanyPrintInfo } from '@/components/reports/OfficialSalesReportPrint';

interface OfficialDCReportPrintProps {
  reportType: DCReportType;
  reportTitle: string;
  from: string;
  to: string;
  statusLabel: string;
  pendingOnly: boolean;
  customerLabel?: string;
  productLabel?: string;
  reasonLabel?: string;
  searchQuery?: string;
  company?: CompanyPrintInfo;
  generatedBy?: string;
  generatedAt?: string;
  preview?: boolean;
  rows: unknown[];
  summary: Record<string, number>;
}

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

export default function OfficialDCReportPrint({
  reportType,
  reportTitle,
  from,
  to,
  statusLabel,
  pendingOnly,
  customerLabel,
  productLabel,
  reasonLabel,
  searchQuery,
  company,
  generatedBy,
  generatedAt,
  preview = false,
  rows,
  summary,
}: OfficialDCReportPrintProps) {
  const coName = company?.legalName || 'Prodexa Manufacturing ERP';
  const printedAt = generatedAt || '—';

  const kpis: [string, string][] =
    reportType === 'item-wise'
      ? [
          ['Distinct Items', String(summary.itemCount ?? 0)],
          ['Total Qty Dispatched', qtyFmt(summary.totalQuantity)],
          ['Pending Invoice Qty', qtyFmt(summary.pendingQuantity)],
          ['Total Taxable', `₹${inr(summary.totalTaxable)}`],
          ['Pending Invoice Value', `₹${inr(summary.pendingTaxable)}`],
        ]
      : reportType === 'party-wise'
        ? [
            ['Parties Dispatched', String(summary.partyCount ?? 0)],
            ['Total Challans', String(summary.challanCount ?? 0)],
            ['Pending / Invoiced', `${summary.pendingCount ?? 0} / ${summary.invoicedCount ?? 0}`],
            ['Total Taxable', `₹${inr(summary.totalTaxable)}`],
            ['Pending Invoice Value', `₹${inr(summary.pendingTaxable)}`],
          ]
        : [
            ['Total Challans', String(summary.challanCount ?? 0)],
            ['Pending Invoice (Open)', String(summary.pendingCount ?? 0)],
            ['Converted to Invoice', String(summary.invoicedCount ?? 0)],
            ['Total Taxable', `₹${inr(summary.totalTaxable)}`],
            ['Pending Invoice Value', `₹${inr(summary.pendingTaxable)}`],
          ];

  const th =
    'border border-slate-400 bg-[#edf2f7] px-1.5 py-1.5 text-left text-[8.5px] font-bold uppercase tracking-tight text-[#16243f] leading-tight';
  const thR = `${th} text-right`;
  const td =
    'border border-slate-300 px-1.5 py-1.5 text-[9px] text-slate-900 align-top leading-snug break-words';
  const tdR = `${td} text-right tabular-nums whitespace-nowrap`;
  const tf =
    'border border-slate-400 bg-[#f1f5f9] px-1.5 py-1.5 text-[9px] font-bold text-[#16243f] leading-snug';
  const tfR = `${tf} text-right tabular-nums whitespace-nowrap`;

  const reportContent = (
    <div className="w-full text-slate-900 font-sans">
      {/* Official Company Letterhead */}
      <div className="border-b-2 border-[#16243f] pb-2.5 mb-3">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-0.5 max-w-[58%]">
            <div className="text-[16px] font-extrabold tracking-tight text-[#16243f] uppercase leading-tight">
              {coName}
            </div>
            {company?.address && (
              <div className="text-[9.5px] text-slate-700 leading-snug">{company.address}</div>
            )}
            <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[9px] text-slate-700 pt-0.5">
              {company?.gstin && (
                <span>
                  <strong>GSTIN:</strong> {company.gstin}
                </span>
              )}
              {company?.pan && (
                <span>
                  <strong>PAN:</strong> {company.pan}
                </span>
              )}
              {company?.phone && (
                <span>
                  <strong>Ph:</strong> {company.phone}
                </span>
              )}
              {company?.email && (
                <span>
                  <strong>Email:</strong> {company.email}
                </span>
              )}
            </div>
          </div>

          <div className="text-right space-y-0.5 max-w-[42%]">
            <div className="inline-block border-b-2 border-[#f56a0a] pb-0.5 text-[12px] font-extrabold uppercase tracking-wide text-[#16243f]">
              {reportTitle}
            </div>
            <div className="text-[9.5px] text-slate-800 pt-0.5">
              <strong>Period:</strong> {fmtDate(from)} to {fmtDate(to)}
            </div>
            <div className="text-[9px] text-slate-700">
              <strong>Status:</strong> {pendingOnly ? 'Pending Invoice Only (Uninvoiced)' : statusLabel}
              {reasonLabel ? ` · Reason: ${reasonLabel}` : ''}
              {customerLabel ? ` · Party: ${customerLabel}` : ''}
              {productLabel ? ` · Item: ${productLabel}` : ''}
              {searchQuery ? ` · Search: "${searchQuery}"` : ''}
            </div>
            <div className="text-[9px] text-slate-600">
              <strong>Generated:</strong> {printedAt}
              {generatedBy ? ` · By: ${generatedBy}` : ''}
            </div>
          </div>
        </div>
      </div>

      {/* Ruled Executive Summary Strip */}
      <div className="grid grid-cols-5 gap-1.5 mb-3">
        {kpis.map(([label, value]) => (
          <div key={label} className="border border-slate-300 bg-[#fafbfd] px-2 py-1.5">
            <div className="text-[7.5px] font-bold uppercase tracking-wider text-slate-500 truncate">
              {label}
            </div>
            <div className="text-[11px] font-extrabold text-[#16243f] tabular-nums mt-0.5 truncate">
              {value}
            </div>
          </div>
        ))}
      </div>

      {/* 1. Delivery Challan Register */}
      {reportType === 'dc-register' && (
        <table className="print-table w-full table-fixed border-collapse">
          <colgroup>
            <col style={{ width: '10%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '17%' }} />
            <col style={{ width: '18%' }} />
            <col style={{ width: '15%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '11%' }} />
          </colgroup>
          <thead>
            <tr>
              <th className={th}>Date</th>
              <th className={th}>Challan / SO</th>
              <th className={th}>Customer</th>
              <th className={th}>Items Dispatched</th>
              <th className={th}>Transport / LR</th>
              <th className={thR}>Qty</th>
              <th className={thR}>Taxable</th>
              <th className={th}>Invoice Status</th>
            </tr>
          </thead>
          <tbody>
            {(rows as DCRegisterRow[]).map(r => (
              <tr key={r.challanId}>
                <td className={`${td} whitespace-nowrap`}>{fmtDate(r.date)}</td>
                <td className={td}>
                  <div className="font-semibold">{r.number}</div>
                  <div className="text-[8px] text-slate-500">
                    {[r.soNumber, r.reasonLabel].filter(Boolean).join(' · ')}
                  </div>
                </td>
                <td className={td}>
                  <div className="font-medium">{r.customerName}</div>
                  {r.customerGstin && <div className="text-[8px] text-slate-500">{r.customerGstin}</div>}
                </td>
                <td className={td}>{r.itemsSummary}</td>
                <td className={td}>
                  {[r.transporterName, r.vehicleNo, r.lrNo ? `LR ${r.lrNo}` : ''].filter(Boolean).join(' · ') || '—'}
                </td>
                <td className={tdR}>{qtyFmt(r.totalQuantity)}</td>
                <td className={`${tdR} font-semibold`}>{inr(r.totalTaxable)}</td>
                <td className={td}>
                  {r.pendingInvoice ? (
                    <>
                      <div className="font-bold text-[#b26a00]">PENDING INV</div>
                      <div className="text-[7.5px] text-slate-500">{r.daysPending}d open</div>
                    </>
                  ) : (
                    <>
                      <div className="font-semibold">{r.status}</div>
                      {r.invoiceNumber && <div className="text-[8px] text-slate-500">{r.invoiceNumber}</div>}
                    </>
                  )}
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={8} className={`${td} text-center py-6 text-slate-500`}>
                  No delivery challans found for the selected criteria.
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={5} className={tf}>
                  Total ({summary.challanCount} challans · {summary.pendingCount} pending invoice)
                </td>
                <td className={tfR}>{qtyFmt(summary.totalQuantity)}</td>
                <td className={tfR}>₹{inr(summary.totalTaxable)}</td>
                <td className={tf}>Pend: ₹{inr(summary.pendingTaxable)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      )}

      {/* 2. Item-wise Delivery Challan Register */}
      {reportType === 'item-wise' && (
        <table className="print-table w-full table-fixed border-collapse">
          <colgroup>
            <col style={{ width: '5%' }} />
            <col style={{ width: '25%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '11%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '11%' }} />
            <col style={{ width: '11%' }} />
          </colgroup>
          <thead>
            <tr>
              <th className={th}>#</th>
              <th className={th}>Item / SKU / HSN</th>
              <th className={thR}>DCs</th>
              <th className={thR}>Total Qty</th>
              <th className={thR}>Pending Qty</th>
              <th className={thR}>Invoiced Qty</th>
              <th className={thR}>Avg Rate</th>
              <th className={thR}>Pending Val</th>
              <th className={thR}>Total Val</th>
            </tr>
          </thead>
          <tbody>
            {(rows as DCItemWiseRow[]).map((r, i) => (
              <tr key={r.key}>
                <td className={td}>{i + 1}</td>
                <td className={td}>
                  <div className="font-semibold">{r.itemName}</div>
                  <div className="text-[8px] text-slate-500">
                    {[r.sku, r.hsnCode ? `HSN ${r.hsnCode}` : '', `${r.partyCount} parties`].filter(Boolean).join(' · ')}
                  </div>
                </td>
                <td className={tdR}>
                  <div>{r.challanCount}</div>
                  {r.pendingChallanCount > 0 && (
                    <div className="text-[7.5px] text-[#b26a00]">{r.pendingChallanCount} pend</div>
                  )}
                </td>
                <td className={tdR}>
                  {qtyFmt(r.totalQuantity)} {r.uom}
                </td>
                <td className={`${tdR} font-semibold text-[#b26a00]`}>
                  {qtyFmt(r.pendingQuantity)} {r.uom}
                </td>
                <td className={tdR}>
                  {qtyFmt(r.invoicedQuantity)} {r.uom}
                </td>
                <td className={tdR}>{inr(r.avgRate)}</td>
                <td className={`${tdR} font-semibold text-[#b26a00]`}>{inr(r.pendingTaxable)}</td>
                <td className={`${tdR} font-bold`}>{inr(r.totalTaxable)}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={9} className={`${td} text-center py-6 text-slate-500`}>
                  No dispatched items found for the selected criteria.
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={3} className={tf}>
                  Total ({summary.itemCount} items)
                </td>
                <td className={tfR}>{qtyFmt(summary.totalQuantity)}</td>
                <td className={tfR}>{qtyFmt(summary.pendingQuantity)}</td>
                <td className={tfR}>{qtyFmt(summary.invoicedQuantity)}</td>
                <td className={tfR}>—</td>
                <td className={tfR}>₹{inr(summary.pendingTaxable)}</td>
                <td className={tfR}>₹{inr(summary.totalTaxable)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      )}

      {/* 3. Party-wise Delivery Challan Register */}
      {reportType === 'party-wise' && (
        <div className="space-y-3">
          {(rows as DCPartyWiseRow[]).map((party, pIdx) => (
            <div key={party.customerId || party.customerName} className="break-inside-avoid">
              <div className="flex items-center justify-between border border-slate-400 border-b-0 bg-[#edf2f7] px-2.5 py-1 text-[9.5px]">
                <div>
                  <strong className="text-[#16243f]">
                    {pIdx + 1}. {party.customerName}
                  </strong>
                  {(party.customerCode || party.customerGstin || party.customerCity) && (
                    <span className="ml-2 text-slate-600">
                      ({[party.customerCode, party.customerGstin ? `GSTIN: ${party.customerGstin}` : '', party.customerCity].filter(Boolean).join(' · ')})
                    </span>
                  )}
                </div>
                <div className="font-bold text-[#16243f] tabular-nums">
                  {party.challanCount} DCs ({party.pendingCount} pending) · Pending: ₹{inr(party.pendingTaxable)} · Total: ₹{inr(party.totalTaxable)}
                </div>
              </div>
              <table className="print-table w-full table-fixed border-collapse">
                <colgroup>
                  <col style={{ width: '13%' }} />
                  <col style={{ width: '11%' }} />
                  <col style={{ width: '14%' }} />
                  <col style={{ width: '26%' }} />
                  <col style={{ width: '8%' }} />
                  <col style={{ width: '12%' }} />
                  <col style={{ width: '16%' }} />
                </colgroup>
                <thead>
                  <tr>
                    <th className={th}>Challan No</th>
                    <th className={th}>Date</th>
                    <th className={th}>SO / Reason</th>
                    <th className={th}>Transport / Vehicle / LR</th>
                    <th className={thR}>Qty</th>
                    <th className={thR}>Taxable</th>
                    <th className={th}>Invoice Status</th>
                  </tr>
                </thead>
                <tbody>
                  {party.challans.map(ch => (
                    <tr key={ch.challanId}>
                      <td className={`${td} font-semibold`}>{ch.number}</td>
                      <td className={`${td} whitespace-nowrap`}>{fmtDate(ch.date)}</td>
                      <td className={td}>
                        <div>{ch.soNumber || '—'}</div>
                        <div className="text-[8px] text-slate-500">{ch.reasonLabel}</div>
                      </td>
                      <td className={td}>
                        {[ch.transporterName, ch.vehicleNo, ch.lrNo ? `LR ${ch.lrNo}` : ''].filter(Boolean).join(' · ') || '—'}
                      </td>
                      <td className={tdR}>{qtyFmt(ch.totalQuantity)}</td>
                      <td className={tdR}>{inr(ch.totalTaxable)}</td>
                      <td className={td}>
                        {ch.pendingInvoice ? (
                          <span className="font-bold text-[#b26a00]">PENDING ({ch.daysPending}d)</span>
                        ) : (
                          <>
                            <div className="font-medium">{ch.status}</div>
                            {ch.invoiceNumber && <div className="text-[8px] text-slate-500">{ch.invoiceNumber}</div>}
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
          {!rows.length && (
            <div className="border border-slate-300 py-6 text-center text-[10px] text-slate-500">
              No delivery challans found for the selected criteria.
            </div>
          )}
          {rows.length > 0 && (
            <div className="flex justify-between border border-slate-400 bg-[#f1f5f9] px-3 py-1.5 text-[10px] font-bold text-[#16243f]">
              <span>
                Grand Total ({summary.partyCount} Parties · {summary.challanCount} Challans)
              </span>
              <span className="tabular-nums">
                Pending: {summary.pendingCount} (₹{inr(summary.pendingTaxable)}) · Invoiced: {summary.invoicedCount} · Total: ₹{inr(summary.totalTaxable)}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Official Signatory Footer */}
      <div className="mt-6 pt-3 border-t border-slate-300 flex items-end justify-between text-[9px] text-slate-600 break-inside-avoid">
        <div>
          <div className="font-semibold text-[#16243f]">{coName}</div>
          <div>Computer-generated official dispatch report · Subject to standard accounting verification</div>
        </div>
        <div className="flex gap-6 text-center">
          <div className="min-w-[95px]">
            <div className="h-6 border-b border-slate-400 mb-1" />
            <div>Prepared By</div>
          </div>
          <div className="min-w-[95px]">
            <div className="h-6 border-b border-slate-400 mb-1" />
            <div>Dispatch Verified</div>
          </div>
          <div className="min-w-[95px]">
            <div className="h-6 border-b border-slate-400 mb-1" />
            <div>Authorised Signatory</div>
          </div>
        </div>
      </div>
    </div>
  );

  if (preview) {
    return reportContent;
  }

  return (
    <div className="hidden print-only">
      <table className="px-print-frame">
        <thead className="px-print-frame__margin-top">
          <tr>
            <td className="px-print-frame__spacer" />
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="px-print-frame__body">{reportContent}</td>
          </tr>
        </tbody>
        <tfoot className="px-print-frame__margin-bottom">
          <tr>
            <td className="px-print-frame__spacer" />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
