import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { startDb, stopDb, call, asRole, asAdmin, state, id } from './harness';
import Product from '@/models/Product';
import Batch from '@/models/Batch';
import BillOfMaterials from '@/models/BillOfMaterials';
import WorkOrder from '@/models/WorkOrder';
import MaterialRequisition from '@/models/MaterialRequisition';
import ScrapEntry from '@/models/ScrapEntry';
import Account from '@/models/Account';
import JournalEntry from '@/models/JournalEntry';
import PeriodLock from '@/models/PeriodLock';

let prodApi: typeof import('@/app/api/production/route');
let prodOneApi: typeof import('@/app/api/production/[id]/route');
let routingApi: typeof import('@/app/api/production/[id]/routing/route');
let stageOutApi: typeof import('@/app/api/production/[id]/stage-output/route');
let inputApi: typeof import('@/app/api/production/[id]/input-to-production/route');
let outputApi: typeof import('@/app/api/production/[id]/output-to-production/route');
let issueSlipPdfApi: typeof import('@/app/api/production/[id]/issue-slip/pdf/route');
let productionSlipPdfApi: typeof import('@/app/api/production/[id]/production-slip/pdf/route');
let issueSlipLib: typeof import('@/lib/issueSlipPdf');
let productionSlipLib: typeof import('@/lib/productionSlipPdf');

beforeAll(async () => {
  await startDb();
  prodApi = await import('@/app/api/production/route');
  prodOneApi = await import('@/app/api/production/[id]/route');
  routingApi = await import('@/app/api/production/[id]/routing/route');
  stageOutApi = await import('@/app/api/production/[id]/stage-output/route');
  inputApi = await import('@/app/api/production/[id]/input-to-production/route');
  outputApi = await import('@/app/api/production/[id]/output-to-production/route');
  issueSlipPdfApi = await import('@/app/api/production/[id]/issue-slip/pdf/route');
  productionSlipPdfApi = await import('@/app/api/production/[id]/production-slip/pdf/route');
  issueSlipLib = await import('@/lib/issueSlipPdf');
  productionSlipLib = await import('@/lib/productionSlipPdf');
});
afterAll(stopDb);

