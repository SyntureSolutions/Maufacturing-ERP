# Prodexa ERP — Complete End-to-End Business Flow & Navigation Guide

> Mapped step-by-step from `Prodexa_ERP_Flow_Chart.pdf` (Pages 2–10) to the exact modules, menu paths, URLs, and tabs in the present Prodexa ERP software.

---

## High-Level Architecture Overview

```mermaid
flowchart LR
  A["1. Sales & CRM\n(Enquiry → Quote → SO)"] --> B["2. MRP Engine\n(BOM Explosion & Netting)"]
  B --> C["3. Procurement & Inward QC\n(Indent → RFQ → PO → GRN)"]
  B --> D["4. Shop Floor & WIP\n(Work Order → MRN → Stages)"]
  C --> D
  D --> E["5. FG QC, Labels & Stores\n(QR/Barcode → FG Store)"]
  E --> F["6. Dispatch & GST\n(PI → Pick → DC → Tax Invoice)"]
  F --> G["7. Accounts & Reports\n(Vouchers, GL, Ageing, P&L)"]
  D <--> H["8. Labour Job Work\n(Outward & Inward Challans)"]
```

---

## Stage 1 — Sales Enquiry to Sales Order *(PDF Page 2)*

### Stepwise Flow & Software Navigation

| Step | PDF Flow Step | Top Menu Navigation | Direct Route / Tab | What Happens in Software |
| :--- | :--- | :--- | :--- | :--- |
| **1.1** | **Sales Enquiry** *(Domestic / Export)* | **Sales → Enquiries** | `/dashboard/sales` | Create a new enquiry (`DOMESTIC` or `EXPORT`), record customer/contact details, source (`WEBSITE`, `EMAIL`, `PHONE`, `TRADE_SHOW`, `DIRECT`), estimated items & quantities, and country. |
| **1.2** | **Follow-ups & Alerts** *(SMS / Email)* | **Sales → Follow-ups** | `/dashboard/crm?tab=FOLLOW` | Schedule and track pending follow-ups (`CALL`, `SMS`, `EMAIL`) with due dates, outcomes, and alert notifications. |
| **1.3** | **Sales Quotation** *(Domestic / Export)* | **Sales → Quotations** | `/dashboard/transactions/quotation` | Convert an enquiry or create a standalone quotation (`DOMESTIC` with CGST/SGST/IGST, or `EXPORT` with currency, exchange rate, Incoterm, and ports). Supports revisions and discount approval requests. |
| **1.4** | **Quotation Decision: WON vs LOSS** | **Sales → Quotation List & Loss Analysis** | `/dashboard/crm?tab=QUOTES` | Track stages (`ENQUIRY_RECEIVED` → `QUOTATION_SENT` → `UNDER_REVIEW` → `PO_RECEIVED` [WON] or `LOST_DECLINED` [LOSS]). On **LOSS**, capture `lossCategory` (`COMPETITOR`, `PRICE`, `LEAD_TIME`, `SPEC_MISMATCH`, `BUDGET_CANCELLED`, `OTHER`) and `lossReason`. |
| **1.5** | **Sales Order** *(Domestic / Export)* | **Sales → Sales Orders** | `/dashboard/transactions/sales-order` | Raise a Sales Order from a won quotation (or directly), lock prices, run credit check, and approve. Manage fulfilment and holds via **Sales → Order Desk (fulfilment)** (`/dashboard/order-desk`). |
| **1.6** | **Work Order / Job Card** *(MTO vs MTS)* & **Sales Projection** | **Production → Work Orders** | `/dashboard/production` | Choose **Make to Order (MTO)** linked to a Sales Order, or **Make to Stock (MTS)** driven by **Sales Projections** (entered/managed in MRP Planner). |

---

## Stage 2 — MRP (Material Requisition Planning) *(PDF Page 3)*

### Stepwise Flow & Software Navigation

