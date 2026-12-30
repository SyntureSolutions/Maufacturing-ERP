import mongoose from 'mongoose';
import WorkOrder from '@/models/WorkOrder';
import MaterialRequisition from '@/models/MaterialRequisition';
import BillOfMaterials from '@/models/BillOfMaterials';
import Product from '@/models/Product';
import Batch from '@/models/Batch';
import CompanySettings from '@/models/CompanySettings';
import { requiredFor } from '@/lib/bom';
import { amountInWords, stateName } from '@/lib/gst';
import { buildPrintPdf, day, num, qty, rs, words, type PrintSpec } from '@/lib/printLayout';

export interface IssueSlipLine {
  srNo: number;
  goodsName: string;
  quantity: number;
  unit: string;
  rate: number | null;
  amount: number | null;
}

export interface IssueSlipData {
  workOrderId: string;
  woNumber: string;
  woQuantity: number;
  woUom: string;
  productName: string;
  productSku: string;
  woStatus: string;
  voucherNo: string;
  mrnStatus: string;
  createdBy: string;
  issueDate: string;
  date: string;
  companyRaw: Record<string, unknown>;
  company: {
    legalName: string;
    subtitle: string;
    addressLines: string[];
  };
  lines: IssueSlipLine[];
  totalQuantity: number;
  totalAmount: number | null;
}

const r2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const r4 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 10000) / 10000;

const fmtDateSlash = (d?: unknown): string => {
  const dt = d ? new Date(String(d)) : new Date();
  if (Number.isNaN(dt.getTime())) return new Date().toLocaleDateString('en-GB');
  return dt.toLocaleDateString('en-GB'); // DD/MM/YYYY
};

