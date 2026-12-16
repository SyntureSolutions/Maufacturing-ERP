# Prodexa ERP — Complete Fresh Database Setup & End-to-End Flow Guide

> Use this guide when starting from a **brand-new, empty MongoDB database**. Nothing is seeded automatically — every master, sample value, and transaction step below can be entered directly through the UI in exact dependency order.

---

## Phase 0 — Create Your First Admin User (Empty DB Only)

Prodexa ERP does **not** have public self-registration (`/register` explains that accounts are created by an administrator). On an empty database, create your first `ADMIN` user once using Node with `bcryptjs` (so the password is properly hashed for `/login`):

```powershell
node -e "require('dotenv').config(); const mongoose=require('mongoose'), bcrypt=require('bcryptjs'); (async()=>{ await mongoose.connect(process.env.MONGODB_URI); const hash=await bcrypt.hash('123456789', 10); await mongoose.connection.collection('users').insertOne({ name:'Super Admin', email:'admin@company.com', password:hash, role:'ADMIN', isActive:true, createdAt:new Date(), updatedAt:new Date() }); console.log('Admin created'); process.exit(0); })()"
```

Then sign in at `http://localhost:3000/login` with `admin@company.com` / `123456789`.

---

## Phase 1 — Master Data Setup (Enter in This Exact Order)

> **Why order matters:** Items require Categories & HSN; BOMs require Items; GRN Put-Away requires Storage Locations; Sales/Purchase require Customers & Vendors.

### 1. Company Profile
- **Navigate:** **Masters → Company Profile** (`/dashboard/dispatch?tab=COMPANY`)
- **Sample Data to Enter:**
  - **Legal name:** `Apex Mobility Manufacturing Pvt Ltd`
  - **GSTIN:** `27AABCA1234F1Z5` *(State `27` = Maharashtra)*
  - **PAN:** `AABCA1234F`
  - **Address / City / Pincode:** `Plot 42, MIDC Chakan`, `Pune`, `410501`
  - **Bank:** `HDFC Bank`, Account `50200012345678`, IFSC `HDFC0000123`, Branch `Chakan MIDC`
  - **Checkbox:** Keep **Use pick lists before dispatch** checked.
  - Click **Save company profile**.

### 2. Storage Locations *(Required before GRN Put-Away)*
- **Navigate:** **Masters → Storage Locations** (`/dashboard/storage-locations`)
- **Sample Data to Enter:**
  - **Code:** `W1` | **Name:** `Main Warehouse` | **Plant:** `Plant 1`
  - **Zones:** `Z1, Z2` | **Racks:** `R1, R2` | **Bins:** `B1, B2`
  - Save so status is **`In use`**.

### 3. Item Categories & HSN / SAC Codes
1. **Categories:** **Masters → Item List & Categories** (`/dashboard/products`) → Click **New Category**:
   - `Raw Materials`
   - `Components`
   - `Packing Material`
   - `Semi-Finished Goods`
   - `Finished Goods`
2. **HSN Codes:** **Masters → HSN / SAC Codes** (`/dashboard/masters/hsn`):
   - `7306` — Steel Tubes & Pipes (`18%` GST)
   - `8714` — Bicycle Parts & Accessories (`18%` GST)
   - `4819` — Corrugated Packing Boxes (`12%` GST)
   - `8712` — Bicycles, not motorized (`12%` GST)

### 4. Items (Item Master)
- **Navigate:** **Masters → Items** (`/dashboard/masters/items`) → Click **New** (`Ctrl + N`) for each item below:

| Code (SKU) | Name | Type | Category | Unit | HSN | GST % | Purchase Rate (₹) | Selling Rate (₹) | Reorder Level |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `RM-STL-001` | Seamless Steel Frame Tube | `Raw Material` | Raw Materials | `pcs` | `7306` | `18` | `1200` | `0` | `10` |
| `CMP-BRK-001` | Hydraulic Disc Brake Set | `Raw Material` | Components | `set` | `8714` | `18` | `2500` | `0` | `5` |
| `PKG-BOX-001` | Heavy Corrugated Carton | `Packing Material` | Packing Material | `unit` | `4819` | `12` | `180` | `0` | `10` |
| `SFG-FRM-001` | Welded & Coated Frame | `Semi-finished` | Semi-Finished Goods | `pcs` | `8714` | `18` | `0` | `0` | `2` |
| `FG-BIK-001` | Urban Commuter Bicycle | `Finished Good` | Finished Goods | `unit` | `8712` | `12` | `0` | `18500` | `5` |

