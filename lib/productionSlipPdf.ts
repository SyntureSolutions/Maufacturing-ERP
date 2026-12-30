import mongoose from 'mongoose';
import WorkOrder from '@/models/WorkOrder';
import Product from '@/models/Product';
import Batch from '@/models/Batch';
import CompanySettings from '@/models/CompanySettings';
import { amountInWords } from '@/lib/gst';
import { buildPrintPdf, day, num, qty, rs, words, type PrintSpec } from '@/lib/printLayout';

export interface ProductionSlipLine {
  srNo: number;
  goodsName: string;
  batchNumber?: string;
  store?: string;
  quantity: number;
  unit: string;
  rate: number | null;
  amount: number | null;
}

export interface ProductionSlipData {
  workOrderId: string;
  woNumber: string;
  woQuantity: number;
  receivedFromStages: number;
  approvedQty: number;
  scrapQty: number;
  productName: string;
  productSku: string;
  uom: string;
  woStatus: string;
  qcStatus: string;
  recordedBy: string;
  voucherNo: string;
  outputDate: string;
  companyRaw: Record<string, unknown>;
  lines: ProductionSlipLine[];
  otherOutputs: { item: string; kind: string; qty: number; uom: string }[];
  totalQuantity: number;
  totalAmount: number | null;
}

const r2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const r4 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 10000) / 10000;

export async function getProductionSlipData(workOrderOrId: string): Promise<ProductionSlipData | null> {
  const query = mongoose.isValidObjectId(workOrderOrId)
    ? { _id: workOrderOrId }
    : { woNumber: workOrderOrId };
  const wo = (await WorkOrder.findOne(query).lean()) as Record<string, unknown> | null;
  if (!wo) return null;

  const woNumber = String(wo.woNumber || '');
  const [woProduct, batches, companyDoc] = await Promise.all([
    mongoose.isValidObjectId(wo.product)
      ? Product.findById(wo.product).select('name sku uom costPrice productType').lean()
      : Promise.resolve(null),
    Batch.find({ batchNumber: new RegExp(`^(FG|SF)-${woNumber}-`) })
      .sort({ createdAt: 1 })
      .lean(),
    CompanySettings.findOne({ key: 'company' }).lean(),
  ]);

  const prod = woProduct as { name?: string; sku?: string; uom?: string; costPrice?: number; productType?: string } | null;
  const companyRaw = (companyDoc || {}) as Record<string, unknown>;
  const productName = prod?.name || 'Produced Item';
  const productSku = prod?.sku || '';
  const uom = prod?.uom || 'pcs';

  const receivedFromStages = Number(wo.fgReceivedQty || 0);
  const approvedQty = Number(wo.fgApprovedQty || 0);
  const scrapQty = Number(wo.fgScrapQty || 0);
  const woQuantity = Number(wo.quantity || 0);
  const materialCost = Number(wo.materialCost || 0);
  const costTransferred = Number(wo.costTransferred || 0);

  const fgQc = (wo.fgQc || {}) as {
    status?: string;
    inspector?: string;
    certificateNo?: string;
    at?: Date;
  };

  const batchList = batches as unknown as {
    batchNumber?: string;
    store?: string;
    initialQuantity?: number;
    purchasePrice?: number;
    createdAt?: Date;
  }[];

  const lines: ProductionSlipLine[] = [];

  if (batchList.length > 0) {
    let sr = 1;
    for (const b of batchList) {
      const q = r4(Number(b.initialQuantity || 0));
      if (q <= 0) continue;
      const unitRate = Number(b.purchasePrice || 0);
      const rate = unitRate > 0 ? r2(unitRate) : null;
      const baseLabel = productSku ? `${productName} (${productSku})` : productName;
      lines.push({
        srNo: sr++,
        goodsName: b.batchNumber ? `${baseLabel} · Batch ${b.batchNumber}` : baseLabel,
        batchNumber: b.batchNumber,
        store: b.store,
        quantity: q,
        unit: uom,
        rate,
        amount: rate !== null ? r2(q * rate) : null,
      });
    }
  } else {
    const fallbackQty = approvedQty > 0 ? approvedQty : receivedFromStages > 0 ? receivedFromStages : woQuantity;
    const stages = Array.isArray(wo.stages) ? (wo.stages as { scrap?: number }[]) : [];
    const inlineScrap = stages.reduce((s, st) => s + Number(st.scrap || 0), 0);

    let estRate = 0;
    if (approvedQty > 0 && costTransferred > 0) {
      estRate = costTransferred / approvedQty;
    } else if (materialCost > 0) {
      const divisor = Math.max(woQuantity - inlineScrap, fallbackQty);
      if (divisor > 0) estRate = materialCost / divisor;
    } else if ((prod?.costPrice || 0) > 0) {
      estRate = Number(prod?.costPrice || 0);
    }

    const rate = estRate > 0 ? r2(estRate) : null;
    const baseLabel = productSku ? `${productName} (${productSku})` : productName;
    if (fallbackQty > 0) {
      lines.push({
        srNo: 1,
        goodsName: baseLabel,
        quantity: r4(fallbackQty),
        unit: uom,
        rate,
        amount: rate !== null ? r2(fallbackQty * rate) : null,
      });
    }
  }

  // Gather BOM scrap / by-product records if posted on this Work Order
  const rawOther = Array.isArray(wo.otherOutputs)
    ? (wo.otherOutputs as { product?: unknown; kind?: string; actual?: number; unit?: string }[])
    : [];
  const otherProdIds = rawOther.map(o => o.product).filter(id => mongoose.isValidObjectId(id));
  const otherProds = otherProdIds.length
    ? await Product.find({ _id: { $in: otherProdIds } }).select('name sku uom').lean()
    : [];
  const otherMap = new Map(
    (otherProds as unknown as { _id: unknown; name?: string; sku?: string; uom?: string }[]).map(p => [
      String(p._id),
      p,
    ])
  );
  const otherOutputs = rawOther
    .filter(o => Number(o.actual || 0) > 0)
    .map(o => {
      const op = otherMap.get(String(o.product));
      return {
        item: op ? `${op.name || 'Item'}${op.sku ? ` (${op.sku})` : ''}` : 'Output Item',
        kind: o.kind === 'SCRAP' ? 'Scrap' : 'By-product',
        qty: r4(Number(o.actual || 0)),
        uom: String(o.unit || op?.uom || 'pcs'),
      };
    });

  const totalQuantity = r4(lines.reduce((s, l) => s + l.quantity, 0));
  const ratedLines = lines.filter(l => l.amount !== null);
  const totalAmount = ratedLines.length ? r2(ratedLines.reduce((s, l) => s + (l.amount || 0), 0)) : null;

  const voucherNo = String(fgQc.certificateNo || `OP-${woNumber}`);
  const outDateRaw =
    fgQc.at ||
    (wo.actualEndDate as Date | undefined) ||
    batchList[batchList.length - 1]?.createdAt ||
    (wo.updatedAt as Date | undefined) ||
    (wo.createdAt as Date | undefined);

  return {
    workOrderId: String(wo._id),
    woNumber,
    woQuantity,
    receivedFromStages,
    approvedQty,
    scrapQty,
    productName,
    productSku,
    uom,
    woStatus: String(wo.status || ''),
    qcStatus: String(wo.qcStatus || 'PENDING'),
    recordedBy: String(fgQc.inspector || ''),
    voucherNo,
    outputDate: outDateRaw ? new Date(String(outDateRaw)).toISOString() : new Date().toISOString(),
    companyRaw,
    lines,
    otherOutputs,
    totalQuantity,
    totalAmount,
  };
}

