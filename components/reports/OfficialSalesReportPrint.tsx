'use client';

import type {
  DailySalesRow,
  DateWiseInvoiceRow,
  ItemWiseSalesRow,
  PartyDCSummaryRow,
  SalesRegisterRow,
  SalesReportType,
  SalesReturnRow,
  SalesTaxDetailLine,
  SalesTaxSummaryRow,
  SOZoomRow,
} from '@/lib/salesReports';

export interface CompanyPrintInfo {
  legalName: string;
  gstin?: string;
  pan?: string;
  address?: string;
  phone?: string;
  email?: string;
}

interface OfficialSalesReportPrintProps {
  reportType: SalesReportType;
  reportTitle: string;
  from: string;
  to: string;
  statusLabel: string;
  customerLabel?: string;
  productLabel?: string;
  searchQuery?: string;
  company?: CompanyPrintInfo;
  generatedBy?: string;
  generatedAt?: string;
  preview?: boolean;
  selectedSo?: SOZoomRow | null;
  rows: unknown[];
  detailRows?: SalesTaxDetailLine[];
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

export default function OfficialSalesReportPrint({
  reportType,
  reportTitle,
  from,
  to,
  statusLabel,
  customerLabel,
  productLabel,
  searchQuery,
  company,
  generatedBy,
  generatedAt,
  preview = false,
  selectedSo,
  rows,
  detailRows,
  summary,
}: OfficialSalesReportPrintProps) {
  const coName = company?.legalName || 'Prodexa Manufacturing ERP';
  const printedAt = generatedAt || '—';

  const kpis: [string, string][] =
    reportType === 'so-zoom'
      ? selectedSo
        ? [
            ['SO Number', selectedSo.soNumber],
            ['Order Status', selectedSo.status.replace('_', ' ')],
            ['Ordered / Disp', `${qtyFmt(selectedSo.orderedQty)} / ${qtyFmt(selectedSo.dispatchedQty)}`],
            ['Pending / Invoiced', `${qtyFmt(selectedSo.pendingDispatchQty)} / ${qtyFmt(selectedSo.invoicedQty)}`],
            ['Order Value', `₹${inr(selectedSo.totalAmount)}`],
          ]
        : [
            ['Matching SOs', String(summary.soCount ?? 0)],
            ['Order Lines', String(summary.itemLines ?? 0)],
            ['Ordered Qty', qtyFmt(summary.orderedQty)],
            ['Dispatched Qty', qtyFmt(summary.dispatchedQty)],
            ['Order Value', `₹${inr(summary.totalAmount)}`],
          ]
      : reportType === 'dc-party-wise'
      ? [
          ['Parties Dispatched', String(summary.partyCount ?? 0)],
          ['Total Challans', String(summary.challanCount ?? 0)],
          ['Open / Invoiced', `${summary.issuedCount ?? 0} / ${summary.invoicedCount ?? 0}`],
          ['Dispatched Qty', qtyFmt(summary.totalQuantity)],
          ['Taxable Value', `₹${inr(summary.totalTaxable)}`],
        ]
      : reportType === 'sales-return'
        ? [
            ['Return / Credit Notes', String(summary.returnCount ?? 0)],
            ['Affected Customers', String(summary.customerCount ?? 0)],
            ['Linked Qty', qtyFmt(summary.totalQuantity)],
            ['Taxable Impact', `₹${inr(summary.taxableAmount)}`],
            ['Total Credit Impact', `₹${inr(summary.totalAmount)}`],
          ]
        : reportType === 'sales-tax'
          ? [
              ['Tax Categories', String(summary.slabCount ?? 0)],
              ['Invoices', String(summary.invoiceCount ?? 0)],
              ['Taxable Sales', `₹${inr(summary.taxableValue)}`],
              ['Total Output GST', `₹${inr(summary.totalTax)}`],
              ['Net Output Tax', `₹${inr(summary.netOutputTax ?? summary.totalTax)}`],
            ]
          : [
            [
              reportType === 'item-wise'
                ? 'Distinct Items'
                : reportType === 'daily-sales'
                  ? 'Active Days'
                  : 'Total Invoices',
              String(
                reportType === 'item-wise'
                  ? (summary.itemCount ?? 0)
                  : reportType === 'daily-sales'
                    ? (summary.daysCount ?? 0)
                    : (summary.invoiceCount ?? 0)
              ),
            ],
            [
              reportType === 'daily-sales' ? 'Total Invoices' : 'Total Quantity',
              reportType === 'daily-sales'
                ? String(summary.invoiceCount ?? 0)
                : qtyFmt(summary.totalQuantity),
            ],
            [
              'Taxable Value',
              `₹${inr(reportType === 'sales-register' ? summary.lineTaxable : summary.taxableValue)}`,
            ],
            [
              'Total GST',
              `₹${inr(reportType === 'sales-register' ? summary.lineTax : summary.taxAmount)}`,
            ],
            [
              'Grand Total',
              `₹${inr(reportType === 'sales-register' ? summary.invoiceGrandTotal : summary.totalAmount)}`,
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

      {/* 1. Sales Register Report (10 balanced columns for A4 Portrait) */}
      {reportType === 'sales-register' && (
        <>
          <table className="print-table w-full table-fixed border-collapse">
            <colgroup>
              <col style={{ width: '9%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '17%' }} />
              <col style={{ width: '19%' }} />
              <col style={{ width: '8%' }} />
              <col style={{ width: '8%' }} />
              <col style={{ width: '9%' }} />
              <col style={{ width: '8%' }} />
              <col style={{ width: '10%' }} />
            </colgroup>
            <thead>
              <tr>
                <th className={th}>Date</th>
                <th className={th}>Invoice / Status</th>
                <th className={th}>Customer</th>
                <th className={th}>Item / HSN</th>
                <th className={thR}>Qty</th>
                <th className={thR}>Rate</th>
                <th className={thR}>Taxable</th>
                <th className={thR}>Tax</th>
                <th className={thR}>Total</th>
              </tr>
            </thead>
            <tbody>
              {(rows as SalesRegisterRow[]).map((r, i) => (
                <tr key={`${r.invoiceId}-${r.productId || i}-${i}`}>
                  <td className={`${td} whitespace-nowrap`}>{fmtDate(r.date)}</td>
                  <td className={td}>
                    <div className="font-semibold">{r.invoiceNumber}</div>
                    <div className="text-[8px] text-slate-500">
                      {r.status}
                      {r.soNumber ? ` · ${r.soNumber}` : ''}
                    </div>
                  </td>
                  <td className={td}>
                    <div className="font-medium">{r.customerName}</div>
                    {r.customerGstin && <div className="text-[8px] text-slate-500">{r.customerGstin}</div>}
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
                    No sales records found for the selected criteria.
                  </td>
                </tr>
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={4} className={tf}>
                    Total ({summary.lineCount} lines across {summary.invoiceCount} invoices)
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
          {(summary.invoiceCharges > 0 || summary.invoiceTcs > 0) && (
            <div className="mt-1.5 text-[9px] text-slate-700">
              Invoice Grand Total Reconciliation: Line Total ₹{inr(summary.lineTotal)} + Charges ₹{inr(summary.invoiceCharges)} + TCS ₹{inr(summary.invoiceTcs)} ={' '}
              <strong>₹{inr(summary.invoiceGrandTotal)}</strong>
            </div>
          )}
        </>
      )}

      {/* 2. Daily Sales Report (9 balanced columns for A4 Portrait) */}
      {reportType === 'daily-sales' && (
        <table className="print-table w-full table-fixed border-collapse">
          <colgroup>
            <col style={{ width: '12%' }} />
            <col style={{ width: '8%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '9%' }} />
            <col style={{ width: '14%' }} />
            <col style={{ width: '14%' }} />
            <col style={{ width: '14%' }} />
            <col style={{ width: '11%' }} />
            <col style={{ width: '11%' }} />
          </colgroup>
          <thead>
            <tr>
              <th className={th}>Date</th>
              <th className={thR}>Inv.</th>
              <th className={thR}>Cust.</th>
              <th className={thR}>Qty</th>
              <th className={thR}>Taxable</th>
              <th className={thR}>GST (C+S+I)</th>
              <th className={thR}>Revenue</th>
              <th className={thR}>Collected</th>
              <th className={thR}>Avg Inv</th>
            </tr>
          </thead>
          <tbody>
            {(rows as DailySalesRow[]).map(r => (
              <tr key={r.date}>
                <td className={`${td} font-semibold whitespace-nowrap`}>{fmtDate(r.date)}</td>
                <td className={tdR}>{r.invoiceCount}</td>
                <td className={tdR}>{r.customerCount}</td>
                <td className={tdR}>{qtyFmt(r.totalQuantity)}</td>
                <td className={tdR}>{inr(r.taxableValue)}</td>
                <td className={tdR}>
                  <div>{inr(r.taxAmount)}</div>
                  {(r.cgstAmount > 0 || r.igstAmount > 0) && (
                    <div className="text-[7.5px] text-slate-500">
                      {r.igstAmount > 0 ? `I:${inr(r.igstAmount)}` : `C+S:${inr(r.cgstAmount + r.sgstAmount)}`}
                    </div>
                  )}
                </td>
                <td className={`${tdR} font-bold`}>{inr(r.totalAmount)}</td>
                <td className={tdR}>{inr(r.paidAmount)}</td>
                <td className={tdR}>{inr(r.avgInvoiceValue)}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={9} className={`${td} text-center py-6 text-slate-500`}>
                  No daily sales records found for the selected criteria.
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr>
                <td className={tf}>Total ({summary.daysCount}d)</td>
                <td className={tfR}>{summary.invoiceCount}</td>
                <td className={tfR}>—</td>
                <td className={tfR}>{qtyFmt(summary.totalQuantity)}</td>
                <td className={tfR}>₹{inr(summary.taxableValue)}</td>
                <td className={tfR}>₹{inr(summary.taxAmount)}</td>
                <td className={tfR}>₹{inr(summary.totalAmount)}</td>
                <td className={tfR}>₹{inr(summary.paidAmount)}</td>
                <td className={tfR}>₹{inr(summary.avgDailyRevenue)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      )}

      {/* 3. Date-wise Sales Register (9 balanced columns for A4 Portrait) */}
      {reportType === 'date-wise' && (
        <table className="print-table w-full table-fixed border-collapse">
          <colgroup>
            <col style={{ width: '10%' }} />
            <col style={{ width: '13%' }} />
            <col style={{ width: '19%' }} />
            <col style={{ width: '13%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '8%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '10%' }} />
          </colgroup>
          <thead>
            <tr>
              <th className={th}>Date</th>
              <th className={th}>Invoice / Status</th>
              <th className={th}>Customer</th>
              <th className={th}>SO / DC Ref</th>
              <th className={thR}>Qty</th>
              <th className={thR}>Taxable</th>
              <th className={thR}>Tax</th>
              <th className={thR}>Total</th>
              <th className={thR}>Balance</th>
            </tr>
          </thead>
          <tbody>
            {(rows as DateWiseInvoiceRow[]).map(r => (
              <tr key={r.invoiceId}>
                <td className={`${td} whitespace-nowrap`}>{fmtDate(r.date)}</td>
                <td className={td}>
                  <div className="font-semibold">{r.invoiceNumber}</div>
                  <div className="text-[8px] text-slate-500">{r.status}</div>
                </td>
                <td className={td}>
                  <div className="font-medium">{r.customerName}</div>
                  {r.customerGstin && <div className="text-[8px] text-slate-500">{r.customerGstin}</div>}
                </td>
                <td className={td}>
                  <div>{r.soNumber || '—'}</div>
                  {r.dcRef && <div className="text-[8px] text-slate-500">DC: {r.dcRef}</div>}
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
                  No invoices found for the selected criteria.
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={4} className={tf}>Total ({summary.invoiceCount} invoices)</td>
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

      {/* 4. Item-wise Sales Register (9 balanced columns for A4 Portrait) */}
      {reportType === 'item-wise' && (
        <table className="print-table w-full table-fixed border-collapse">
          <colgroup>
            <col style={{ width: '5%' }} />
            <col style={{ width: '25%' }} />
            <col style={{ width: '7%' }} />
            <col style={{ width: '11%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '13%' }} />
            <col style={{ width: '7%' }} />
          </colgroup>
          <thead>
            <tr>
              <th className={th}>#</th>
              <th className={th}>Item / SKU / HSN</th>
              <th className={thR}>Freq</th>
              <th className={thR}>Qty Sold</th>
              <th className={thR}>Avg Rate</th>
              <th className={thR}>Taxable</th>
              <th className={thR}>Tax</th>
              <th className={thR}>Total Sales</th>
              <th className={thR}>Share</th>
            </tr>
          </thead>
          <tbody>
            {(rows as ItemWiseSalesRow[]).map((r, i) => (
              <tr key={r.key}>
                <td className={td}>{i + 1}</td>
                <td className={td}>
                  <div className="font-semibold">{r.itemName}</div>
                  <div className="text-[8px] text-slate-500">
                    {[r.sku, r.hsnCode ? `HSN ${r.hsnCode}` : '', r.lastSoldDate ? `Last: ${fmtDate(r.lastSoldDate)}` : ''].filter(Boolean).join(' · ')}
                  </div>
                </td>
                <td className={tdR}>{r.invoiceCount}</td>
                <td className={tdR}>
                  {qtyFmt(r.totalQuantity)} {r.uom}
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
                  No item sales found for the selected criteria.
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={3} className={tf}>Total ({summary.itemCount} items)</td>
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

      {/* 4b. Sales Order Zoom-In */}
      {reportType === 'so-zoom' && (
        selectedSo ? (
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2 text-[9px]">
              <div className="border border-slate-300 bg-[#fafbfd] p-2 space-y-0.5">
                <div className="text-[8px] font-bold uppercase text-slate-500">Customer Details</div>
                <div className="text-[10.5px] font-bold text-[#16243f]">
                  {selectedSo.customerName} {selectedSo.customerCode ? `(${selectedSo.customerCode})` : ''}
                </div>
                {selectedSo.customerGstin && <div><strong>GSTIN:</strong> {selectedSo.customerGstin}</div>}
                {(selectedSo.customerAddress || selectedSo.customerCity) && (
                  <div>{[selectedSo.customerAddress, selectedSo.customerCity].filter(Boolean).join(', ')}</div>
                )}
                {(selectedSo.customerPhone || selectedSo.customerEmail) && (
                  <div>{[selectedSo.customerPhone, selectedSo.customerEmail].filter(Boolean).join(' · ')}</div>
                )}
              </div>
              <div className="border border-slate-300 bg-[#fafbfd] p-2 space-y-0.5">
                <div className="text-[8px] font-bold uppercase text-slate-500">Order &amp; Fulfillment References</div>
                <div><strong>SO No:</strong> {selectedSo.soNumber} · <strong>Order Date:</strong> {fmtDate(selectedSo.orderDate)}</div>
                <div>
                  <strong>Delivery Date:</strong> {fmtDate(selectedSo.deliveryDate)} · <strong>Cust PO:</strong> {selectedSo.customerPoNumber || '—'}
                </div>
                <div>
                  <strong>Type:</strong> {selectedSo.orderType} ({selectedSo.currency}) · <strong>Inv Status:</strong> {selectedSo.taxInvoiceStatus}
                </div>
                <div><strong>Linked DCs:</strong> {selectedSo.dcNumbers || 'None yet'}</div>
                <div><strong>Linked Invoices:</strong> {selectedSo.invoiceNumbers || 'None yet'}</div>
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
                  <th className={th}>Product / SKU / HSN</th>
                  <th className={th}>Req Date</th>
                  <th className={thR}>Ordered</th>
                  <th className={thR}>Dispatched</th>
                  <th className={thR}>Invoiced</th>
                  <th className={thR}>Pending</th>
                  <th className={thR}>Rate</th>
                  <th className={thR}>Line Total</th>
                </tr>
              </thead>
              <tbody>
                {selectedSo.items.map(it => (
                  <tr key={it.lineNo}>
                    <td className={td}>{it.lineNo}</td>
                    <td className={td}>
                      <div className="font-semibold">{it.itemName}</div>
                      <div className="text-[8px] text-slate-500">
                        {[it.sku, it.hsnCode ? `HSN ${it.hsnCode}` : '', it.discountPercent > 0 ? `Disc ${it.discountPercent}%` : ''].filter(Boolean).join(' · ')}
                      </div>
                    </td>
                    <td className={`${td} whitespace-nowrap`}>{fmtDate(it.requiredDeliveryDate)}</td>
                    <td className={`${tdR} font-semibold`}>{qtyFmt(it.orderedQty)} {it.uom}</td>
                    <td className={tdR}>{qtyFmt(it.dispatchedQty)}</td>
                    <td className={tdR}>{qtyFmt(it.invoicedQty)}</td>
                    <td className={`${tdR} ${it.pendingDispatchQty > 0 ? 'font-bold text-[#b26a00]' : ''}`}>
                      {it.pendingDispatchQty > 0 ? qtyFmt(it.pendingDispatchQty) : '—'}
                    </td>
                    <td className={tdR}>{inr(it.unitPrice)}</td>
                    <td className={`${tdR} font-semibold`}>{inr(it.totalPrice)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={3} className={tf}>Total ({selectedSo.itemCount} lines)</td>
                  <td className={tfR}>{qtyFmt(selectedSo.orderedQty)}</td>
                  <td className={tfR}>{qtyFmt(selectedSo.dispatchedQty)}</td>
                  <td className={tfR}>{qtyFmt(selectedSo.invoicedQty)}</td>
                  <td className={tfR}>{qtyFmt(selectedSo.pendingDispatchQty)}</td>
                  <td className={tfR} />
                  <td className={tfR}>₹{inr(selectedSo.totalAmount)}</td>
                </tr>
              </tfoot>
            </table>
            {(selectedSo.chargesTotal > 0 || selectedSo.terms) && (
              <div className="text-[8.5px] text-slate-600">
                {selectedSo.chargesTotal > 0 && (
                  <span>
                    <strong>Charges:</strong> {selectedSo.charges.map(c => `${c.label}: ₹${inr(c.amount)}`).join(', ')} ·{' '}
                  </span>
                )}
                {selectedSo.terms && <span><strong>Terms:</strong> {selectedSo.terms}</span>}
              </div>
            )}
          </div>
        ) : (
          <div className="border border-slate-300 p-6 text-center text-[9.5px] text-slate-500">
            No sales orders found for the selected criteria.
          </div>
        )
      )}

      {/* 5. Party-wise Delivery Challan Register */}
      {reportType === 'dc-party-wise' && (
        <div className="space-y-3">
          {(rows as PartyDCSummaryRow[]).map((party, pIdx) => (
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
                  {party.challanCount} Challans · Qty: {qtyFmt(party.totalQuantity)} · Taxable: ₹{inr(party.totalTaxable)}
                </div>
              </div>
              <table className="print-table w-full table-fixed border-collapse">
                <colgroup>
                  <col style={{ width: '13%' }} />
                  <col style={{ width: '11%' }} />
                  <col style={{ width: '15%' }} />
                  <col style={{ width: '25%' }} />
                  <col style={{ width: '9%' }} />
                  <col style={{ width: '12%' }} />
                  <col style={{ width: '15%' }} />
                </colgroup>
                <thead>
                  <tr>
                    <th className={th}>Challan No</th>
                    <th className={th}>Date</th>
                    <th className={th}>SO / Reason</th>
                    <th className={th}>Transporter / Vehicle / LR</th>
                    <th className={thR}>Qty</th>
                    <th className={thR}>Taxable</th>
                    <th className={th}>Status / Inv</th>
                  </tr>
                </thead>
                <tbody>
                  {party.challans.map(ch => (
                    <tr key={ch.challanId}>
                      <td className={`${td} font-semibold`}>{ch.number}</td>
                      <td className={`${td} whitespace-nowrap`}>{fmtDate(ch.date)}</td>
                      <td className={td}>
                        <div>{ch.soNumber || '—'}</div>
                        <div className="text-[8px] text-slate-500">{ch.reason}</div>
                      </td>
                      <td className={td}>
                        {[ch.transporterName, ch.vehicleNo, ch.lrNo ? `LR ${ch.lrNo}` : ''].filter(Boolean).join(' · ') || '—'}
                      </td>
                      <td className={tdR}>{qtyFmt(ch.totalQuantity)}</td>
                      <td className={tdR}>{inr(ch.totalTaxable)}</td>
                      <td className={td}>
                        <div className="font-medium">{ch.status}</div>
                        {ch.invoiceNumber && <div className="text-[8px] text-slate-500">{ch.invoiceNumber}</div>}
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
              <span>Grand Total ({summary.partyCount} Parties · {summary.challanCount} Challans)</span>
              <span className="tabular-nums">
                Open: {summary.issuedCount} · Invoiced: {summary.invoicedCount} · Qty: {qtyFmt(summary.totalQuantity)} · Taxable: ₹{inr(summary.totalTaxable)}
              </span>
            </div>
          )}
        </div>
      )}

      {/* 6. Sales Return Register (9 balanced columns for A4 Portrait) */}
      {reportType === 'sales-return' && (
        <table className="print-table w-full table-fixed border-collapse">
          <colgroup>
            <col style={{ width: '10%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '16%' }} />
            <col style={{ width: '15%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '14%' }} />
            <col style={{ width: '6%' }} />
            <col style={{ width: '8%' }} />
            <col style={{ width: '9%' }} />
          </colgroup>
          <thead>
            <tr>
              <th className={th}>Return Date</th>
              <th className={th}>Credit Note</th>
              <th className={th}>Customer</th>
              <th className={th}>Linked Docs</th>
              <th className={th}>Reason</th>
              <th className={th}>Products</th>
              <th className={thR}>Qty</th>
              <th className={thR}>Taxable / GST</th>
              <th className={thR}>Total Credit</th>
            </tr>
          </thead>
          <tbody>
            {(rows as SalesReturnRow[]).map(r => (
              <tr key={r.voucherId}>
                <td className={`${td} whitespace-nowrap`}>{fmtDate(r.returnDate)}</td>
                <td className={td}>
                  <div className="font-semibold">{r.returnNumber}</div>
                  <div className="text-[8px] text-slate-500">{r.status}</div>
                </td>
                <td className={td}>
                  <div className="font-medium">{r.customerName}</div>
                  {r.customerGstin && <div className="text-[8px] text-slate-500">{r.customerGstin}</div>}
                </td>
                <td className={td}>
                  <div>{r.invoiceNumber || '—'}</div>
                  {(r.soNumber || r.dcRef || r.partyNoteNo) && (
                    <div className="text-[8px] text-slate-500">
                      {[r.soNumber, r.dcRef ? `DC: ${r.dcRef}` : '', r.partyNoteNo ? `DN: ${r.partyNoteNo}` : ''].filter(Boolean).join(' · ')}
                    </div>
                  )}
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
                  No sales returns or credit notes found for the selected criteria.
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={6} className={tf}>
                  Total ({summary.returnCount} notes across {summary.invoiceCount} invoices)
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

      {/* 7. Sales Tax Summary & Detail */}
      {reportType === 'sales-tax' && (
        <div className="space-y-3">
          <div>
            <div className="text-[9.5px] font-bold uppercase tracking-wide text-[#16243f] mb-1">
              A. Tax Summary (Grouped by Category &amp; Rate)
            </div>
            <table className="print-table w-full table-fixed border-collapse">
              <colgroup>
                <col style={{ width: '5%' }} />
                <col style={{ width: '25%' }} />
                <col style={{ width: '7%' }} />
                <col style={{ width: '7%' }} />
                <col style={{ width: '13%' }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: '13%' }} />
              </colgroup>
              <thead>
                <tr>
                  <th className={th}>#</th>
                  <th className={th}>Tax Category / Supply Type</th>
                  <th className={thR}>Inv</th>
                  <th className={thR}>Lines</th>
                  <th className={thR}>Taxable Value</th>
                  <th className={thR}>CGST</th>
                  <th className={thR}>SGST</th>
                  <th className={thR}>IGST</th>
                  <th className={thR}>Total Tax</th>
                </tr>
              </thead>
              <tbody>
                {(rows as SalesTaxSummaryRow[]).map((r, i) => (
                  <tr key={r.key}>
                    <td className={td}>{i + 1}</td>
                    <td className={td}>
                      <div className="font-semibold">{r.categoryLabel}</div>
                      <div className="text-[8px] text-slate-500">
                        {r.customerCount} customers · {r.hsnCount} HSNs · Share {r.shareOfTaxPct.toFixed(1)}%
                      </div>
                    </td>
                    <td className={tdR}>{r.invoiceCount}</td>
                    <td className={tdR}>{r.lineCount}</td>
                    <td className={tdR}>{inr(r.taxableValue)}</td>
                    <td className={tdR}>{inr(r.cgstAmount)}</td>
                    <td className={tdR}>{inr(r.sgstAmount)}</td>
                    <td className={tdR}>{inr(r.igstAmount)}</td>
                    <td className={`${tdR} font-bold`}>{inr(r.totalTax)}</td>
                  </tr>
                ))}
                {!rows.length && (
                  <tr>
                    <td colSpan={9} className={`${td} text-center py-5 text-slate-500`}>
                      No sales tax records found for the selected criteria.
                    </td>
                  </tr>
                )}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={2} className={tf}>Total ({summary.slabCount} categories · {summary.invoiceCount} invoices)</td>
                    <td className={tfR}>{summary.invoiceCount}</td>
                    <td className={tfR}>{summary.lineCount}</td>
                    <td className={tfR}>₹{inr(summary.taxableValue)}</td>
                    <td className={tfR}>₹{inr(summary.cgstAmount)}</td>
                    <td className={tfR}>₹{inr(summary.sgstAmount)}</td>
                    <td className={tfR}>₹{inr(summary.igstAmount)}</td>
                    <td className={tfR}>₹{inr(summary.totalTax)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
            {(summary.creditNoteTax > 0 || summary.tcsAmount > 0) && (
              <div className="mt-1 text-[9px] text-slate-700">
                {summary.creditNoteTax > 0 && (
                  <span>
                    Posted Credit Note Tax Reversal: ₹{inr(summary.creditNoteTax)} (on Taxable ₹{inr(summary.creditNoteTaxable)}) ·{' '}
                    <strong>Net Output Tax Liability: ₹{inr(summary.netOutputTax)}</strong>
                  </span>
                )}
                {summary.tcsAmount > 0 && <span> · TCS Collected: ₹{inr(summary.tcsAmount)}</span>}
              </div>
            )}
          </div>

          {detailRows && detailRows.length > 0 && (
            <div>
              <div className="text-[9.5px] font-bold uppercase tracking-wide text-[#16243f] mb-1">
                B. Sales Tax Detail Register ({detailRows.length} entries)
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
                    <th className={th}>Invoice No</th>
                    <th className={th}>Customer</th>
                    <th className={th}>Item / HSN</th>
                    <th className={th}>Tax Category</th>
                    <th className={thR}>Taxable</th>
                    <th className={thR}>Output GST</th>
                    <th className={thR}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {detailRows.map(d => (
                    <tr key={d.rowId}>
                      <td className={`${td} whitespace-nowrap`}>{fmtDate(d.date)}</td>
                      <td className={td}>
                        <div className="font-semibold">{d.invoiceNumber}</div>
                        <div className="text-[7.5px] text-slate-500">{d.status}</div>
                      </td>
                      <td className={td}>
                        <div className="font-medium">{d.customerName}</div>
                        {d.customerGstin && <div className="text-[7.5px] text-slate-500">{d.customerGstin}</div>}
                      </td>
                      <td className={td}>
                        <div>{d.itemName}</div>
                        {d.hsnCode && <div className="text-[7.5px] text-slate-500">HSN {d.hsnCode}</div>}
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
          <div>Computer-generated official report · Subject to standard accounting verification</div>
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