describe('Input to Production -> WIP Stages -> Output to Production flow', () => {
  it('enforces auth on input-to-production and output-to-production endpoints', async () => {
    const fakeId = '65f011111111111111111199';
    const prev = state.user;
    state.user = null;
    try {
      expect((await call(inputApi.GET, 'GET', undefined, { id: fakeId })).status).toBe(401);
      expect((await call(inputApi.POST, 'POST', { action: 'create_mrn' }, { id: fakeId })).status).toBe(401);
      expect((await call(outputApi.GET, 'GET', undefined, { id: fakeId })).status).toBe(401);
      expect((await call(outputApi.POST, 'POST', { approvedQty: 1 }, { id: fakeId })).status).toBe(401);
      expect((await call(issueSlipPdfApi.GET, 'GET', undefined, { id: fakeId })).status).toBe(401);
      expect((await call(productionSlipPdfApi.GET, 'GET', undefined, { id: fakeId })).status).toBe(401);
    } finally {
      state.user = prev;
    }
  });

  it('tracks Input to Production (MRN reserve, shortfall top-up, scan issue, cancel), WIP stages, and Output to Production', async () => {
    asAdmin();

    const category = new mongoose.Types.ObjectId();

    // 1. Setup RM, FG product, BOM, and partial initial batch (10 out of 20 needed)
    const rm = await Product.create({
      sku: 'RM-FRAME-IO',
      barcode: 'BC-RM-FRAME-IO',
      name: 'Alloy Frame IO',
      productType: 'RAW_MATERIAL',
      category,
      uom: 'pcs',
      costPrice: 500,
      sellingPrice: 650,
    });
    const fg = await Product.create({
      sku: 'FG-BIKE-IO',
      name: 'Mountain Bike IO',
      productType: 'FINISHED_GOOD',
      category,
      uom: 'pcs',
      costPrice: 1200,
      sellingPrice: 2500,
    });
    const bom = await BillOfMaterials.create({
      product: fg._id,
      bomNumber: 'BOM-IO-001',
      version: '1.0',
      status: 'ACTIVE',
      components: [{ product: rm._id, quantity: 2, scrapPercentage: 0, unit: 'pcs' }],
      routingSteps: [
        {
          stepNumber: 10,
          operationName: 'Frame Assembly',
          description: 'Assemble alloy frame',
          workCenter: 'Line A',
          estimatedTimeMinutes: 30,
        },
        {
          stepNumber: 20,
          operationName: 'Final Testing',
          description: 'Inspect and test finished bicycle',
          workCenter: 'QC Bay',
          estimatedTimeMinutes: 15,
        },
      ],
    });

    await Batch.create({
      batchNumber: 'RM-IO-B1',
      product: rm._id,
      initialQuantity: 10,
      currentQuantity: 10,
      allocatedQuantity: 0,
      purchasePrice: 500,
      expiryDate: new Date('2035-01-01'),
      store: 'RM',
      qualityStatus: 'APPROVED',
    });

    // 2. Create Work Order for 10 pcs FG (requires 20 pcs RM)
    asRole('PRODUCTION_MANAGER', 'Maya Production');
    const woRes = await call(prodApi.POST, 'POST', {
      woNumber: 'WO-IO-100',
      product: id(fg),
      bom: id(bom),
      quantity: 10,
    });
    expect(woRes.status).toBe(201);
    const woId = id(woRes.json);
    const woNumber = String(woRes.json.woNumber);

    // Move WO to IN_PROGRESS and initialize routing
    expect((await call(prodOneApi.PATCH, 'PATCH', { status: 'IN_PROGRESS' }, { id: woId })).status).toBe(200);
    const routingRes = await call(routingApi.POST, 'POST', { fromBom: true }, { id: woId });
    expect(routingRes.status).toBe(200);
    const seq1 = routingRes.json.stages[0].seq;
    const seq2 = routingRes.json.stages[1].seq;

    // 3. Input to Production: create MRN -> detects shortfall (reserved 10 / required 20)
    const mrnCreate = await call(inputApi.POST, 'POST', { action: 'create_mrn' }, { id: woId });
    expect(mrnCreate.status).toBe(201);
    expect(mrnCreate.json.activeMrn.shortfall).toBe(true);
    expect(mrnCreate.json.requiredLines[0].requiredQty).toBe(20);
    expect(mrnCreate.json.requiredLines[0].reservedQty).toBe(10);
    expect(mrnCreate.json.readiness.status).toBe('SHORTFALL');

    // Top-up reservation after new stock arrives
    await Batch.create({
      batchNumber: 'RM-IO-B2',
      product: rm._id,
      initialQuantity: 15,
      currentQuantity: 15,
      allocatedQuantity: 0,
      purchasePrice: 600,
      expiryDate: new Date('2036-01-01'),
      store: 'RM',
      qualityStatus: 'APPROVED',
    });

    const topUp = await call(inputApi.POST, 'POST', { action: 'reserve_more' }, { id: woId });
    expect(topUp.status).toBe(200);
    expect(topUp.json.activeMrn.shortfall).toBe(false);
    expect(topUp.json.requiredLines[0].reservedQty).toBe(20);
    expect(topUp.json.readiness.status).toBe('READY');

    // Scan-verified issue_materials (10 @ 500 + 10 @ 600 = 11,000 WIP cost)
    const mrnId = id(mrnCreate.json.activeMrn);
    const issueRes = await call(
      inputApi.POST,
      'POST',
      {
        action: 'issue_materials',
        mrnId,
        scans: ['BC-RM-FRAME-IO'],
      },
      { id: woId }
    );
    expect(issueRes.status).toBe(200);
    expect(issueRes.json.requiredLines[0].issuedQty).toBe(20);
    expect(issueRes.json.activeMrn.status).toBe('ISSUED');

    const b1 = await Batch.findOne({ batchNumber: 'RM-IO-B1' }).lean();
    const b2 = await Batch.findOne({ batchNumber: 'RM-IO-B2' }).lean();
    expect(b1?.currentQuantity).toBe(0);
    expect(b2?.currentQuantity).toBe(5);

    const wipAcc = await Account.findOne({ code: '1035' }).lean();
    const rmAcc = await Account.findOne({ code: '1030' }).lean();
    expect(wipAcc?.balance).toBe(11000);
    expect(rmAcc?.balance).toBe(-11000);

    // 4. WIP routing stages progression into fgReceivedQty
    const s1 = await call(
      stageOutApi.POST,
      'POST',
      { seq: seq1, input: 10, good: 10, scrap: 0, rework: 0, operator: 'Op 1' },
      { id: woId }
    );
    expect(s1.status).toBe(200);
    const s2 = await call(
      stageOutApi.POST,
      'POST',
      { seq: seq2, input: 10, good: 10, scrap: 0, rework: 0, operator: 'Op 2' },
      { id: woId }
    );
    expect(s2.status).toBe(200);
    expect(s2.json.fgReceivedQty).toBe(10);

    // 5. Inspect Output to Production GET summary
    const outGet = await call(outputApi.GET, 'GET', undefined, { id: woId });
    expect(outGet.status).toBe(200);
    expect(outGet.json.pendingQty).toBe(10);
    expect(outGet.json.remainingWipCost).toBe(11000);

    // 6. Record Output to Production as PRODUCTION_MANAGER: 6 approved + 1 scrap = 7 processed
    const outPost = await call(
      outputApi.POST,
      'POST',
      {
        approvedQty: 6,
        scrapQty: 1,
        reason: 'Paint scratch on 1 frame',
        signature: 'Maya Production',
        checks: [{ name: 'Torque Check', standard: '25 Nm', actual: '25 Nm', result: 'PASS' }],
      },
      { id: woId }
    );
    expect(outPost.status).toBe(200);
    expect(outPost.json.batch?.batchNumber).toMatch(new RegExp(`^FG-${woNumber}-`));
    expect(outPost.json.batch?.currentQuantity).toBe(6);
    expect(outPost.json.batch?.purchasePrice).toBe(1100);
    expect(outPost.json.outputView.pendingQty).toBe(3);

    const scrapEntry = await ScrapEntry.findOne({ workOrder: woId, store: 'FG_SCRAP' }).lean();
    expect(scrapEntry?.quantity).toBe(1);

    const fgAcc = await Account.findOne({ code: '1040' }).lean();
    const scrapAcc = await Account.findOne({ code: '5050' }).lean();
    const wipAfterFirst = await Account.findOne({ code: '1035' }).lean();
    expect(fgAcc?.balance).toBe(6600);
    expect(scrapAcc?.balance).toBe(1100);
    expect(wipAfterFirst?.balance).toBe(3300);

    // 7. Concurrency test on the remaining 3 units (both ask for 3 simultaneously -> 1 wins 200, 1 fails 409)
    const [rA, rB] = await Promise.all([
      call(outputApi.POST, 'POST', { approvedQty: 3, scrapQty: 0, signature: 'Maya A' }, { id: woId }),
      call(outputApi.POST, 'POST', { approvedQty: 3, scrapQty: 0, signature: 'Maya B' }, { id: woId }),
    ]);
    expect([rA.status, rB.status].sort()).toEqual([200, 409]);

    const woDone = await WorkOrder.findById(woId).lean();
    expect(woDone?.fgApprovedQty).toBe(9);
    expect(woDone?.fgScrapQty).toBe(1);
    expect(woDone?.qcGatePassed).toBe(true);
    expect(woDone?.qcStatus).toBe('PASSED');

    // 8. Complete Work Order once Output to Production settles all received units
    const completeRes = await call(prodOneApi.PATCH, 'PATCH', { status: 'COMPLETED' }, { id: woId });
    expect(completeRes.status).toBe(200);
    expect(completeRes.json.status).toBe('COMPLETED');

    const totalJes = await JournalEntry.countDocuments({ reference: new RegExp(woNumber) });
    expect(totalJes).toBeGreaterThanOrEqual(2);
  });

  it('cancels reserved MRN cleanly and rolls back Output to Production when accounting period is locked', async () => {
    asAdmin();

    const category = new mongoose.Types.ObjectId();
    const rm = await Product.create({
      sku: 'RM-ROLLBACK-IO',
      name: 'Steel Tube IO',
      productType: 'RAW_MATERIAL',
      category,
      uom: 'pcs',
      costPrice: 100,
    });
    const fg = await Product.create({
      sku: 'FG-ROLLBACK-IO',
      name: 'Fork IO',
      productType: 'FINISHED_GOOD',
      category,
      uom: 'pcs',
      costPrice: 300,
    });
    const bom = await BillOfMaterials.create({
      product: fg._id,
      bomNumber: 'BOM-RB-IO',
      version: '1.0',
      status: 'ACTIVE',
      components: [{ product: rm._id, quantity: 1, scrapPercentage: 0, unit: 'pcs' }],
    });
    await Batch.create({
      batchNumber: 'RM-RB-1',
      product: rm._id,
      initialQuantity: 5,
      currentQuantity: 5,
      allocatedQuantity: 0,
      purchasePrice: 100,
      expiryDate: new Date('2035-01-01'),
      store: 'RM',
      qualityStatus: 'APPROVED',
    });

    const woRes = await call(prodApi.POST, 'POST', {
      product: id(fg),
      bom: id(bom),
      quantity: 4,
    });
    expect(woRes.status).toBe(201);
    const woId = id(woRes.json);
    await call(prodOneApi.PATCH, 'PATCH', { status: 'IN_PROGRESS' }, { id: woId });

    // Create MRN and then cancel it -> releases batch allocation back to 0
    const mrnCreate = await call(inputApi.POST, 'POST', { action: 'create_mrn' }, { id: woId });
    expect(mrnCreate.status).toBe(201);
    const bReserved = await Batch.findOne({ batchNumber: 'RM-RB-1' }).lean();
    expect(bReserved?.allocatedQuantity).toBe(4);

    const mrnId1 = id(mrnCreate.json.activeMrn);
    const cancelRes = await call(
      inputApi.POST,
      'POST',
      { action: 'cancel_mrn', mrnId: mrnId1 },
      { id: woId }
    );
    expect(cancelRes.status).toBe(200);
    const mrnAfter = await MaterialRequisition.findById(mrnId1).lean();
    expect(mrnAfter?.status).toBe('CANCELLED');
    const bReleased = await Batch.findOne({ batchNumber: 'RM-RB-1' }).lean();
    expect(bReleased?.allocatedQuantity).toBe(0);

    // Re-create & issue materials, advance fgReceivedQty
    const mrnRe = await call(inputApi.POST, 'POST', { action: 'create_mrn' }, { id: woId });
    expect(mrnRe.status).toBe(201);
    const issueRe = await call(
      inputApi.POST,
      'POST',
      { action: 'issue_materials', mrnId: id(mrnRe.json.activeMrn), scans: ['RM-ROLLBACK-IO'] },
      { id: woId }
    );
    expect(issueRe.status).toBe(200);
    await WorkOrder.updateOne({ _id: woId }, { $set: { fgReceivedQty: 4 } });

    // Lock accounting period and verify Output to Production fails & rolls back WO qty and FG batch creation
    await PeriodLock.create({ kind: 'ACCOUNTING', lockedUpTo: new Date(Date.now() + 86400_000) });
    const blockedOut = await call(
      outputApi.POST,
      'POST',
      { approvedQty: 4, scrapQty: 0, signature: 'Admin Lock Test' },
      { id: woId }
    );
    expect(blockedOut.status).toBeGreaterThanOrEqual(400);

    const woRolledBack = await WorkOrder.findById(woId).lean();
    expect(woRolledBack?.fgApprovedQty || 0).toBe(0);
    expect(await Batch.countDocuments({ product: fg._id })).toBe(0);
    await PeriodLock.deleteMany({});
  });

  it('generates Issue Slip data and A4 PDF with BOM fallback and multi-rate issued batches', async () => {
    asAdmin();
    const category = new mongoose.Types.ObjectId();
    const rm = await Product.create({
      sku: 'RM-SLIP-1',
      barcode: 'BC-SLIP-1',
      name: 'Copper Wire 15.5 SWG',
      productType: 'RAW_MATERIAL',
      category,
      uom: 'kg',
      purchasePrice: 450,
    });
    const fg = await Product.create({
      sku: 'FG-SLIP-1',
      name: 'Stator Coil Assembly',
      productType: 'FINISHED_GOOD',
      category,
      uom: 'pcs',
      costPrice: 1200,
    });
    const bom = await BillOfMaterials.create({
      product: fg._id,
      bomNumber: 'BOM-SLIP-1',
      version: '1.0',
      status: 'ACTIVE',
      components: [{ product: rm._id, quantity: 3, scrapPercentage: 0, unit: 'kg' }],
    });

    const woRes = await call(prodApi.POST, 'POST', {
      product: id(fg),
      bom: id(bom),
      quantity: 4,
    });
    expect(woRes.status).toBe(201);
    const woId = id(woRes.json);

    // Before MRN exists, Issue Slip falls back cleanly to BOM requirements & product purchasePrice
    const preSlip = await issueSlipLib.getIssueSlipData(woId);
    expect(preSlip?.lines.length).toBe(1);
    expect(preSlip?.totalQuantity).toBe(12);
    expect(preSlip?.totalAmount).toBe(5400);

    // After two batches at different costs (500 and 600) are reserved & issued, Issue Slip captures exact batch values
    await Batch.create([
      {
        batchNumber: 'SLIP-B1',
        product: rm._id,
        initialQuantity: 5,
        currentQuantity: 5,
        allocatedQuantity: 0,
        purchasePrice: 500,
        expiryDate: new Date('2035-01-01'),
        store: 'RM',
        qualityStatus: 'APPROVED',
      },
      {
        batchNumber: 'SLIP-B2',
        product: rm._id,
        initialQuantity: 10,
        currentQuantity: 10,
        allocatedQuantity: 0,
        purchasePrice: 600,
        expiryDate: new Date('2036-01-01'),
        store: 'RM',
        qualityStatus: 'APPROVED',
      },
    ]);

    const mrnCreate = await call(inputApi.POST, 'POST', { action: 'create_mrn' }, { id: woId });
    expect(mrnCreate.status).toBe(201);
    const mrnId = id(mrnCreate.json.activeMrn);
    const mrnIssue = await call(
      inputApi.POST,
      'POST',
      { action: 'issue_materials', mrnId, scans: ['BC-SLIP-1'] },
      { id: woId }
    );
    expect(mrnIssue.status).toBe(200);

    const postSlip = await issueSlipLib.getIssueSlipData(woId);
    expect(postSlip?.voucherNo).toBe(mrnCreate.json.activeMrn.number);
    expect(postSlip?.lines.length).toBe(2);
    expect(postSlip?.totalQuantity).toBe(12);
    expect(postSlip?.totalAmount).toBe(6700); // 5*500 + 7*600

    const pdfRes = await call(issueSlipPdfApi.GET, 'GET', undefined, { id: woId });
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.text.startsWith('%PDF-')).toBe(true);

    const missingRes = await call(issueSlipPdfApi.GET, 'GET', undefined, { id: '65f011111111111111111188' });
    expect(missingRes.status).toBe(404);

    // Pre-output Production Slip falls back cleanly to planned quantity and WIP unit cost estimate
    const preProdSlip = await productionSlipLib.getProductionSlipData(woId);
    expect(preProdSlip?.lines.length).toBe(1);
    expect(preProdSlip?.totalQuantity).toBe(4);
    expect(preProdSlip?.totalAmount).toBe(6700);

    // Advance stage receipt & record Output to Production (3 approved, 1 scrap) -> Production Slip reflects created FG batch @ 1675
    await call(prodOneApi.PATCH, 'PATCH', { status: 'IN_PROGRESS' }, { id: woId });
    await WorkOrder.updateOne({ _id: woId }, { $set: { fgReceivedQty: 4 } });
    const outRes = await call(
      outputApi.POST,
      'POST',
      { approvedQty: 3, scrapQty: 1, reason: 'Edge nick', signature: 'Admin Prod' },
      { id: woId }
    );
    expect(outRes.status).toBe(200);

    const postProdSlip = await productionSlipLib.getProductionSlipData(woId);
    expect(postProdSlip?.approvedQty).toBe(3);
    expect(postProdSlip?.scrapQty).toBe(1);
    expect(postProdSlip?.lines.length).toBe(1);
    expect(postProdSlip?.totalQuantity).toBe(3);
    expect(postProdSlip?.lines[0].rate).toBe(1675);
    expect(postProdSlip?.totalAmount).toBe(5025);

    const prodPdfRes = await call(productionSlipPdfApi.GET, 'GET', undefined, { id: woId });
    expect(prodPdfRes.status).toBe(200);
    expect(prodPdfRes.text.startsWith('%PDF-')).toBe(true);

    const prodMissingRes = await call(productionSlipPdfApi.GET, 'GET', undefined, { id: '65f011111111111111111188' });
    expect(prodMissingRes.status).toBe(404);
  });
});