- On the **Stock & Planning** tab of each item, keep **Stock Type** = `STOCKABLE`, **Batch Managed** = checked, **MRP Type** = `Plan by MRP (PD)`.

### 5. Bills of Material (BOM) & Stages *(Required before MRP)*
- **Navigate:** **Masters → Bills of Material** (`/dashboard/masters/bom`) → Click **New** (`Ctrl + N`):
  - Every new BOM is assigned a sequential **BOM Number** (`BOM-YYYY-NNNN`, e.g., `BOM-2026-0001`) and version (`v1`, `v2`, …).
  - Any unused BOM version (`Draft`, `Waiting for approval`, `Active`, or `Obsolete`) can be removed using **Delete BOM** (unless a Work Order already references it).
  1. **BOM 1 (Semi-Finished):** Product = `SFG-FRM-001` (`Welded & Coated Frame`), Base Qty = `1 pcs`
     - **Component:** `RM-STL-001` × `1` pcs
     - **Operations:** `1. Cutting`, `2. Welding`, `3. Powder Coating`
     - Save and click **Activate**.
  2. **BOM 2 (Finished Good):** Product = `FG-BIK-001` (`Urban Commuter Bicycle`), Base Qty = `1 unit`
     - **Components:** `SFG-FRM-001` × `1` pcs, `CMP-BRK-001` × `1` set, `PKG-BOX-001` × `1` unit *(or put `RM-STL-001` directly if testing single-level BOM)*
     - **Operations:** `1. Frame Prep`, `2. Wheel & Brake Fitment`, `3. Final Assembly`
     - Save and click **Activate**.

### 6. Vendors & Customers
1. **Vendors:** **Masters → Vendors** (`/dashboard/vendors`) → **New Vendor**:
   - **Code:** `SUP-001` | **Name:** `Bharat Alloy & Components Ltd` | **GSTIN:** `27AABCB5678G1Z2` *(Maharashtra `27`)* | **City:** `Pune` | **Email:** `sales@bharatalloy.example`
2. **Customers:** **Masters → Customers** (`/dashboard/dispatch?tab=CUSTOMERS`) → **New customer**:
   - **Code:** `CUST-001` | **Name:** `Metro Cycles Retail Pvt Ltd` | **GSTIN:** `27AABCM9012H1Z8` *(Maharashtra `27`)* | **City:** `Mumbai` | **Credit Limit:** `500000` | **Payment Terms:** `NET 30`

### 7. Optional Masters (For OEE, People & Approvals)
- **Machines:** **Masters → Machines** (`/dashboard/oee`) — e.g., `MCH-01` (`CNC Tube Cutter`, Ideal Rate `60 units/hr`).
- **Employees:** **Masters → Employees** (`/dashboard/labour?tab=WORKFORCE`) — add shop-floor operators for Attendance & Payroll.
- **Chart of Accounts:** **Accounts → Ledgers** (`/dashboard/finance?tab=GL_ACCOUNTS`) — verify or add Sales, Purchase, Inventory, Bank, Debtors, Creditors ledgers.

---

## Phase 2 — Complete End-to-End Operational Flow (With Sample Inputs)

### Step 1: Sales Enquiry → Follow-Up → Quotation → Sales Order
1. **Sales Enquiry:** **Sales → Enquiries** (`/dashboard/sales`)
   - Click **New Enquiry** → Customer: `Metro Cycles Retail Pvt Ltd`, Region: `DOMESTIC`, Item: `FG-BIK-001` (`Urban Commuter Bicycle`), Qty: `10`.
2. **Follow-Up:** **Sales → Follow-ups** (`/dashboard/crm?tab=FOLLOW`)
   - Schedule a `CALL` follow-up and mark it **Done** with outcome `"Customer requested formal quote"`.
