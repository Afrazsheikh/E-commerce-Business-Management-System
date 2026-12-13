# VyaparLedger — E-Commerce Seller Management, Inventory & Profit-Loss System

A production-ready Next.js (App Router) + TypeScript + Tailwind CSS + **MongoDB Atlas** business management system built for an Indian e-commerce seller operating on **Meesho**, **Flipkart**, and **Amazon** (`INR ₹`, Indian GST CGST/SGST/IGST).

## Key Features

- **Centralized P&L Accounting Engine (`src/lib/accounting/engine.ts`)**:
  - Calculates **True Net Profit** excluding output GST, after valid sales reversals, historical COGS snapshots, marketplace fees, non-recoverable fee GST, return/RTO fees, operating expenses, confirmed inventory write-offs, and actual recovered claims.
  - Prevents double-counting: excludes `product_purchase` expenses (COGS applies on sale/write-off), separates cash settlements from revenue, excludes ITC-eligible input GST from expenses, and excludes pending claims until actually recovered.
- **Immutable Inventory Ledger (`inventory_movements` collection)**:
  - Tracks **Sellable**, **Reserved**, **Damaged**, **Missing**, and **Wrong Item** buckets separately using MongoDB multi-document ACID transactions (`src/lib/mongodb/transactions.ts`).
  - Enforces physical inspection before restoring sellable stock on Customer Returns or RTOs.
  - Wrong-product & empty-box returns never auto-restore original SKU sellable stock.
- **Orders & Marketplace Fee Overrides**:
  - Multi-SKU manual order entry with unique index protection on `(owner_id, marketplace_id, marketplace_order_id)`.
  - Saves `product_cost_snapshot` at order creation so future purchase cost updates never alter historical profit.
  - Per-marketplace default fee templates with per-item override capability.
- **Purchases, Expenses, Settlements & Claims**:
  - Supplier purchase invoices with CGST/SGST/IGST & atomic receipt into inventory.
  - Business expense ledger with ITC eligibility separation.
  - Marketplace bank settlement reconciliation (Expected vs Bank Received, TDS/TCS).
  - SPF / Safe-T claim tracking (`Not Filed` → `Pending` → `Recovered` / `Rejected`).
- **17 Live Reports & Exports**:
  - Daily/Monthly Sales, Monthly/Yearly P&L with period comparison, Product/SKU/Marketplace P&L, Return/RTO/Wrong Return reports, Inventory Valuation, Low Stock, Settlements, Expenses, GST Summary, and Claims.
  - Export any report or table to **CSV (PapaParse)**, **Excel `.xlsx` (ExcelJS)**, or **Print**.

---

## Tech Stack

- **Frontend**: Next.js (App Router), TypeScript, Tailwind CSS, shadcn/ui (Radix), Lucide React, Recharts
- **Backend & Database**: Next.js Server Actions, **MongoDB Atlas** (`mongodb` Node.js driver with ACID transactions & automatic unique indexes)
- **Authentication**: Email/Password with `bcryptjs` + signed HTTP-only JWT cookies (`jose`)
- **Forms & Validation**: React Hook Form, Zod
- **Exports & Testing**: ExcelJS, PapaParse, date-fns, Vitest

---

## Local Development Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and set your MongoDB Atlas URI and session secret:

```env
MONGODB_URI=mongodb+srv://username:password@cluster0.example.mongodb.net/?appName=Cluster0
MONGODB_DB_NAME=vyaparledger
AUTH_SECRET=replace-with-a-strong-32-char-random-secret-key
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

> **Security Note**: Never commit `.env.local` or real database credentials to Git. `.gitignore` already ignores `.env*` while keeping `.env.example`.

### 3. Run Tests & Start Locally

```bash
# Run automated accounting & inventory tests (all 12 business scenarios)
npm test

# Start development server
npm run dev
```

Visit [http://localhost:3000](http://localhost:3000) and click **New seller? Create account** on `/login`. Your profile, `Main Warehouse`, and default settings for `Meesho`, `Flipkart`, and `Amazon` are created automatically in MongoDB.

---

## Vercel Deployment Instructions

1. Push this repository to GitHub.
2. Import the repository in [vercel.com/new](https://vercel.com/new).
3. Add these environment variables in Vercel Project Settings:
   - `MONGODB_URI`
   - `MONGODB_DB_NAME` (`vyaparledger`)
   - `AUTH_SECRET` (strong random secret)
   - `NEXT_PUBLIC_APP_URL` (your `https://your-app.vercel.app` URL)
4. In MongoDB Atlas **Network Access**, allow Vercel IP access (`0.0.0.0/0` or Vercel integration).
5. Deploy!
