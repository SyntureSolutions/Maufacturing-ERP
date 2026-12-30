import mongoose from 'mongoose';
import WorkOrder from '@/models/WorkOrder';
import MaterialRequisition from '@/models/MaterialRequisition';
import BillOfMaterials from '@/models/BillOfMaterials';
import Product from '@/models/Product';
import Batch from '@/models/Batch';
import ScrapEntry from '@/models/ScrapEntry';
import { assertPeriodOpen } from '@/lib/accounting';
import { postFinishedGoodsDetailed, undoWipPosting } from '@/lib/costing';
import { expectedOutputs, requiredFor } from '@/lib/bom';
import { materialReadiness } from '@/lib/mrn';
import { HttpError } from '@/lib/httpError';
import { logAuditEvent } from '@/lib/audit';

const r4 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 10000) / 10000;

/** Creates a batch under the next free number for this work order; a clash with a simultaneous sign-off takes the next number. */
async function createBatchNumbered(
  prefix: string,
  woNumber: string,
  make: (batchNumber: string) => Promise<unknown>
) {
  for (let i = 0; ; i++) {
    const count = await Batch.countDocuments({ batchNumber: new RegExp(`^${prefix}-${woNumber}-`) });
    try {
      return await make(`${prefix}-${woNumber}-${count + 1 + i}`);
    } catch (e: unknown) {
      const code = e && typeof e === 'object' ? (e as { code?: number }).code : undefined;
      if (code !== 11000 || i >= 6) throw e;
    }
  }
}

export async function getInputToProductionView(workOrderId: string) {
  if (!mongoose.isValidObjectId(workOrderId)) throw new HttpError(404, 'Work order not found.');

  const wo = (await WorkOrder.findById(workOrderId)
    .populate('product', 'name sku uom productType')
    .populate('bom')
    .lean()) as Record<string, unknown> | null;
  if (!wo) throw new HttpError(404, 'Work order not found.');

  const bom = wo.bom as Record<string, unknown> | null;
  type BomComponentShape = {
    product?: unknown;
    quantity: number;
    unitFactor?: number;
    wastagePercentage?: number;
    unit?: string;
  };
  const bomComponents = Array.isArray(bom?.components) ? (bom.components as BomComponentShape[]) : [];

  const [readiness, mrns] = await Promise.all([
    materialReadiness(wo._id),
    MaterialRequisition.find({ workOrder: wo._id })
      .populate('items.product', 'name sku uom barcode')
      .populate('items.holds.batch', 'batchNumber expiryDate purchasePrice')
      .sort({ createdAt: -1 })
      .lean(),
  ]);

  const productIds = bomComponents.map(c => c.product).filter(Boolean);
  const partDocs = productIds.length
    ? ((await Product.find({ _id: { $in: productIds } })
        .select('name sku uom barcode productType')
        .lean()) as unknown as Record<string, unknown>[])
    : [];
  const partById = new Map(partDocs.map(p => [String(p._id), p]));

  const activeMrn = mrns.find(m => m.status !== 'CANCELLED') || null;
  const mrnItems = Array.isArray(activeMrn?.items) ? activeMrn.items : [];

  const requiredLines = bomComponents.map(c => {
    const pid = String(c.product);
    const part = partById.get(pid);
    const requiredQty = bom ? r4(requiredFor(bom, c, Number(wo.quantity || 0))) : 0;
    const mrnLine = mrnItems.find(
      (i: Record<string, unknown>) =>
        String(
          i.product && typeof i.product === 'object'
            ? (i.product as Record<string, unknown>)._id
            : i.product
        ) === pid
    ) as Record<string, unknown> | undefined;

    const reservedQty = Number(mrnLine?.reservedQty || 0);
    const issuedQty = Number(mrnLine?.issuedQty || 0);
    const holds = Array.isArray(mrnLine?.holds) ? mrnLine.holds : [];

    return {
      productId: pid,
      name: String(part?.name || 'Material'),
      sku: String(part?.sku || ''),
      barcode: String(part?.barcode || ''),
      uom: String(part?.uom || c.unit || ''),
      productType: String(part?.productType || ''),
      requiredQty,
      reservedQty,
      issuedQty,
      pendingIssueQty: r4(Math.max(0, reservedQty - issuedQty)),
      shortfallQty: r4(Math.max(0, requiredQty - reservedQty)),
      holds: holds.map((h: Record<string, unknown>) => {
        const b = h.batch && typeof h.batch === 'object' ? (h.batch as Record<string, unknown>) : null;
        return {
          batchNumber: String(b?.batchNumber || ''),
          quantity: Number(h.quantity || 0),
          issued: Number(h.issued || 0),
        };
      }),
    };
  });

  return {
    workOrderId: String(wo._id),
    woNumber: String(wo.woNumber || ''),
    status: String(wo.status || ''),
    quantity: Number(wo.quantity || 0),
    materialCost: Number(wo.materialCost || 0),
    costTransferred: Number(wo.costTransferred || 0),
    readiness,
    activeMrn,
    mrns,
    requiredLines,
    sfgReceived: Array.isArray(wo.sfgReceived) ? wo.sfgReceived : [],
  };
}