/** Builds the Production Slip using the standard Prodexa A4 PrintSpec template (`lib/printLayout.ts`). */
export async function buildProductionSlipPdf(data: ProductionSlipData): Promise<Uint8Array> {
  const storeType = data.lines.some(l => l.store === 'SFG') ? 'SFG Store (Sub-Assembly)' : 'Finished Goods Store';
  const summaryNote = [
    `Order Qty: ${qty(data.woQuantity)} ${data.uom}`,
    `Stage Output: ${qty(data.receivedFromStages)} ${data.uom}`,
    `Approved: ${qty(data.approvedQty)} ${data.uom}`,
    `Rejected / Scrap: ${qty(data.scrapQty)} ${data.uom}`,
  ].join('   |   ');

  const spec: PrintSpec = {
    title: 'PRODUCTION SLIP',
    numberLabel: 'Voucher No.',
    number: data.voucherNo,
    meta: [
      ['Date', day(data.outputDate)],
      ['Work Order No.', data.woNumber],
      ['Order Status', words(data.woStatus)],
      ['Recorded By', data.recordedBy],
    ],
    parties: [
      {
        label: 'Output Received Into',
        name: storeType,
        lines: [
          `Product: ${data.productName}${data.productSku ? ` (${data.productSku})` : ''}`,
          `Planned Order Quantity: ${qty(data.woQuantity)} ${data.uom}`,
        ],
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
    emptyText: 'No finished or approved production output recorded for this work order yet.',
    tables: data.otherOutputs.length
      ? [
          {
            title: 'By-products & scrap recorded',
            columns: [
              { key: 'item', label: 'Item', width: 52 },
              { key: 'kind', label: 'Type', width: 18 },
              { key: 'qty', label: 'Quantity', width: 16, align: 'right', sum: 'qty' },
              { key: 'uom', label: 'Unit', width: 14, align: 'center' },
            ],
            rows: data.otherOutputs.map(o => ({
              item: o.item,
              kind: o.kind,
              qty: num(o.qty, 2),
              uom: o.uom,
            })),
          },
        ]
      : undefined,
    totals: [
      ['Total Quantity', num(data.totalQuantity, 2)],
      ...(data.totalAmount !== null ? [['Total Amount', rs(data.totalAmount), true] as [string, string, boolean]] : []),
    ],
    notes: [
      ...(data.totalAmount !== null
        ? [{ label: 'Amount in words', text: amountInWords(data.totalAmount) }]
        : []),
      { label: 'Production Summary', text: summaryNote },
    ],
    signatures: ['Produced by (Supervisor)', 'Checked by (Quality)', 'Authorised signatory'],
  };

  return buildPrintPdf(spec, data.companyRaw);
}