| Step | PDF Flow Step | Top Menu Navigation | Direct Route / Tab | What Happens in Software |
| :--- | :--- | :--- | :--- | :--- |
| **2.1** | **MRP Input: Sales Orders + Sales Projections** | **Planning → Material Planning (MRP)** / **MRP Planner** | `/dashboard/mrp?tab=REQUIREMENTS` & `/dashboard/mrp?tab=PLANNER` | Pulls open **Sales Orders** and **Sales Projections**, explodes multi-level **Bills of Material** (`/dashboard/masters/bom`) for **SFG** and **FG**, and nets against: Required Qty, Available in Stock, Pending Order, Re-Order Level, Pending Work Order → **Required to Purchase**. |
| **2.2** | **MRP History** | **Planning → MRP History** | `/dashboard/mrp?tab=HISTORY` | Audit past MRP runs and generated documents. |
| **2.3A** | **Production Branch:** Work Order → MRN → Input to Production | **Production → Work Orders** → **Material Requests** | `/dashboard/production` → `/dashboard/procurement?tab=MRN` | Auto-generated or manual **Work Orders** trigger **Material Requisition Notes (MRN)** to issue raw materials/SFG from store to the shop floor *(continues in Stage 4)*. |
| **2.3B** | **Procurement Branch:** Purchase Indent → RFQ → Vendor Quotes → Rate Comparison | **Purchase → Purchase Indents** → **Requests for Quotation** | `/dashboard/procurement?tab=INDENTS` → `/dashboard/procurement?tab=RFQ` | Shortfalls create **Purchase Indents**. Indents are bundled into **RFQs**, sent to multiple vendors, vendor quotes are entered, and **Rate Comparison** selects the best landed cost (subtotal + GST + freight) to generate a PO. |

---

## Stage 3 — Procurement, PO Approval, GRN & Inward QC *(PDF Page 4)*

### Stepwise Flow & Software Navigation

| Step | PDF Flow Step | Top Menu Navigation | Direct Route / Tab | What Happens in Software |
| :--- | :--- | :--- | :--- | :--- |
| **3.1** | **Purchase Order Generation** | **Purchase → Purchase Orders** | `/dashboard/transactions/purchase-order` | Raise a PO from an Indent/RFQ or manually. Supports purchase-unit conversions, expected delivery dates, and line-level sources. |
| **3.2** | **P.O. Approval** *(Reject → Revise; Approved → Send to Supplier)* | **Admin → Approvals Inbox** | `/dashboard/approval-matrix` | Multi-tier approval (`Supply Chain` → `Finance` → `Executive`) based on **Approval Rules** (`/dashboard/approvals`). If rejected, revise & resubmit the PO; once approved, dispatch to supplier (with email/vendor acknowledgement tracking). |
| **3.3** | **G.R.N. (Goods Received Note)** | **Purchase → Goods Receipts (GRN)** | `/dashboard/transactions/grn` | Receive physical goods against an ordered PO. Received stock lands in **Quarantine** (`PENDING_QC`) until inward inspection completes. |
| **3.4** | **Purchase Bill / Import Bill of Entry** | **Purchase → Vendor Bills** / **Import Bills of Entry** | `/dashboard/vendor-bills` & `/dashboard/bill-of-entry` | Book vendor bills against GRNs (and record customs **Bill of Entry** for imports), enabling 3-way matching (PO ↔ GRN ↔ Vendor Bill). |
| **3.5** | **Q.C. / Inspection Inward Material** *(Approve vs Reject)* | **Purchase → Goods Receipts (GRN)** or **Production → Quality Checks** | `/dashboard/transactions/grn` & `/dashboard/quality` | Split each GRN line into **Accepted**, **Scrap**, and **Return**. |
| **3.6A** | **Approved → RM/Inward Store & Warehouse (W1, W2, W3)** | **Inventory → Stock & Batches** / **Masters → Storage Locations** | `/dashboard/inventory` & `/dashboard/storage-locations` | Put away accepted batches into configured warehouses, zones, racks, and bins. |
| **3.6B** | **Rejected → RM/Inward Scrap → Purchase Return** | **Purchase → Returns to Vendor** | `/dashboard/grn?tab=RTV` | Rejected material is moved to scrap or returned to the vendor via **Return to Vendor (RTV)**, automatically generating a **Debit Note**. |

---

## Stage 4 — Material Issue, Shop Floor WIP & SFG Stores *(PDF Page 5)*

### Stepwise Flow & Software Navigation