export async function getOutputToProductionView(workOrderId: string) {
  if (!mongoose.isValidObjectId(workOrderId)) throw new HttpError(404, 'Work order not found.');

  const wo = (await WorkOrder.findById(workOrderId)
    .populate('product', 'name sku uom productType')
    .lean()) as Record<string, unknown> | null;
  if (!wo) throw new HttpError(404, 'Work order not found.');

  const woNumber = String(wo.woNumber || '');
  const receivedQty = Number(wo.fgReceivedQty || 0);
  const approvedQty = Number(wo.fgApprovedQty || 0);
  const scrapQty = Number(wo.fgScrapQty || 0);
  const pendingQty = r4(Math.max(0, receivedQty - approvedQty - scrapQty));

  const [batches, scrapEntries, bom] = await Promise.all([
    Batch.find({ batchNumber: new RegExp(`^(FG|SF)-${woNumber}-`) })
      .sort({ createdAt: -1 })
      .lean(),
    ScrapEntry.find({ workOrder: wo._id, store: { $in: ['FG_SCRAP', 'SFG_SCRAP', 'SFG_REJECT'] } })
      .sort({ createdAt: -1 })
      .lean(),
    BillOfMaterials.findById(wo.bom).select('outputs baseQuantity').lean(),
  ]);

  const expectedOther = bom ? expectedOutputs(bom, receivedQty > 0 ? receivedQty : Number(wo.quantity || 0)) : [];
  const remainingPool = Math.max(0, Number(wo.materialCost || 0) - Number(wo.costTransferred || 0));

  return {
    workOrderId: String(wo._id),
    woNumber,
    status: String(wo.status || ''),
    product: wo.product,
    plannedQty: Number(wo.quantity || 0),
    receivedFromStages: receivedQty,
    approvedQty,
    scrapQty,
    pendingQty,
    materialCost: Number(wo.materialCost || 0),
    costTransferred: Number(wo.costTransferred || 0),
    remainingWipCost: remainingPool,
    qcStatus: String(wo.qcStatus || 'PENDING'),
    qcGatePassed: Boolean(wo.qcGatePassed),
    outputSummary: wo.fgQc || null,
    otherOutputsRecorded: Boolean(wo.otherOutputsRecordedAt),
    hasBomOtherOutputs: expectedOther.length > 0,
    batches,
    scrapEntries,
  };
}

export interface RecordOutputToProductionInput {
  workOrderId: string;
  approvedQty: number;
  scrapQty: number;
  reason?: string;
  signature: string;
  checks?: { name?: string; standard?: string; actual?: string; result?: string }[];
  actionLabel?: string;
}