3. **Sales Quotation:** **Sales → Quotations** (`/dashboard/transactions/quotation`)
   - Click **New** (`Ctrl + N`), pick Customer `Metro Cycles Retail Pvt Ltd`, add `FG-BIK-001` × `10` @ `₹18,500`, **Save**.
   - Click **Send** (`QUOTATION_SENT`).
4. **Win Quotation → Raise Sales Order:**
   - Click **Won → Sales Order** on the quotation.
   - When prompted for **Customer's PO number**, enter `MC/PO/2026-001` → click **OK**.
   - Open the newly created **Sales Order** (`/dashboard/transactions/sales-order`) and click **Approve**.
   - *Result:* Since FG stock is `0`, the Sales Order shows an allocation shortfall and needs production.

---

### Step 2: BOM Verification → MRP → Purchase Indent → Purchase Order
> **Plan to Produce Flow:** `Bill of Materials → MRP → Work Order → Material Request → Shop Floor (WIP) → Quality Check → Finished Stock`
1. **Confirm Active BOMs:** Ensure `SFG-FRM-001` and `FG-BIK-001` have `Active` default BOMs under **Masters → Bills of Material** (`/dashboard/masters/bom`).
2. **Run MRP:** **Planning → MRP Planner** (`/dashboard/mrp?tab=PLANNER`)
   - Click **Preview** or **Run & save**. MRP explodes each manufactured item's active BOM, shows its **BOM Ref** (`BOM-YYYY-NNNN · v1`, or flags `Create BOM` / `No active BOM` if missing), and calculates shortages for `RM-STL-001` (`10`), `CMP-BRK-001` (`10`), and `PKG-BOX-001` (`10`).
   - Click **Create purchase indents** and **Create work orders**. Both carry the **BOM reference** (`BOM` / `bomRefs`) from the MRP run.
3. **Purchase Indent → Purchase Order:**
   - Go to **Purchase → Purchase Indents** (`/dashboard/procurement?tab=INDENTS`) → select the approved indent lines (or go to **Purchase → Purchase Orders** `/dashboard/transactions/purchase-order` → **New**).
   - Select Vendor `SUP-001` (`Bharat Alloy & Components Ltd`), add `RM-STL-001` × `20`, `CMP-BRK-001` × `20`, `PKG-BOX-001` × `20` (buying a bit extra above 10 keeps safety stock healthy; ensure non-zero unit rates are entered).
   - **Save** the PO, and click **Approve** on the PO card if it lands in `Pending Approval` so it becomes **`Approved / Ordered`**.

---

### Step 3: GRN → Inward QC → Put-Away *(Makes Raw Materials `Available`)*
1. **Create GRN:** **Purchase → Goods Receipts (GRN)** (`/dashboard/transactions/grn`) → **New** (`Ctrl + N`).
   - Select your `Approved / Ordered` PO.
   - Enter **Vendor Challan No.:** `CH-2026-101`, **Vehicle No.:** `MH12AB1234`, **Receiving Now:** `20` for each line, **Expiry Date:** `2028-12-31`.
   - Click **Save**. *(Status = `In Quarantine`; `On Hand = 20`, `Available = 0`.)*
2. **Inward QC:**
   - Click **Inward QC / Inspect** on the GRN, enter **Accepted Qty:** `20` (`0` Scrap, `0` Return) for each line, and save.
3. **Put-Away:**
   - Click **`Put away`** in the **Location** column for each line and assign **`W1` / `Z1` / `R1` / `B1`**.
   - *Verify:* Go to **Inventory → Stock by Item** (`/dashboard/inventory/items`) → all 3 raw/packing items now show **`AVAILABLE: 20` (`In stock`)**!
4. *(Optional Accounting)* Book the **Vendor Bill** under **Purchase → Vendor Bills** (`/dashboard/vendor-bills`) and pay it under **Accounts → Financial Accounting → Bank payment** (`/dashboard/financial-accounting?tab=BANK_PAYMENT`).

---

### Step 4: Work Order → MRN Issue → Shop Floor (WIP) → Final FG QC → Labels
1. **Start Work Order:** **Production → Work Orders** (`/dashboard/production`)
   - Open your `MTO` Work Order for `FG-BIK-001` × `10` (or create one with `Demand type = Make to Order` linked to your Sales Order) and click **Start** (`IN_PROGRESS`).