| Step | PDF Flow Step | Top Menu Navigation | Direct Route / Tab | What Happens in Software |
| :--- | :--- | :--- | :--- | :--- |
| **4.1** | **Material Issues From Store (Own Premises) via MRN** | **Production → Material Requests** | `/dashboard/procurement?tab=MRN` | Issue approved RM/SFG batches from store to the Work Order against an MRN. |
| **4.2** | **Input to Production & WIP Received** | **Production → Work Orders** | `/dashboard/production` | Release the Work Order and track material cost issued to production. |
| **4.3** | **Multi-Stage WIP Execution** *(Process A → B → C → D)* | **Production → Shop Floor (WIP)** | `/dashboard/production/wip` | Log stage-by-stage production (`inQty`, `good`, `scrap`, `rework`, operator, notes) and record **Machine Runs & OEE** (`/dashboard/oee`) for Availability, Performance, and Quality. |
| **4.4** | **WIP QC: Accept → SFG Store / Reject → SFG Scrap Store** | **Production → Shop Floor (WIP)** & **Quality Checks** | `/dashboard/production/wip` & `/dashboard/quality` | Good intermediate output moves to **SFG Store** (or transfers directly to parent Work Orders via `sfgIssuedOut` / `sfgReceived`); rejected output moves to **SFG Scrap Store**. |

---

## Stage 5 — WIP SFG QC, FG Output, FG QC & Barcode/QR Labels *(PDF Page 6)*

### Stepwise Flow & Software Navigation

| Step | PDF Flow Step | Top Menu Navigation | Direct Route / Tab | What Happens in Software |
| :--- | :--- | :--- | :--- | :--- |
| **5.1** | **Q.C. for WIP SFG** *(Approve → RM/SFG Store; Reject → Scrap)* | **Production → Quality Checks** | `/dashboard/quality` | Inspect WIP/SFG batches (`IN_PROCESS`); rejected lots trigger **Non-Conformance Reports (NCR)** and move to scrap. |
| **5.2** | **Output from Production (FG Store Received)** | **Production → Work Orders** / **Shop Floor (WIP)** | `/dashboard/production` & `/dashboard/production/wip` | Record Finished Goods received from production (`fgReceivedQty`) plus BOM scrap/by-products. |
| **5.3** | **Q.C. FG (Final Inspection)** *(Approve → FG Store; Reject → FG Scrap Store)* | **Production → Quality Checks** | `/dashboard/quality` | Hard-gated `FINAL` QC inspection: only `PASSED` batches become usable FG stock; `FAILED` quantities move to **FG Scrap Store**. |
| **5.4** | **Barcode / QR Code Label Generation** | **Inventory → Labels & Barcodes** | `/dashboard/labels` | Generate and print Barcode (`Code128`) and QR Code labels for approved FG batches and storage bins before dispatch. |

---

## Stage 6 — Dispatch, Billing & GST Compliance *(PDF Page 7)*

### Stepwise Flow & Software Navigation

| Step | PDF Flow Step | Top Menu Navigation | Direct Route / Tab | What Happens in Software |
| :--- | :--- | :--- | :--- | :--- |
| **6.1** | **Dispatch (Sales Domestic / Sales Export)** | **Sales → Order Desk (fulfilment)** / **Exports & Shipping** | `/dashboard/order-desk` & `/dashboard/export-import` | Track approved Sales Orders ready for dispatch (domestic or export). |
| **6.2** | **Proforma Invoice** | **Sales → Proforma Invoices** | `/dashboard/dispatch?tab=PI` | Issue a Proforma Invoice against a Sales Order (optional advance payment tracking). |
| **6.3** | **Pick List** *(when enabled in Company Profile)* | **Sales → Pick Lists** | `/dashboard/dispatch?tab=PICK` | Warehouse picks reserved batches and confirms picked quantities (`PICKED`). |
| **6.4** | **Delivery Challan (CGST Rule 55)** | **Sales → Delivery Challans** | `/dashboard/dispatch?tab=DC` | Issue Delivery Challan with transporter, vehicle, LR number, and stock movement deduction. |
| **6.5** | **Sales / Tax Invoice** | **Sales → Tax Invoices** | `/dashboard/dispatch?tab=INV` | Generate Tax Invoice from Delivery Challan / Proforma with CGST/SGST/IGST & TCS calculations. |
| **6.6** | **e-Invoice & e-Way Bill Generation** | **GST → e-Invoice & e-Way Bill** (or **Tax Invoices** tab) | `/dashboard/gst?tab=E_INVOICING` | Export NIC-compliant JSON for IRP (IRN + Signed QR) and e-Way Bill portal, and record acknowledgement numbers. |

---

## Stage 7 — Accounts, Vouchers & Financial Reports *(PDF Page 8)*

### Stepwise Flow & Software Navigation