export async function getIssueSlipData(workOrderOrId: string): Promise<IssueSlipData | null> {
  const query = mongoose.isValidObjectId(workOrderOrId)
    ? { _id: workOrderOrId }
    : { woNumber: workOrderOrId };
  const wo = (await WorkOrder.findOne(query).lean()) as Record<string, unknown> | null;
  if (!wo) return null;

  const [woProduct, mrn, bom, companyDoc] = await Promise.all([
    mongoose.isValidObjectId(wo.product)
      ? Product.findById(wo.product).select('name sku uom').lean()
      : Promise.resolve(null),
    MaterialRequisition.findOne({ workOrder: wo._id, status: { $ne: 'CANCELLED' } })
      .sort({ createdAt: -1 })
      .lean(),
    mongoose.isValidObjectId(wo.bom) ? BillOfMaterials.findById(wo.bom).lean() : Promise.resolve(null),
    CompanySettings.findOne({ key: 'company' }).lean(),
  ]);

  const woProd = woProduct as { name?: string; sku?: string; uom?: string } | null;
  const mrnDoc = mrn as {
    number?: string;
    status?: string;
    createdBy?: string;
    createdAt?: Date;
    updatedAt?: Date;
    items?: {
      product: unknown;
      requiredQty?: number;
      reservedQty?: number;
      issuedQty?: number;
      uom?: string;
      holds?: { batch: unknown; quantity?: number; issued?: number }[];
    }[];
  } | null;

  const bomDoc = bom as {
    baseQuantity?: number;
    components?: { product: unknown; quantity: number; unitFactor?: number; wastagePercentage?: number; unit?: string }[];
  } | null;

  const companyRaw = ((companyDoc || {}) as Record<string, unknown>);
  const coLegalName = String(companyRaw.legalName || companyRaw.tradeName || 'Company name not set');
  const place = [companyRaw.city, companyRaw.pincode].filter(Boolean).join(' - ');
  const state = companyRaw.stateCode ? stateName(String(companyRaw.stateCode)) : '';
  const addrLines = [
    String(companyRaw.address1 || ''),
    String(companyRaw.address2 || ''),
    [place, state].filter(Boolean).join(', '),
    companyRaw.gstin ? `GSTIN: ${companyRaw.gstin}` : '',
    [companyRaw.phone ? `Ph: ${companyRaw.phone}` : '', String(companyRaw.email || '')].filter(Boolean).join(' | '),
  ].filter(Boolean);

  const lines: IssueSlipLine[] = [];

  if (mrnDoc?.items?.length) {
    const productIds = mrnDoc.items.map(i => i.product).filter(id => mongoose.isValidObjectId(id));
    const batchIds = mrnDoc.items
      .flatMap(i => (i.holds || []).map(h => h.batch))
      .filter(id => mongoose.isValidObjectId(id));

    const [products, batches] = await Promise.all([
      productIds.length
        ? Product.find({ _id: { $in: productIds } }).select('name sku uom purchasePrice').lean()
        : Promise.resolve([]),
      batchIds.length
        ? Batch.find({ _id: { $in: batchIds } }).select('purchasePrice').lean()
        : Promise.resolve([]),
    ]);

    const prodMap = new Map(
      (products as unknown as { _id: unknown; name?: string; sku?: string; uom?: string; purchasePrice?: number }[]).map(
        p => [String(p._id), p]
      )
    );
    const batchPriceMap = new Map(
      (batches as unknown as { _id: unknown; purchasePrice?: number }[]).map(b => [
        String(b._id),
        Number(b.purchasePrice || 0),
      ])
    );

    let sr = 1;
    for (const item of mrnDoc.items) {
      const prod = prodMap.get(String(item.product));
      const baseName = prod?.name || 'Material Item';
      const label = prod?.sku ? `${baseName} (${prod.sku})` : baseName;
      const unit = String(item.uom || prod?.uom || 'pcs');
      const fallbackRate = Number(prod?.purchasePrice || 0);

      const issuedQty = Number(item.issuedQty || 0);
      const reservedQty = Number(item.reservedQty || 0);
      const requiredQty = Number(item.requiredQty || 0);
      const useIssued = issuedQty > 0;
      const activeQty = useIssued ? issuedQty : reservedQty > 0 ? reservedQty : requiredQty;
      if (activeQty <= 0) continue;

      const holds = (item.holds || [])
        .map(h => ({
          qty: Number(useIssued ? h.issued || 0 : h.quantity || 0),
          rate: batchPriceMap.get(String(h.batch)) ?? fallbackRate,
        }))
        .filter(h => h.qty > 0);

      if (holds.length) {
        // Group identical rates into a single line; keep separate lines when batch rates differ
        const byRate = new Map<string, { qty: number; rate: number }>();
        let coveredQty = 0;
        for (const h of holds) {
          coveredQty = r4(coveredQty + h.qty);
          const rateKey = Number(h.rate || 0).toFixed(2);
          const prev = byRate.get(rateKey) || { qty: 0, rate: Number(h.rate || 0) };
          byRate.set(rateKey, { qty: r4(prev.qty + h.qty), rate: prev.rate });
        }
        const uncovered = r4(Math.max(0, activeQty - coveredQty));
        if (uncovered > 0) {
          const fbKey = fallbackRate.toFixed(2);
          const prev = byRate.get(fbKey) || { qty: 0, rate: fallbackRate };
          byRate.set(fbKey, { qty: r4(prev.qty + uncovered), rate: prev.rate });
        }
        for (const g of byRate.values()) {
          const rate = g.rate > 0 ? r2(g.rate) : null;
          lines.push({
            srNo: sr++,
            goodsName: label,
            quantity: r4(g.qty),
            unit,
            rate,
            amount: rate !== null ? r2(g.qty * rate) : null,
          });
        }
      } else {
        const rate = fallbackRate > 0 ? r2(fallbackRate) : null;
        lines.push({
          srNo: sr++,
          goodsName: label,
          quantity: r4(activeQty),
          unit,
          rate,
          amount: rate !== null ? r2(activeQty * rate) : null,
        });
      }
    }
  } else if (bomDoc?.components?.length) {
    const productIds = bomDoc.components.map(c => c.product).filter(id => mongoose.isValidObjectId(id));
    const products = productIds.length
      ? await Product.find({ _id: { $in: productIds } }).select('name sku uom purchasePrice').lean()
      : [];
    const prodMap = new Map(
      (products as unknown as { _id: unknown; name?: string; sku?: string; uom?: string; purchasePrice?: number }[]).map(
        p => [String(p._id), p]
      )
    );
    let sr = 1;
    for (const c of bomDoc.components) {
      const prod = prodMap.get(String(c.product));
      const qtyNeeded = r4(requiredFor(bomDoc, c, Number(wo.quantity || 1)));
      if (qtyNeeded <= 0) continue;
      const label = prod?.sku ? `${prod.name || 'Item'} (${prod.sku})` : prod?.name || 'Item';
      const fallbackRate = Number(prod?.purchasePrice || 0);
      const rate = fallbackRate > 0 ? r2(fallbackRate) : null;
      lines.push({
        srNo: sr++,
        goodsName: label,
        quantity: qtyNeeded,
        unit: String(prod?.uom || c.unit || 'pcs'),
        rate,
        amount: rate !== null ? r2(qtyNeeded * rate) : null,
      });
    }
  }

  const totalQuantity = r4(lines.reduce((s, l) => s + l.quantity, 0));
  const ratedLines = lines.filter(l => l.amount !== null);
  const totalAmount = ratedLines.length ? r2(ratedLines.reduce((s, l) => s + (l.amount || 0), 0)) : null;

  const slipDateRaw =
    mrnDoc?.status === 'ISSUED'
      ? mrnDoc.updatedAt || mrnDoc.createdAt
      : mrnDoc?.createdAt || wo.actualStartDate || wo.createdAt;

  return {
    workOrderId: String(wo._id),
    woNumber: String(wo.woNumber || ''),
    woQuantity: Number(wo.quantity || 0),
    woUom: String(woProd?.uom || ''),
    productName: woProd?.name || '',
    productSku: woProd?.sku || '',
    woStatus: String(wo.status || ''),
    voucherNo: String(mrnDoc?.number || wo.woNumber || ''),
    mrnStatus: String(mrnDoc?.status || ''),
    createdBy: String(mrnDoc?.createdBy || ''),
    issueDate: slipDateRaw ? new Date(String(slipDateRaw)).toISOString() : new Date().toISOString(),
    date: fmtDateSlash(slipDateRaw),
    companyRaw,
    company: {
      legalName: coLegalName,
      subtitle: 'Manufacturer',
      addressLines: addrLines.length ? addrLines : ['Address not configured in Company Settings'],
    },
    lines,
    totalQuantity,
    totalAmount,
  };
}