export async function recordOutputToProduction(
  input: RecordOutputToProductionInput,
  actor: { id?: string; name?: string; role?: string }
) {
  const approved = Number(input.approvedQty) || 0;
  const scrap = Number(input.scrapQty) || 0;
  const signature = String(input.signature || '').trim();
  const reason = String(input.reason || '').trim();

  if (approved < 0 || scrap < 0 || approved + scrap <= 0) {
    throw new HttpError(400, 'Enter approved and/or rejected quantities.');
  }
  if (!signature) {
    throw new HttpError(400, 'Supervisor or inspector signature (typed name) is required.');
  }
  if (scrap > 0 && !reason) {
    throw new HttpError(400, 'Add a reason for rejected units.');
  }

  await assertPeriodOpen('INVENTORY');
  await assertPeriodOpen('ACCOUNTING');

  if (!mongoose.isValidObjectId(input.workOrderId)) {
    throw new HttpError(404, 'Work order not found.');
  }

  const wo = (await WorkOrder.findById(input.workOrderId)) as (Record<string, unknown> & {
    _id: mongoose.Types.ObjectId;
    woNumber: string;
    product: mongoose.Types.ObjectId;
    fgReceivedQty?: number;
    fgApprovedQty?: number;
    fgScrapQty?: number;
  }) | null;
  if (!wo) throw new HttpError(404, 'Work order not found.');

  const pendingNow = (wo.fgReceivedQty || 0) - (wo.fgApprovedQty || 0) - (wo.fgScrapQty || 0);
  if (approved + scrap > pendingNow + 1e-6) {
    throw new HttpError(409, `Only ${pendingNow} finished unit(s) are awaiting output confirmation.`);
  }

  const product = (await Product.findById(wo.product).select('productType').lean()) as {
    productType?: string;
  } | null;
  const isSubAssembly = product?.productType === 'SEMI_FINISHED';

  // Claim units atomically first: concurrent requests cannot claim the same pending output.
  const claimed = await WorkOrder.updateOne(
    {
      _id: wo._id,
      $expr: {
        $lte: [
          {
            $add: [
              { $ifNull: ['$fgApprovedQty', 0] },
              { $ifNull: ['$fgScrapQty', 0] },
              approved + scrap,
            ],
          },
          { $add: [{ $ifNull: ['$fgReceivedQty', 0] }, 1e-6] },
        ],
      },
    },
    { $inc: { fgApprovedQty: approved, fgScrapQty: scrap } }
  );
  if (!claimed.modifiedCount) {
    throw new HttpError(
      409,
      'Those output units were just recorded by someone else. Reload and check what is still pending.'
    );
  }

  const undo: (() => Promise<unknown>)[] = [
    () =>
      WorkOrder.updateOne(
        { _id: wo._id },
        { $inc: { fgApprovedQty: -approved, fgScrapQty: -scrap } }
      ),
  ];

  let batch: unknown = null;
  try {
    const posted = await postFinishedGoodsDetailed(
      wo,
      approved,
      scrap,
      isSubAssembly,
      `${wo.woNumber} Output`,
      actor.id,
      true
    );
    if (posted.journal || posted.transferred) {
      undo.push(() => undoWipPosting(wo, posted));
    }

    if (approved > 0) {
      const prefix = isSubAssembly ? 'SF' : 'FG';
      const mfg = new Date();
      batch = await createBatchNumbered(prefix, wo.woNumber, batchNumber =>
        Batch.create({
          product: wo.product,
          batchNumber,
          manufacturingDate: mfg,
          expiryDate: new Date(mfg.getFullYear() + 5, mfg.getMonth(), mfg.getDate()),
          initialQuantity: approved,
          currentQuantity: approved,
          purchasePrice: posted.unitCost,
          store: isSubAssembly ? 'SFG' : 'FG',
          location: isSubAssembly ? 'SFG' : 'FG',
          qualityStatus: 'APPROVED',
        })
      );
      const createdBatchId = (batch as { _id: unknown })._id;
      undo.push(() => Batch.deleteOne({ _id: createdBatchId }));
    }

    if (scrap > 0) {
      const entry = await ScrapEntry.create({
        store: 'FG_SCRAP',
        workOrder: wo._id,
        woNumber: wo.woNumber,
        stageName: input.actionLabel || 'Output to Production',
        product: wo.product,
        quantity: scrap,
        reason,
        operator: actor.name || signature,
      });
      undo.push(() => ScrapEntry.deleteOne({ _id: entry._id }));
    }

    const after = (await WorkOrder.findById(wo._id)
      .select('fgApprovedQty fgScrapQty fgReceivedQty fgQc woNumber')
      .lean()) as {
      fgApprovedQty?: number;
      fgScrapQty?: number;
      fgReceivedQty?: number;
      fgQc?: { certificateNo?: string };
    } | null;

    const totalApproved = after?.fgApprovedQty || 0;
    const totalScrap = after?.fgScrapQty || 0;
    const totalReceived = after?.fgReceivedQty || 0;
    const decided = totalApproved + totalScrap >= totalReceived;
    const certificateNo =
      after?.fgQc?.certificateNo || `IC-${wo.woNumber}-${Date.now().toString().slice(-5)}`;

    const setFields: Record<string, unknown> = {
      fgQc: {
        status: decided
          ? totalApproved === 0
            ? 'FAILED'
            : totalScrap > 0
              ? 'PARTIAL'
              : 'PASSED'
          : 'PENDING',
        inspector: actor.name || signature,
        signature,
        certificateNo,
        at: new Date(),
        checks: (input.checks || []).map(c => ({
          name: String(c.name || ''),
          standard: c.standard,
          actual: c.actual,
          result: c.result === 'FAIL' ? 'FAIL' : 'PASS',
        })),
      },
    };
    if (decided) {
      setFields.qcStatus = totalApproved > 0 ? 'PASSED' : 'FAILED';
      setFields.qcGatePassed = totalApproved > 0;
    }

    await WorkOrder.updateOne({ _id: wo._id }, { $set: setFields });

    await logAuditEvent({
      userId: actor.id || '',
      userName: actor.name || signature,
      userRole: actor.role || 'PRODUCTION_MANAGER',
      action: 'APPROVE',
      resource: 'WorkOrder',
      resourceId: String(wo._id),
      resourceName: `Work Order ${wo.woNumber}`,
      details: `${input.actionLabel || 'Output to Production'}: ${approved} approved to ${isSubAssembly ? 'SFG' : 'FG'} store, ${scrap} rejected/scrap.`,
    }).catch(() => {});
  } catch (err) {
    for (const u of undo.reverse()) {
      await u().catch(() => {});
    }
    throw err;
  }

  return {
    workOrder: await WorkOrder.findById(wo._id),
    batch,
  };
}