| Category | PDF Flow Item | Top Menu Navigation | Direct Route / Tab |
| :--- | :--- | :--- | :--- |
| **Vouchers** | **Debit Note, Credit Note, Bank Payment, Bank Receipt, Cash Payment, Cash Receipt, Petty Cash, Expense Purchase, Journal Voucher, Contra Entry** | **Accounts → Vouchers** | `/dashboard/financial-accounting` |
| **Vendor Payables** | **Vendor Payments & Payables** | **Accounts → Vendor Payments / Payables** | `/dashboard/vendor-bills?tab=PAYABLES` |
| **Ledgers & Ageing** | **General Ledger** | **Accounts → Ledgers** | `/dashboard/finance?tab=GL_ACCOUNTS` |
| **Receivables** | **Outstanding — Sundry Debtors** | **Accounts → Receivables Ageing** | `/dashboard/finance?tab=AR_AGING` |
| **Payables** | **Outstanding — Sundry Creditors** | **Accounts → Payables** | `/dashboard/vendor-bills?tab=PAYABLES` |
| **Statements** | **Trial Balance, Profit & Loss, Balance Sheet** | **Accounts → Trial Balance, P&L, Balance Sheet** | `/dashboard/accounting-reports` *(and `/dashboard/finance?tab=STATEMENTS`)* |
| **GST Returns** | **GSTR-1 / GSTR-3B & ITC** | **GST → Returns** / **Input Tax Credit** | `/dashboard/gst?tab=RETURNS` & `/dashboard/gst?tab=ITC_MANAGEMENT` |

---

## Stage 8 — Labour Job Work (Subcontracting) *(PDF Page 9)*

### Stepwise Flow & Software Navigation

| Direction | PDF Flow Steps | Top Menu Navigation | Direct Route / Tab | What Happens in Software |
| :--- | :--- | :--- | :--- | :--- |
| **Outward (Sent to Job Worker)** | Material Issues From Store for J/W → P.O. Issue for Job Worker → L/J Issue Challan → L/J Received from Job | **Production → Job Work → Sent to Job Worker** | `/dashboard/jobwork?tab=OUT` | Issue raw/semi-finished materials on a Job Work Issue Challan to an external job worker, track balance at vendor, and receive finished/processed goods back on a Receipt Challan. |
| **Inward (Received for Job Work)** | Material Received From J/W → P.O. Rcvd & Prepare SO → L/J Received Challan → L/J Issue Challan | **Production → Job Work → Received for Job Work** | `/dashboard/jobwork?tab=IN` | Receive customer-supplied material on an Inward Challan, process it, and dispatch back on an Issue Challan with service billing. |
| **GST Compliance** | **ITC-04 Register** | **Production → Job Work → ITC-04** | `/dashboard/jobwork?tab=ITC` | Track quarterly GST ITC-04 movement for goods sent to / received from job workers. |

---

## Stage 9 — Platform Utilities & Governance *(PDF Page 10)*

| PDF Utility | Software Implementation & Navigation |
| :--- | :--- |
| **File Upload Utility (Document Management)** | Built into object pages and transaction drawers (`AttachmentDrawer`, `/api/attachments`) for uploading PDFs/images per document. |
| **Multi-Level Approval** | **Admin → Approval Rules** (`/dashboard/approvals`) & **Approvals Inbox** (`/dashboard/approval-matrix`) for POs, discounts, write-offs, and BOM activations. |
| **Auto E-Mail & Auto SMS Utility** | Configured for Enquiry follow-ups, PO supplier dispatch, and alert notifications (`/api/notifications`, `/api/cron`). |
| **Dashboard Utility** | **Main Dashboard** (`/dashboard`), **Reports → Platform Analytics** (`/dashboard/analytics`), and **Reports → Executive Dashboard** (`/dashboard/executive`). |
| **User-wise Rights & Control** | Role-based screen access (`ROLE_ACCESS` in `components/layout/navigation.ts`) and API-level permission enforcement. |
| **Periodic Locking of Data** | **Admin → Period Lock** (`/dashboard/period-lock`) to freeze accounting/inventory periods against backdated edits. |
| **Alert Management** | **Admin → Notifications** (`/dashboard/notifications`) and top-bar notification bell. |
| **Prodexa ERP to Tally ERP Data Transfer** | **Accounts → Tally Export** (`/dashboard/tally`) to export Tally-compatible XML vouchers & masters. |
| **BI Tool for MIS Reporting** | **Reports → Report Builder** (`/dashboard/bi`) and **Management Reports** (`/dashboard/reports`). |
