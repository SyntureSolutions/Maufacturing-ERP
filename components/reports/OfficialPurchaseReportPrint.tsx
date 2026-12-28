'use client';

import type {
  DateWisePurchaseRow,
  ExpensePurchaseRow,
  GRNZoomRow,
  ItemWiseGRNRow,
  ItemWisePurchaseRow,
  PartyWiseGRNRow,
  POVsGRNRow,
  POZoomRow,
  PurchaseRegisterRow,
  PurchaseReportType,
  PurchaseReturnRow,
  PurchaseTaxDetailRow,
  PurchaseTaxSummaryRow,
} from '@/lib/purchaseReports';
import type { CompanyPrintInfo } from '@/components/reports/OfficialSalesReportPrint';

interface OfficialPurchaseReportPrintProps {
  reportType: PurchaseReportType;
  reportTitle: string;
  from: string;
  to: string;
  statusLabel: string;
  sourceLabel?: string;
  varianceLabel?: string;
  supplierLabel?: string;
  productLabel?: string;
  searchQuery?: string;
  company?: CompanyPrintInfo;
  generatedBy?: string;
  generatedAt?: string;
  preview?: boolean;
  selectedPo?: POZoomRow | null;
  selectedGrn?: GRNZoomRow | null;
  rows: unknown[];
  detailRows?: PurchaseTaxDetailRow[];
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

export default function OfficialPurchaseReportPrint({
  reportType,
  reportTitle,
  from,
  to,
  statusLabel,
  sourceLabel,
  varianceLabel,
  supplierLabel,
  productLabel,
  searchQuery,
  company,
  generatedBy,
  generatedAt,
  preview = false,
  selectedPo,
  selectedGrn,
  rows,
  detailRows,
  summary,
}: OfficialPurchaseReportPrintProps) {
  const coName = company?.legalName || 'Prodexa Manufacturing ERP';
  const printedAt = generatedAt || '—';

  const kpis: [string, string][] =
    reportType === 'purchase-return'
      ? [
          ['Return Docs / Notes', String(summary.returnCount ?? 0)],
          ['Suppliers', String(summary.supplierCount ?? 0)],
          ['Returned Qty', qtyFmt(summary.totalQuantity)],
          ['Base Value', `₹${inr(summary.taxableAmount)}`],
          ['Total Return Value', `₹${inr(summary.totalAmount)}`],
        ]
      : reportType === 'expense-purchase'
        ? [
            ['Expense Docs', String(summary.docCount ?? 0)],
            ['Parties / Vendors', String(summary.partyCount ?? 0)],
            ['Taxable Value', `₹${inr(summary.taxableValue)}`],
            ['GST Input Tax', `₹${inr(summary.gstAmount)}`],
            ['Total Expenses', `₹${inr(summary.totalAmount)}`],
          ]
        : reportType === 'purchase-tax'
          ? [
              ['Tax Categories', String(summary.slabCount ?? 0)],
              ['Purchase Docs', String(summary.docCount ?? 0)],
              ['Taxable Value', `₹${inr(summary.taxableValue)}`],
              ['Total Input GST', `₹${inr(summary.totalTax)}`],
              ['Net ITC Available', `₹${inr(summary.netItcAvailable ?? summary.totalTax)}`],
            ]
          : reportType === 'po-zoom'
          ? selectedPo
            ? [
                ['PO Number', selectedPo.poNumber],
                ['Order Status', selectedPo.status.replace('_', ' ')],
                ['Ordered / Recv', `${qtyFmt(selectedPo.orderedQty)} / ${qtyFmt(selectedPo.receivedQty)}`],
                ['Pending / Billed', `${qtyFmt(selectedPo.pendingQty)} / ${qtyFmt(selectedPo.billedQty)}`],
                ['Order Value', `₹${inr(selectedPo.totalAmount)}`],
              ]
            : [
                ['Matching POs', String(summary.poCount ?? 0)],
                ['Order Lines', String(summary.itemLines ?? 0)],
                ['Ordered Qty', qtyFmt(summary.orderedQty)],
                ['Received Qty', qtyFmt(summary.receivedQty)],
                ['Total Value', `₹${inr(summary.totalAmount)}`],
              ]
          : reportType === 'grn-zoom'
          ? selectedGrn
            ? [
                ['GRN No', selectedGrn.grnNumber],
                ['Status', selectedGrn.status.replace('_', ' ')],
                ['Line Items', String(selectedGrn.itemCount)],
                ['Received / Accepted', `${qtyFmt(selectedGrn.receivedQty)} / ${qtyFmt(selectedGrn.acceptedQty)}`],
                ['Receipt Value', `₹${inr(selectedGrn.totalValue)}`],
              ]
            : [
                ['Total GRNs', String(summary.grnCount ?? 0)],
                ['Item Lines', String(summary.itemLines ?? 0)],
                ['Received Qty', qtyFmt(summary.receivedQty)],
                ['Accepted Qty', qtyFmt(summary.acceptedQty)],
                ['Receipt Value', `₹${inr(summary.totalValue)}`],
              ]
          : reportType === 'grn-item-wise'
            ? [
                ['Distinct Items', String(summary.itemCount ?? 0)],
                ['Received Qty', qtyFmt(summary.receivedQty)],
                ['Accepted Qty', qtyFmt(summary.acceptedQty)],
                ['Rejected / Ret', qtyFmt(summary.rejectedQty)],
                ['Receipt Value', `₹${inr(summary.receivedValue)}`],
              ]
            : reportType === 'grn-party-wise'
              ? [
                  ['Suppliers', String(summary.supplierCount ?? 0)],
                  ['Total GRNs', String(summary.grnCount ?? 0)],
                  ['Received Qty', qtyFmt(summary.totalReceivedQty)],
                  ['Accepted Qty', qtyFmt(summary.totalAcceptedQty)],
                  ['Receipt Value', `₹${inr(summary.totalReceivedValue)}`],
                ]
              : reportType === 'po-vs-grn'
                ? [
                    ['Purchase Orders', String(summary.poCount ?? 0)],
                    ['Ordered Qty', qtyFmt(summary.orderedQty)],
                    ['Received Qty', qtyFmt(summary.receivedQty)],
                    ['Pending / Shortage', qtyFmt(summary.pendingQty)],
                    ['Excess Receipts', qtyFmt(summary.excessQty)],
                  ]
                : [
                    [
                      reportType === 'item-wise' ? 'Distinct Items' : 'Total Bills',
                      String(reportType === 'item-wise' ? (summary.itemCount ?? 0) : (summary.billCount ?? 0)),
                    ],
                    ['Total Quantity', qtyFmt(summary.totalQuantity)],
                    [
                      'Taxable Value',
                      `₹${inr(reportType === 'purchase-register' ? summary.lineTaxable : summary.taxableValue)}`,
                    ],
                    [
                      'Total GST Input',
                      `₹${inr(reportType === 'purchase-register' ? summary.lineTax : summary.taxAmount)}`,
                    ],
                    [
                      'Total Purchases',
                      `₹${inr(reportType === 'purchase-register' ? summary.billGrandTotal : summary.totalAmount)}`,
                    ],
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
              <strong>Status:</strong> {statusLabel}
              {sourceLabel ? ` · Source: ${sourceLabel}` : ''}
              {varianceLabel ? ` · Variance: ${varianceLabel}` : ''}
              {supplierLabel ? ` · Supplier: ${supplierLabel}` : ''}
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

      {/* 1. Purchase Register */}
      {reportType === 'purchase-register' && (
        <>
          <table className="print-table w-full table-fixed border-collapse">
            <colgroup>
              <col style={{ width: '9%' }} />
              <col style={{ width: '13%' }} />
              <col style={{ width: '17%' }} />
              <col style={{ width: '19%' }} />
              <col style={{ width: '8%' }} />
              <col style={{ width: '8%' }} />
              <col style={{ width: '9%' }} />
              <col style={{ width: '7%' }} />
              <col style={{ width: '10%' }} />
            </colgroup>
            <thead>
              <tr>
                <th className={th}>Date</th>
                <th className={th}>Bill / Ref</th>
                <th className={th}>Supplier</th>
                <th className={th}>Item / HSN</th>
                <th className={thR}>Qty</th>
                <th className={thR}>Rate</th>
                <th className={thR}>Taxable</th>
                <th className={thR}>Tax</th>
                <th className={thR}>Total</th>
              </tr>
            </thead>
            <tbody>
              {(rows as PurchaseRegisterRow[]).map((r, i) => (
                <tr key={`${r.billId}-${r.productId || i}-${i}`}>
                  <td className={`${td} whitespace-nowrap`}>{fmtDate(r.date)}</td>
                  <td className={td}>
                    <div className="font-semibold">{r.billNumber}</div>
                    <div className="text-[8px] text-slate-500">
                      {[r.vendorBillNumber ? `Supp: ${r.vendorBillNumber}` : '', r.poNumber, r.status]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </td>
                  <td className={td}>
                    <div className="font-medium">{r.supplierName}</div>
                    {r.supplierGstin && <div className="text-[8px] text-slate-500">{r.supplierGstin}</div>}
                  </td>
                  <td className={td}>
                    <div>{r.itemName}</div>
                    <div className="text-[8px] text-slate-500">
                      {[r.sku, r.hsnCode ? `HSN ${r.hsnCode}` : ''].filter(Boolean).join(' · ') || '—'}
                    </div>
                  </td>
                  <td className={tdR}>
                    {qtyFmt(r.quantity)} {r.uom}
                  </td>
                  <td className={tdR}>{inr(r.rate)}</td>
                  <td className={tdR}>{inr(r.taxableValue)}</td>
                  <td className={tdR}>{inr(r.taxAmount)}</td>
                  <td className={`${tdR} font-semibold`}>{inr(r.totalAmount)}</td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={9} className={`${td} text-center py-6 text-slate-500`}>
                    No purchase transactions found for the selected criteria.
                  </td>
                </tr>
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={4} className={tf}>
                    Total ({summary.lineCount} lines across {summary.billCount} bills)
                  </td>
                  <td className={tfR}>{qtyFmt(summary.totalQuantity)}</td>
                  <td className={tfR}>—</td>
                  <td className={tfR}>₹{inr(summary.lineTaxable)}</td>
                  <td className={tfR}>₹{inr(summary.lineTax)}</td>
                  <td className={tfR}>₹{inr(summary.lineTotal)}</td>
                </tr>
              </tfoot>
            )}
          </table>
          {(summary.billCharges > 0 || summary.billTcs > 0) && (
            <div className="mt-1.5 text-[9px] text-slate-700">
              Bill Grand Total Reconciliation: Line Total ₹{inr(summary.lineTotal)} + Charges ₹{inr(summary.billCharges)} + TCS ₹{inr(summary.billTcs)} ={' '}
              <strong>₹{inr(summary.billGrandTotal)}</strong>
            </div>
          )}
        </>
      )}

      {/* 2. Item-wise Purchase Register */}
      {reportType === 'item-wise' && (
        <table className="print-table w-full table-fixed border-collapse">
          <colgroup>
            <col style={{ width: '5%' }} />
            <col style={{ width: '26%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '11%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '9%' }} />
            <col style={{ width: '13%' }} />
            <col style={{ width: '7%' }} />
          </colgroup>
          <thead>
            <tr>
              <th className={th}>#</th>
              <th className={th}>Material / SKU / HSN</th>
              <th className={thR}>Bills</th>
              <th className={thR}>Qty Bought</th>
              <th className={thR}>Avg Rate</th>
              <th className={thR}>Taxable</th>
              <th className={thR}>Tax</th>
              <th className={thR}>Total Spend</th>
              <th className={thR}>Share</th>
            </tr>
          </thead>
          <tbody>
            {(rows as ItemWisePurchaseRow[]).map((r, i) => (
              <tr key={r.key}>
                <td className={td}>{i + 1}</td>
                <td className={td}>
                  <div className="font-semibold">{r.itemName}</div>
                  <div className="text-[8px] text-slate-500">
                    {[
                      r.sku,
                      r.hsnCode ? `HSN ${r.hsnCode}` : '',
                      `${r.supplierCount} supp`,
                      r.lastPurchasedDate ? `Last: ${fmtDate(r.lastPurchasedDate)}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                </td>
                <td className={tdR}>{r.billCount}</td>
                <td className={tdR}>
                  <div>
                    {qtyFmt(r.totalQuantity)} {r.uom}
                  </div>
                  {r.returnedQty > 0 && (
                    <div className="text-[7.5px] text-[#c53030]">Ret: {qtyFmt(r.returnedQty)}</div>
                  )}
                </td>
                <td className={tdR}>{inr(r.avgRate)}</td>
                <td className={tdR}>{inr(r.taxableValue)}</td>
                <td className={tdR}>{inr(r.taxAmount)}</td>
                <td className={`${tdR} font-bold`}>{inr(r.totalAmount)}</td>
                <td className={tdR}>{r.sharePct.toFixed(1)}%</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={9} className={`${td} text-center py-6 text-slate-500`}>
                  No item purchase history found for the selected criteria.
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
                <td className={tfR}>—</td>
                <td className={tfR}>₹{inr(summary.taxableValue)}</td>
                <td className={tfR}>₹{inr(summary.taxAmount)}</td>
                <td className={tfR}>₹{inr(summary.totalAmount)}</td>
                <td className={tfR}>100%</td>
              </tr>
            </tfoot>
          )}
        </table>
      )}

      {/* 3. Date-wise Purchase Register */}
      {reportType === 'date-wise' && (
        <table className="print-table w-full table-fixed border-collapse">
          <colgroup>
            <col style={{ width: '10%' }} />
            <col style={{ width: '14%' }} />
            <col style={{ width: '19%' }} />
            <col style={{ width: '13%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '8%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '9%' }} />
          </colgroup>
          <thead>
            <tr>
              <th className={th}>Date</th>
              <th className={th}>Bill / Vendor Ref</th>
              <th className={th}>Supplier</th>
              <th className={th}>PO / GRN Ref</th>
              <th className={thR}>Qty</th>
              <th className={thR}>Taxable</th>
              <th className={thR}>Tax</th>
              <th className={thR}>Total</th>
              <th className={thR}>Balance</th>
            </tr>
          </thead>
          <tbody>
            {(rows as DateWisePurchaseRow[]).map(r => (
              <tr key={r.billId}>
                <td className={`${td} whitespace-nowrap`}>{fmtDate(r.date)}</td>
                <td className={td}>
                  <div className="font-semibold">{r.billNumber}</div>
                  <div className="text-[8px] text-slate-500">
                    {[r.vendorBillNumber, r.status].filter(Boolean).join(' · ')}
                  </div>
                </td>
                <td className={td}>
                  <div className="font-medium">{r.supplierName}</div>
                  {r.supplierGstin && <div className="text-[8px] text-slate-500">{r.supplierGstin}</div>}
                </td>
                <td className={td}>
                  <div>{r.poNumber || '—'}</div>
                  {r.grnRefs && <div className="text-[8px] text-slate-500">{r.grnRefs}</div>}
                </td>
                <td className={tdR}>
                  <div>{qtyFmt(r.totalQuantity)}</div>
                  <div className="text-[7.5px] text-slate-500">{r.itemCount} items</div>
                </td>
                <td className={tdR}>{inr(r.taxableValue)}</td>
                <td className={tdR}>{inr(r.taxAmount)}</td>
                <td className={`${tdR} font-semibold`}>{inr(r.totalAmount)}</td>
                <td className={tdR}>
                  <div className={r.balanceDue > 0 ? 'font-semibold text-[#b26a00]' : ''}>{inr(r.balanceDue)}</div>
                  {r.amountPaid > 0 && <div className="text-[7.5px] text-slate-500">Pd: {inr(r.amountPaid)}</div>}
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={9} className={`${td} text-center py-6 text-slate-500`}>
                  No purchase bills found for the selected criteria.
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={4} className={tf}>
                  Total ({summary.billCount} bills)
                </td>
                <td className={tfR}>{qtyFmt(summary.totalQuantity)}</td>
                <td className={tfR}>₹{inr(summary.taxableValue)}</td>
                <td className={tfR}>₹{inr(summary.taxAmount)}</td>
                <td className={tfR}>₹{inr(summary.totalAmount)}</td>
                <td className={tfR}>₹{inr(summary.balanceDue)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      )}

      {/* 4. Expense Purchase Register */}
      {reportType === 'expense-purchase' && (
        <table className="print-table w-full table-fixed border-collapse">
          <colgroup>
            <col style={{ width: '9%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '17%' }} />
            <col style={{ width: '17%' }} />
            <col style={{ width: '14%' }} />
            <col style={{ width: '9%' }} />
            <col style={{ width: '8%' }} />
            <col style={{ width: '6%' }} />
            <col style={{ width: '8%' }} />
          </colgroup>
          <thead>
            <tr>
              <th className={th}>Date</th>
              <th className={th}>Doc / Ref</th>
              <th className={th}>Party / Vendor</th>
              <th className={th}>Expense Head</th>
              <th className={th}>Particulars</th>
              <th className={thR}>Taxable</th>
              <th className={thR}>GST</th>
              <th className={thR}>TDS</th>
              <th className={thR}>Total</th>
            </tr>
          </thead>
          <tbody>
            {(rows as ExpensePurchaseRow[]).map(r => (
              <tr key={r.rowId}>
                <td className={`${td} whitespace-nowrap`}>{fmtDate(r.date)}</td>
                <td className={td}>
                  <div className="font-semibold">{r.docNumber}</div>
                  <div className="text-[8px] text-slate-500">
                    {[r.vendorBillNumber, r.sourceLabel, r.status].filter(Boolean).join(' · ')}
                  </div>
                </td>
                <td className={td}>
                  <div className="font-medium">{r.partyName}</div>
                  {r.partyGstin && <div className="text-[8px] text-slate-500">{r.partyGstin}</div>}
                </td>
                <td className={td}>
                  <div>{r.expenseHead}</div>
                  <div className="text-[8px] text-slate-500">
                    {[r.hsnOrSac ? `HSN/SAC ${r.hsnOrSac}` : '', r.costCenter].filter(Boolean).join(' · ')}
                  </div>
                </td>
                <td className={td}>
                  <div>{r.description}</div>
                  <div className="text-[8px] text-slate-500">{r.paymentMode}</div>
                </td>
                <td className={tdR}>{inr(r.taxableValue)}</td>
                <td className={tdR}>
                  <div>{inr(r.gstAmount)}</div>
                  {r.gstPercent > 0 && <div className="text-[7.5px] text-slate-500">{r.gstPercent}%</div>}
                </td>
                <td className={tdR}>{r.tdsAmount > 0 ? inr(r.tdsAmount) : '—'}</td>
                <td className={`${tdR} font-semibold`}>{inr(r.totalAmount)}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={9} className={`${td} text-center py-6 text-slate-500`}>
                  No non-stock or expense purchases found for the selected criteria.
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={5} className={tf}>
                  Total ({summary.entryCount} entries across {summary.docCount} docs)
                </td>
                <td className={tfR}>₹{inr(summary.taxableValue)}</td>
                <td className={tfR}>₹{inr(summary.gstAmount)}</td>
                <td className={tfR}>{summary.tdsAmount > 0 ? `₹${inr(summary.tdsAmount)}` : '—'}</td>
                <td className={tfR}>₹{inr(summary.totalAmount)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      )}

      {/* 5. Purchase Return Register */}
      {reportType === 'purchase-return' && (
        <table className="print-table w-full table-fixed border-collapse">
          <colgroup>
            <col style={{ width: '10%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '16%' }} />
            <col style={{ width: '15%' }} />
            <col style={{ width: '11%' }} />
            <col style={{ width: '14%' }} />
            <col style={{ width: '6%' }} />
            <col style={{ width: '8%' }} />
            <col style={{ width: '8%' }} />
          </colgroup>
          <thead>
            <tr>
              <th className={th}>Return Date</th>
              <th className={th}>RTV / DN No</th>
              <th className={th}>Supplier</th>
              <th className={th}>Original Refs</th>
              <th className={th}>Reason</th>
              <th className={th}>Materials</th>
              <th className={thR}>Qty</th>
              <th className={thR}>Base / GST</th>
              <th className={thR}>Total</th>
            </tr>
          </thead>
          <tbody>
            {(rows as PurchaseReturnRow[]).map(r => (
              <tr key={r.returnId}>
                <td className={`${td} whitespace-nowrap`}>{fmtDate(r.returnDate)}</td>
                <td className={td}>
                  <div className="font-semibold">{r.returnNumber}</div>
                  <div className="text-[8px] text-slate-500">
                    {r.status}
                    {r.debitNoteNumber && r.debitNoteNumber !== r.returnNumber ? ` · ${r.debitNoteNumber}` : ''}
                  </div>
                </td>
                <td className={td}>
                  <div className="font-medium">{r.supplierName}</div>
                  {r.supplierGstin && <div className="text-[8px] text-slate-500">{r.supplierGstin}</div>}
                </td>
                <td className={td}>
                  <div>{r.billNumber || r.grnNumber || '—'}</div>
                  <div className="text-[8px] text-slate-500">
                    {[r.grnNumber && r.billNumber ? r.grnNumber : '', r.poNumber].filter(Boolean).join(' · ')}
                  </div>
                </td>
                <td className={td}>{r.reasonLabel}</td>
                <td className={td}>{r.productsSummary}</td>
                <td className={tdR}>
                  {qtyFmt(r.quantity)} {r.uom}
                </td>
                <td className={tdR}>
                  <div>{inr(r.taxableAmount)}</div>
                  <div className="text-[7.5px] text-slate-500">GST: {inr(r.gstAmount)}</div>
                </td>
                <td className={`${tdR} font-bold text-[#c53030]`}>{inr(r.totalAmount)}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={9} className={`${td} text-center py-6 text-slate-500`}>
                  No purchase returns or supplier debit notes found for the selected criteria.
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={6} className={tf}>
                  Total ({summary.returnCount} returns across {summary.supplierCount} suppliers)
                </td>
                <td className={tfR}>{qtyFmt(summary.totalQuantity)}</td>
                <td className={tfR}>
                  <div>₹{inr(summary.taxableAmount)}</div>
                  <div className="text-[7.5px] font-normal">GST: ₹{inr(summary.gstAmount)}</div>
                </td>
                <td className={tfR}>₹{inr(summary.totalAmount)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      )}

      {/* 5b. Purchase Order Zoom-In */}
      {reportType === 'po-zoom' && (
        selectedPo ? (
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2 text-[9px]">
              <div className="border border-slate-300 bg-[#fafbfd] p-2 space-y-0.5">
                <div className="text-[8px] font-bold uppercase text-slate-500">Supplier Details</div>
                <div className="text-[10.5px] font-bold text-[#16243f]">
                  {selectedPo.supplierName} {selectedPo.supplierCode ? `(${selectedPo.supplierCode})` : ''}
                </div>
                {selectedPo.supplierGstin && <div><strong>GSTIN:</strong> {selectedPo.supplierGstin}</div>}
                {(selectedPo.supplierAddress || selectedPo.supplierCity) && (
                  <div>{[selectedPo.supplierAddress, selectedPo.supplierCity].filter(Boolean).join(', ')}</div>
                )}
                {selectedPo.supplierPhone && <div><strong>Phone:</strong> {selectedPo.supplierPhone}</div>}
              </div>
              <div className="border border-slate-300 bg-[#fafbfd] p-2 space-y-0.5">
                <div className="text-[8px] font-bold uppercase text-slate-500">Order &amp; Fulfillment References</div>
                <div><strong>PO No:</strong> {selectedPo.poNumber} · <strong>Order Date:</strong> {fmtDate(selectedPo.orderDate)}</div>
                <div>
                  <strong>Expected:</strong> {fmtDate(selectedPo.expectedDeliveryDate)} · <strong>Source:</strong> {selectedPo.sourceType}
                </div>
                <div>
                  <strong>Status:</strong> {selectedPo.status} · <strong>Fill:</strong> {selectedPo.fulfillmentPct.toFixed(1)}%
                  {selectedPo.approvedByName ? ` · Appr: ${selectedPo.approvedByName}` : ''}
                </div>
                <div><strong>Linked GRNs:</strong> {selectedPo.grnNumbers || 'None yet'}</div>
                <div><strong>Linked Bills:</strong> {selectedPo.billNumbers || 'None yet'}</div>
              </div>
            </div>

            <table className="print-table w-full table-fixed border-collapse">
              <colgroup>
                <col style={{ width: '6%' }} />
                <col style={{ width: '28%' }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: '9%' }} />
                <col style={{ width: '9%' }} />
                <col style={{ width: '9%' }} />
                <col style={{ width: '9%' }} />
                <col style={{ width: '9%' }} />
                <col style={{ width: '11%' }} />
              </colgroup>
              <thead>
                <tr>
                  <th className={th}>Line</th>
                  <th className={th}>Material / SKU / HSN</th>
                  <th className={th}>Due Date</th>
                  <th className={thR}>Ordered</th>
                  <th className={thR}>Received</th>
                  <th className={thR}>Billed</th>
                  <th className={thR}>Pending</th>
                  <th className={thR}>Rate</th>
                  <th className={thR}>Line Total</th>
                </tr>
              </thead>
              <tbody>
                {selectedPo.items.map(it => (
                  <tr key={it.lineNo}>
                    <td className={td}>{it.lineNo}</td>
                    <td className={td}>
                      <div className="font-semibold">{it.itemName}</div>
                      <div className="text-[8px] text-slate-500">
                        {[it.sku, it.hsnCode ? `HSN ${it.hsnCode}` : '', it.discountPercent > 0 ? `Disc ${it.discountPercent}%` : ''].filter(Boolean).join(' · ')}
                      </div>
                    </td>
                    <td className={`${td} whitespace-nowrap`}>{fmtDate(it.deliveryDate)}</td>
                    <td className={`${tdR} font-semibold`}>{qtyFmt(it.orderedQty)} {it.uom}</td>
                    <td className={tdR}>{qtyFmt(it.receivedQty)}</td>
                    <td className={tdR}>{qtyFmt(it.billedQty)}</td>
                    <td className={`${tdR} ${it.pendingQty > 0 ? 'font-bold text-[#b26a00]' : ''}`}>
                      {it.pendingQty > 0 ? qtyFmt(it.pendingQty) : '—'}
                    </td>
                    <td className={tdR}>{inr(it.unitPrice)}</td>
                    <td className={`${tdR} font-semibold`}>{inr(it.totalPrice)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={3} className={tf}>Total ({selectedPo.itemCount} lines)</td>
                  <td className={tfR}>{qtyFmt(selectedPo.orderedQty)}</td>
                  <td className={tfR}>{qtyFmt(selectedPo.receivedQty)}</td>
                  <td className={tfR}>{qtyFmt(selectedPo.billedQty)}</td>
                  <td className={tfR}>{qtyFmt(selectedPo.pendingQty)}</td>
                  <td className={tfR} />
                  <td className={tfR}>₹{inr(selectedPo.totalAmount)}</td>
                </tr>
              </tfoot>
            </table>
            {(selectedPo.chargesTotal > 0 || selectedPo.notes) && (
              <div className="text-[8.5px] text-slate-600">
                {selectedPo.chargesTotal > 0 && (
                  <span>
                    <strong>Charges:</strong> {selectedPo.charges.map(c => `${c.label}: ₹${inr(c.amount)}`).join(', ')} ·{' '}
                  </span>
                )}
                {selectedPo.notes && <span><strong>Notes:</strong> {selectedPo.notes}</span>}
              </div>
            )}
          </div>
        ) : (
          <div className="border border-slate-300 p-6 text-center text-[9.5px] text-slate-500">
            No purchase orders found for the selected criteria.
          </div>
        )
      )}

      {/* 6. Goods Receipt Zoom-In */}
      {reportType === 'grn-zoom' && (
        selectedGrn ? (
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2 text-[9px]">
              <div className="border border-slate-300 bg-[#fafbfd] p-2 space-y-0.5">
                <div className="text-[8px] font-bold uppercase text-slate-500">Supplier Details</div>
                <div className="text-[10.5px] font-bold text-[#16243f]">
                  {selectedGrn.supplierName} {selectedGrn.supplierCode ? `(${selectedGrn.supplierCode})` : ''}
                </div>
                {selectedGrn.supplierGstin && <div><strong>GSTIN:</strong> {selectedGrn.supplierGstin}</div>}
                {selectedGrn.supplierAddress && <div>{selectedGrn.supplierAddress}</div>}
                {selectedGrn.supplierPhone && <div><strong>Phone:</strong> {selectedGrn.supplierPhone}</div>}
              </div>
              <div className="border border-slate-300 bg-[#fafbfd] p-2 space-y-0.5">
                <div className="text-[8px] font-bold uppercase text-slate-500">Receipt &amp; Gate References</div>
                <div><strong>GRN No:</strong> {selectedGrn.grnNumber} · <strong>Date:</strong> {fmtDate(selectedGrn.receiptDate)}</div>
                <div><strong>PO Ref:</strong> {selectedGrn.poNumber} · <strong>Gate Entry:</strong> {selectedGrn.gateEntryNo || '—'}</div>
                <div><strong>Challan No:</strong> {selectedGrn.vendorChallanNo || '—'} · <strong>Vehicle:</strong> {selectedGrn.vehicleNo || '—'}</div>
                <div>
                  <strong>Checklist:</strong>{' '}
                  {[
                    selectedGrn.checklist.quantityVerified ? 'Qty OK' : 'Qty Unchecked',
                    selectedGrn.checklist.packingIntact ? 'Packing Intact' : 'Packing Check',
                    selectedGrn.checklist.documentsVerified ? 'Docs Verified' : 'Docs Pending',
                  ].join(' · ')}
                </div>
                {(selectedGrn.linkedBills || selectedGrn.inspectedBy) && (
                  <div>
                    {selectedGrn.linkedBills ? <><strong>Bills:</strong> {selectedGrn.linkedBills} </> : null}
                    {selectedGrn.inspectedBy ? <><strong>QC:</strong> {selectedGrn.inspectedBy}</> : null}
                  </div>
                )}
              </div>
            </div>

            <table className="print-table w-full table-fixed border-collapse">
              <colgroup>
                <col style={{ width: '4%' }} />
                <col style={{ width: '24%' }} />
                <col style={{ width: '8%' }} />
                <col style={{ width: '8%' }} />
                <col style={{ width: '8%' }} />
                <col style={{ width: '8%' }} />
                <col style={{ width: '8%' }} />
                <col style={{ width: '9%' }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: '13%' }} />
              </colgroup>
              <thead>
                <tr>
                  <th className={th}>#</th>
                  <th className={th}>Item / SKU / HSN</th>
                  <th className={thR}>Ordered</th>
                  <th className={thR}>Received</th>
                  <th className={thR}>Accepted</th>
                  <th className={thR}>Scrap/Ret</th>
                  <th className={th}>QC</th>
                  <th className={thR}>Rate</th>
                  <th className={thR}>Value</th>
                  <th className={th}>Batch / Loc</th>
                </tr>
              </thead>
              <tbody>
                {selectedGrn.items.map(it => (
                  <tr key={it.lineIndex}>
                    <td className={td}>{it.lineIndex}</td>
                    <td className={td}>
                      <div className="font-semibold">{it.itemName}</div>
                      <div className="text-[8px] text-slate-500">
                        {[it.sku, it.hsnCode ? `HSN ${it.hsnCode}` : '', it.nonStock ? 'Non-Stock' : ''].filter(Boolean).join(' · ')}
                      </div>
                    </td>
                    <td className={tdR}>{it.orderedQty > 0 ? `${qtyFmt(it.orderedQty)} ${it.uom}` : '—'}</td>
                    <td className={`${tdR} font-semibold`}>{qtyFmt(it.receivedQty)} {it.uom}</td>
                    <td className={tdR}>{qtyFmt(it.acceptedQty)}</td>
                    <td className={tdR}>{it.scrapQty + it.returnQty > 0 ? qtyFmt(it.scrapQty + it.returnQty) : '—'}</td>
                    <td className={td}>{it.inspection}</td>
                    <td className={tdR}>{inr(it.unitPrice)}</td>
                    <td className={`${tdR} font-semibold`}>{inr(it.receivedValue)}</td>
                    <td className={td}>
                      <div className="text-[8px]">
                        {[it.supplierBatchNo ? `Batch: ${it.supplierBatchNo}` : '', it.expiryDate ? `Exp: ${fmtDate(it.expiryDate)}` : ''].filter(Boolean).join(' · ') || '—'}
                      </div>
                      {it.putAwayLocation && <div className="text-[7.5px] text-slate-500">{it.putAwayLocation}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={2} className={tf}>Total ({selectedGrn.itemCount} items)</td>
                  <td className={tfR}>{qtyFmt(selectedGrn.orderedQty)}</td>
                  <td className={tfR}>{qtyFmt(selectedGrn.receivedQty)}</td>
                  <td className={tfR}>{qtyFmt(selectedGrn.acceptedQty)}</td>
                  <td className={tfR}>{selectedGrn.rejectedQty > 0 ? qtyFmt(selectedGrn.rejectedQty) : '—'}</td>
                  <td colSpan={2} className={tf} />
                  <td className={tfR}>₹{inr(selectedGrn.totalValue)}</td>
                  <td className={tf} />
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <div className="border border-slate-300 p-6 text-center text-[9.5px] text-slate-500">
            No goods receipts found for the selected criteria.
          </div>
        )
      )}

      {/* 7. Item-wise Goods Receipt Register */}
      {reportType === 'grn-item-wise' && (
        <table className="print-table w-full table-fixed border-collapse">
          <colgroup>
            <col style={{ width: '5%' }} />
            <col style={{ width: '27%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '11%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '9%' }} />
            <col style={{ width: '8%' }} />
            <col style={{ width: '14%' }} />
            <col style={{ width: '9%' }} />
          </colgroup>
          <thead>
            <tr>
              <th className={th}>#</th>
              <th className={th}>Item / SKU / HSN</th>
              <th className={thR}>GRNs</th>
              <th className={thR}>Received</th>
              <th className={thR}>Accepted</th>
              <th className={thR}>Rej / Ret</th>
              <th className={thR}>Avg Rate</th>
              <th className={thR}>Receipt Value</th>
              <th className={thR}>Share</th>
            </tr>
          </thead>
          <tbody>
            {(rows as ItemWiseGRNRow[]).map((r, i) => (
              <tr key={r.key}>
                <td className={td}>{i + 1}</td>
                <td className={td}>
                  <div className="font-semibold">{r.itemName}</div>
                  <div className="text-[8px] text-slate-500">
                    {[r.sku, r.hsnCode ? `HSN ${r.hsnCode}` : '', `${r.supplierCount} supp`, r.lastReceiptDate ? `Last: ${fmtDate(r.lastReceiptDate)}` : ''].filter(Boolean).join(' · ')}
                  </div>
                </td>
                <td className={tdR}>{r.grnCount}</td>
                <td className={`${tdR} font-semibold`}>{qtyFmt(r.receivedQty)} {r.uom}</td>
                <td className={tdR}>{qtyFmt(r.acceptedQty)}</td>
                <td className={tdR}>{r.rejectedQty > 0 ? qtyFmt(r.rejectedQty) : '—'}</td>
                <td className={tdR}>{inr(r.avgRate)}</td>
                <td className={`${tdR} font-bold`}>{inr(r.receivedValue)}</td>
                <td className={tdR}>{r.sharePct.toFixed(1)}%</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={9} className={`${td} text-center py-6 text-slate-500`}>
                  No goods receipt history found for the selected criteria.
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={3} className={tf}>Total ({summary.itemCount} items)</td>
                <td className={tfR}>{qtyFmt(summary.receivedQty)}</td>
                <td className={tfR}>{qtyFmt(summary.acceptedQty)}</td>
                <td className={tfR}>{qtyFmt(summary.rejectedQty)}</td>
                <td className={tfR}>—</td>
                <td className={tfR}>₹{inr(summary.receivedValue)}</td>
                <td className={tfR}>100%</td>
              </tr>
            </tfoot>
          )}
        </table>
      )}

      {/* 8. Party-wise Goods Receipt Register */}
      {reportType === 'grn-party-wise' && (
        <table className="print-table w-full table-fixed border-collapse">
          <colgroup>
            <col style={{ width: '5%' }} />
            <col style={{ width: '28%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '11%' }} />
            <col style={{ width: '9%' }} />
            <col style={{ width: '13%' }} />
            <col style={{ width: '8%' }} />
          </colgroup>
          <thead>
            <tr>
              <th className={th}>#</th>
              <th className={th}>Supplier / GSTIN</th>
              <th className={thR}>GRNs</th>
              <th className={thR}>POs</th>
              <th className={thR}>Received Qty</th>
              <th className={thR}>Accepted Qty</th>
              <th className={thR}>Rej / Ret</th>
              <th className={thR}>Receipt Value</th>
              <th className={thR}>Share</th>
            </tr>
          </thead>
          <tbody>
            {(rows as PartyWiseGRNRow[]).map((r, i) => (
              <tr key={r.supplierId || r.supplierName}>
                <td className={td}>{i + 1}</td>
                <td className={td}>
                  <div className="font-semibold">{r.supplierName}</div>
                  <div className="text-[8px] text-slate-500">
                    {[r.supplierCode, r.supplierGstin, r.supplierCity, `${r.distinctItems} items`].filter(Boolean).join(' · ')}
                  </div>
                </td>
                <td className={tdR}>{r.grnCount}</td>
                <td className={tdR}>{r.poCount}</td>
                <td className={`${tdR} font-semibold`}>{qtyFmt(r.totalReceivedQty)}</td>
                <td className={tdR}>{qtyFmt(r.totalAcceptedQty)}</td>
                <td className={tdR}>{r.totalRejectedQty > 0 ? qtyFmt(r.totalRejectedQty) : '—'}</td>
                <td className={`${tdR} font-bold`}>{inr(r.totalReceivedValue)}</td>
                <td className={tdR}>{r.sharePct.toFixed(1)}%</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={9} className={`${td} text-center py-6 text-slate-500`}>
                  No supplier goods receipts found for the selected criteria.
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={2} className={tf}>Total ({summary.supplierCount} suppliers)</td>
                <td className={tfR}>{summary.grnCount}</td>
                <td className={tfR}>—</td>
                <td className={tfR}>{qtyFmt(summary.totalReceivedQty)}</td>
                <td className={tfR}>{qtyFmt(summary.totalAcceptedQty)}</td>
                <td className={tfR}>{qtyFmt(summary.totalRejectedQty)}</td>
                <td className={tfR}>₹{inr(summary.totalReceivedValue)}</td>
                <td className={tfR}>100%</td>
              </tr>
            </tfoot>
          )}
        </table>
      )}

      {/* 9. PO vs GRN Comparison Report */}
      {reportType === 'po-vs-grn' && (
        <table className="print-table w-full table-fixed border-collapse">
          <colgroup>
            <col style={{ width: '9%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '16%' }} />
            <col style={{ width: '21%' }} />
            <col style={{ width: '8%' }} />
            <col style={{ width: '8%' }} />
            <col style={{ width: '8%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '11%' }} />
          </colgroup>
          <thead>
            <tr>
              <th className={th}>PO Date</th>
              <th className={th}>PO No</th>
              <th className={th}>Supplier</th>
              <th className={th}>Material / SKU</th>
              <th className={thR}>Ordered</th>
              <th className={thR}>Received</th>
              <th className={thR}>Pending</th>
              <th className={thR}>Excess</th>
              <th className={th}>Status / GRNs</th>
            </tr>
          </thead>
          <tbody>
            {(rows as POVsGRNRow[]).map(r => (
              <tr key={r.rowId}>
                <td className={`${td} whitespace-nowrap`}>{fmtDate(r.orderDate)}</td>
                <td className={td}>
                  <div className="font-semibold">{r.poNumber}</div>
                  <div className="text-[8px] text-slate-500">{r.poStatus}</div>
                </td>
                <td className={td}>
                  <div className="font-medium">{r.supplierName}</div>
                  {r.supplierGstin && <div className="text-[8px] text-slate-500">{r.supplierGstin}</div>}
                </td>
                <td className={td}>
                  <div>{r.itemName}</div>
                  <div className="text-[8px] text-slate-500">{[r.sku, r.hsnCode ? `HSN ${r.hsnCode}` : ''].filter(Boolean).join(' · ')}</div>
                </td>
                <td className={tdR}>{qtyFmt(r.orderedQty)} {r.uom}</td>
                <td className={`${tdR} font-semibold`}>{qtyFmt(r.receivedQty)}</td>
                <td className={`${tdR} ${r.pendingQty > 0 ? 'font-bold text-[#b26a00]' : ''}`}>
                  {r.pendingQty > 0 ? qtyFmt(r.pendingQty) : '—'}
                </td>
                <td className={`${tdR} ${r.excessQty > 0 ? 'font-bold text-[#1a86e8]' : ''}`}>
                  {r.excessQty > 0 ? qtyFmt(r.excessQty) : '—'}
                </td>
                <td className={td}>
                  <div className="font-semibold">{r.deliveryStatus} ({r.fulfillmentPct.toFixed(0)}%)</div>
                  {r.grnNumbers && <div className="text-[7.5px] text-slate-500">{r.grnNumbers}</div>}
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={9} className={`${td} text-center py-6 text-slate-500`}>
                  No Purchase Order lines found for the selected criteria.
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={4} className={tf}>Total ({summary.lineCount} lines across {summary.poCount} POs)</td>
                <td className={tfR}>{qtyFmt(summary.orderedQty)}</td>
                <td className={tfR}>{qtyFmt(summary.receivedQty)}</td>
                <td className={tfR}>{qtyFmt(summary.pendingQty)}</td>
                <td className={tfR}>{qtyFmt(summary.excessQty)}</td>
                <td className={tf}>Short: {summary.shortageLineCount} · Exc: {summary.excessLineCount}</td>
              </tr>
            </tfoot>
          )}
        </table>
      )}

      {/* 10. Purchase Tax Summary & Detail */}
      {reportType === 'purchase-tax' && (
        <div className="space-y-3">
          <div>
            <div className="text-[9.5px] font-bold uppercase tracking-wide text-[#16243f] mb-1">
              A. Tax Summary (Grouped by Category &amp; Rate)
            </div>
            <table className="print-table w-full table-fixed border-collapse">
              <colgroup>
                <col style={{ width: '5%' }} />
                <col style={{ width: '25%' }} />
                <col style={{ width: '6%' }} />
                <col style={{ width: '13%' }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: '9%' }} />
                <col style={{ width: '12%' }} />
              </colgroup>
              <thead>
                <tr>
                  <th className={th}>#</th>
                  <th className={th}>Tax Category / Supply Type</th>
                  <th className={thR}>Docs</th>
                  <th className={thR}>Taxable Value</th>
                  <th className={thR}>CGST</th>
                  <th className={thR}>SGST</th>
                  <th className={thR}>IGST</th>
                  <th className={thR}>Exp GST</th>
                  <th className={thR}>Total ITC</th>
                </tr>
              </thead>
              <tbody>
                {(rows as PurchaseTaxSummaryRow[]).map((r, i) => (
                  <tr key={r.key}>
                    <td className={td}>{i + 1}</td>
                    <td className={td}>
                      <div className="font-semibold">{r.categoryLabel}</div>
                      <div className="text-[8px] text-slate-500">
                        {r.lineCount} lines · {r.supplierCount} vendors · Share {r.shareOfTaxPct.toFixed(1)}%
                      </div>
                    </td>
                    <td className={tdR}>{r.docCount}</td>
                    <td className={tdR}>{inr(r.taxableValue)}</td>
                    <td className={tdR}>{inr(r.cgstAmount)}</td>
                    <td className={tdR}>{inr(r.sgstAmount)}</td>
                    <td className={tdR}>{inr(r.igstAmount)}</td>
                    <td className={tdR}>{inr(r.expenseGstAmount)}</td>
                    <td className={`${tdR} font-bold`}>{inr(r.totalTax)}</td>
                  </tr>
                ))}
                {!rows.length && (
                  <tr>
                    <td colSpan={9} className={`${td} text-center py-5 text-slate-500`}>
                      No purchase tax records found for the selected criteria.
                    </td>
                  </tr>
                )}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={2} className={tf}>Total ({summary.slabCount} categories · {summary.docCount} docs)</td>
                    <td className={tfR}>{summary.docCount}</td>
                    <td className={tfR}>₹{inr(summary.taxableValue)}</td>
                    <td className={tfR}>₹{inr(summary.cgstAmount)}</td>
                    <td className={tfR}>₹{inr(summary.sgstAmount)}</td>
                    <td className={tfR}>₹{inr(summary.igstAmount)}</td>
                    <td className={tfR}>₹{inr(summary.expenseGstAmount)}</td>
                    <td className={tfR}>₹{inr(summary.totalTax)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
            {summary.debitNoteTaxReversal > 0 && (
              <div className="mt-1 text-[9px] text-slate-700">
                Posted Debit Note ITC Reversal: ₹{inr(summary.debitNoteTaxReversal)} (on Taxable ₹{inr(summary.debitNoteTaxable)}) ·{' '}
                <strong>Net ITC Available: ₹{inr(summary.netItcAvailable)}</strong>
              </div>
            )}
          </div>

          {detailRows && detailRows.length > 0 && (
            <div>
              <div className="text-[9.5px] font-bold uppercase tracking-wide text-[#16243f] mb-1">
                B. Purchase Tax Detail Register ({detailRows.length} entries)
              </div>
              <table className="print-table w-full table-fixed border-collapse">
                <colgroup>
                  <col style={{ width: '9%' }} />
                  <col style={{ width: '12%' }} />
                  <col style={{ width: '17%' }} />
                  <col style={{ width: '17%' }} />
                  <col style={{ width: '13%' }} />
                  <col style={{ width: '10%' }} />
                  <col style={{ width: '10%' }} />
                  <col style={{ width: '12%' }} />
                </colgroup>
                <thead>
                  <tr>
                    <th className={th}>Date</th>
                    <th className={th}>Doc / Ref</th>
                    <th className={th}>Supplier / Vendor</th>
                    <th className={th}>Item / Expense Head</th>
                    <th className={th}>Tax Category</th>
                    <th className={thR}>Taxable</th>
                    <th className={thR}>Input GST</th>
                    <th className={thR}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {detailRows.map(d => (
                    <tr key={d.rowId}>
                      <td className={`${td} whitespace-nowrap`}>{fmtDate(d.date)}</td>
                      <td className={td}>
                        <div className="font-semibold">{d.docNumber}</div>
                        <div className="text-[7.5px] text-slate-500">
                          {[d.vendorBillNumber, d.sourceLabel].filter(Boolean).join(' · ')}
                        </div>
                      </td>
                      <td className={td}>
                        <div className="font-medium">{d.supplierName}</div>
                        {d.supplierGstin && <div className="text-[7.5px] text-slate-500">{d.supplierGstin}</div>}
                      </td>
                      <td className={td}>
                        <div>{d.itemOrHead}</div>
                        {d.hsnOrSac && <div className="text-[7.5px] text-slate-500">HSN/SAC {d.hsnOrSac}</div>}
                      </td>
                      <td className={td}>{d.taxCategory}</td>
                      <td className={tdR}>{inr(d.taxableValue)}</td>
                      <td className={tdR}>{inr(d.totalTax)}</td>
                      <td className={`${tdR} font-semibold`}>{inr(d.totalAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Official Signatory Footer */}
      <div className="mt-6 pt-3 border-t border-slate-300 flex items-end justify-between text-[9px] text-slate-600 break-inside-avoid">
        <div>
          <div className="font-semibold text-[#16243f]">{coName}</div>
          <div>Computer-generated official procurement report · Subject to standard accounting verification</div>
        </div>
        <div className="flex gap-6 text-center">
          <div className="min-w-[95px]">
            <div className="h-6 border-b border-slate-400 mb-1" />
            <div>Prepared By</div>
          </div>
          <div className="min-w-[95px]">
            <div className="h-6 border-b border-slate-400 mb-1" />
            <div>Checked By (Accounts)</div>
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