2. **Issue Materials (MRN):** **Production → Material Requests** (`/dashboard/procurement?tab=MRN`)
   - Select the Work Order → click **Create MRN & reserve stock**.
   - Click **Issue from store** → scan the barcode or enter the exact SKU of each reserved item → **Confirm issue**.
   - *Result:* Raw materials are deducted from `W1` and their cost is transferred to the Work Order's WIP value.
3. **Shop Floor (WIP):** **Production → Shop Floor (WIP)** (`/dashboard/production/wip`)
   - For each stage (`Cutting` → `Welding` → `Assembly`), click **Log stage output**, enter `Input Qty: 10`, `Good Qty: 10`, `Scrap: 0`, `Rework: 0`, Operator: `Ramesh`, and **Save**.
4. **Final FG QC:**
   - Sign off **FG QC** on the WIP board (or pass `FINAL` inspection under **Production → Quality Checks** `/dashboard/quality`).
   - *Verify:* On **Inventory → Stock by Item** (`/dashboard/inventory/items`), `FG-BIK-001` now shows **`AVAILABLE: 10`** in `FG` store!
5. **Print Labels:** **Inventory → Labels & Barcodes** (`/dashboard/labels`) → print Barcode/QR labels for the `FG-BIK-001` batch.

---

### Step 5: Dispatch → Delivery Challan → Tax Invoice → e-Invoice / e-Way Bill
1. **Proforma Invoice:** **Sales → Proforma Invoices** (`/dashboard/dispatch?tab=PI`) → select your Sales Order → issue Proforma Invoice.
2. **Pick List:** **Sales → Pick Lists** (`/dashboard/dispatch?tab=PICK`) → confirm picked quantities (`10` units of `FG-BIK-001`).
3. **Delivery Challan:** **Sales → Delivery Challans** (`/dashboard/dispatch?tab=DC`) → select the Sales Order/Pick List, enter Transporter `BlueDart Surface`, Vehicle `MH12XY9876`, LR No. `LR-501`, and issue Delivery Challan.
   - *Result:* `10` units of `FG-BIK-001` are deducted from stock; Sales Order becomes **`Fulfilled`**.
4. **Tax Invoice:** **Sales → Tax Invoices** (`/dashboard/dispatch?tab=INV`) → generate the GST Tax Invoice from the Delivery Challan.
5. **e-Invoice & e-Way Bill:** Download the NIC JSON on `/dashboard/dispatch?tab=INV` or **GST → e-Invoice & e-Way Bill** (`/dashboard/gst?tab=E_INVOICING`).

---

### Step 6: Customer Receipt, Accounting Reports & Live Analytics
1. **Customer Payment Receipt:** Hover **Accounts → Financial Accounting → Bank receipt** (`/dashboard/financial-accounting?tab=BANK_RECEIPT`) *(nested dropdown also provides Bank payment, Cash payment, Cash receipt, Debit note, Credit note, Expense, Petty cash, Journal, and Contra)*.
   - Create a **Bank Receipt** (`BANK_RECEIPT`) for Customer `Metro Cycles Retail Pvt Ltd` against the Tax Invoice amount (`₹2,07,200` including 12% GST).
   - *Result:* Tax Invoice status updates to **`PAID`**.
2. **Verify Financial Reports:**
   - **Accounts → Receivables Ageing** (`/dashboard/finance?tab=AR_AGING`)
   - Hover **Accounts → Accounting Reports** (`/dashboard/accounting-reports?tab=...`) to jump directly to **General Ledger** (`?tab=ledger`), **Outstanding - Sundry Debtors** (`?tab=debtors`), **Outstanding - Sundry Creditors** (`?tab=creditors`), **Trial Balance** (`?tab=trial`), **Profit & Loss** (`?tab=pnl`), or **Balance Sheet** (`?tab=bs`).
3. **Verify Live Graphical Analytics:**
   - Open the **Main Dashboard** (`/dashboard`) or **Reports → Platform Analytics** (`/dashboard/analytics`) to see your real-time Revenue, Procurement Spend, Order-to-Cash Funnel, Production Output, Inventory Health, and QC metrics updated dynamically from MongoDB.