/** Builds the Issue Slip using the standard Prodexa A4 PrintSpec template (`lib/printLayout.ts`). */
export async function buildIssueSlipPdf(data: IssueSlipData): Promise<Uint8Array> {
  const statusText = data.mrnStatus ? words(data.mrnStatus) : `${words(data.woStatus)} (Planned Material)`;
  const toMakeName = data.productName
    ? `${qty(data.woQuantity)} ${data.woUom ? `${data.woUom} ` : ''}x ${data.productName}`
    : data.woNumber;

  const spec: PrintSpec = {
    title: 'ISSUE SLIP',
    numberLabel: 'Voucher No.',
    number: data.voucherNo,
    meta: [
      ['Date', day(data.issueDate)],
      ['Work Order No.', data.woNumber],
      ['Requisition Status', statusText],
      ['Issued / Raised By', data.createdBy],
    ],
    parties: [
      {
        label: 'Issued For (Production)',
        name: toMakeName,
        lines: [data.productSku ? `Item Code: ${data.productSku}` : '', `Order Status: ${words(data.woStatus)}`],
      },
    ],
    columns: [
      { key: 'sr', label: 'Sr. No.', width: 6, align: 'center' },
      { key: 'item', label: 'Goods Name', width: 44 },
      { key: 'qty', label: 'Quantity', width: 13, align: 'right', sum: 'qty' },
      { key: 'unit', label: 'Unit', width: 9, align: 'center' },
      { key: 'rate', label: 'Rate', width: 13, align: 'right' },
      { key: 'amt', label: 'Amount', width: 15, align: 'right', sum: 'money' },
    ],
    rows: data.lines.map(l => ({
      sr: l.srNo,
      item: l.goodsName,
      qty: num(l.quantity, 2),
      unit: l.unit,
      rate: l.rate !== null ? num(l.rate, 2) : '',
      amt: l.amount !== null ? num(l.amount, 2) : '',
    })),
    emptyText: 'No materials have been requisitioned or defined in the BOM for this work order yet.',
    totals: [
      ['Total Quantity', num(data.totalQuantity, 2)],
      ...(data.totalAmount !== null ? [['Total Amount', rs(data.totalAmount), true] as [string, string, boolean]] : []),
    ],
    notes:
      data.totalAmount !== null
        ? [{ label: 'Amount in words', text: amountInWords(data.totalAmount) }]
        : [{ label: 'Remarks', text: `Material issue slip for Work Order ${data.woNumber}.` }],
    signatures: ['Issued by (Stores)', 'Received by (Production)', 'Authorised signatory'],
  };

  return buildPrintPdf(spec, data.companyRaw);
}
