'use client';

import type {
  DateWisePurchaseRow,
  ExpensePurchaseRow,
  ItemWisePurchaseRow,
  PurchaseRegisterRow,
  PurchaseReportType,
  PurchaseReturnRow,
} from '@/lib/purchaseReports';
import type { CompanyPrintInfo } from '@/components/reports/OfficialSalesReportPrint';

interface OfficialPurchaseReportPrintProps {
  reportType: PurchaseReportType;
  reportTitle: string;
  from: string;
  to: string;
  statusLabel: string;
  sourceLabel?: string;
  supplierLabel?: string;
  productLabel?: string;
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

export default function OfficialPurchaseReportPrint({
  reportType,
  reportTitle,
  from,
  to,
  statusLabel,
  sourceLabel,
  supplierLabel,
  productLabel,
  searchQuery,
  company,
  generatedBy,
  generatedAt,
  preview = false,
  rows,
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
