# Product Requirements Document (PRD)

## Computer Store Inventory Management Application

**Document version:** 1.0\
**Date:** December 2, 2026\
**Product type:** Mobile-first web application / PWA\
**Interface language:** Bahasa Indonesia\
**Primary data store:** Google Sheets\
**Authentication:** Google Sign-In

------------------------------------------------------------------------

## 1. Product Overview

The Computer Store Inventory Management Application is a lightweight,
mobile-first inventory system designed for computer stores, computer
hardware retailers, laptop shops, and IT equipment suppliers.

The application helps store owners and staff manage product catalogs,
incoming stock, outgoing stock, and physical stock counts. It uses
Google Sheets as the primary inventory data store. Each Google account
is assigned its own dedicated spreadsheet, keeping each store's
inventory data separate.

Although this PRD is written in English, **all user-facing interface
text, navigation labels, buttons, forms, notifications, validation
messages, and reports must be in Bahasa Indonesia**.

### 1.1 Product Goals

-   Provide a simple way to manage computer-store inventory.
-   Record incoming and outgoing stock accurately.
-   Support computer-specific product attributes such as brand, model,
    specifications, SKU, barcode, and serial number.
-   Support stock opname and stock adjustments.
-   Provide downloadable database backups and reliable restore
    functionality.
-   Allow users to access their data through their own Google account
    and spreadsheet.
-   Deliver a responsive experience optimized for smartphones.

### 1.2 Target Users

-   Independent computer stores.
-   Laptop and desktop retailers.
-   Computer hardware and accessories shops.
-   Computer assembly and gaming PC stores.
-   IT equipment distributors.
-   Small computer repair shops that also sell parts and accessories.

### 1.3 Product Scope

The initial release focuses on inventory control rather than full
point-of-sale or accounting functionality.

**Included in MVP** - Google Sign-In. - Dedicated Google Spreadsheet
provisioning per account. - Product catalog and product categories. -
Units of measurement. - Incoming stock transactions. - Outgoing stock
transactions. - Stock opname. - Stock movement history. - Low-stock and
out-of-stock indicators. - Database backup and restore. - Basic
inventory dashboard.

**Out of scope for MVP** - Sales invoicing and cashier/POS workflows. -
Purchase orders and supplier payment management. - Accounting and
profit/loss reports. - Multi-branch inventory. - Multi-warehouse
transfers. - Repair/service job management. - Marketplace integrations.

------------------------------------------------------------------------

## 2. Product Principles

1.  **One Google account, one inventory workspace.** Each account is
    linked to a dedicated spreadsheet.
2.  **Bahasa Indonesia UI.** All user-facing content must use Indonesian
    terminology.
3.  **Mobile-first.** Common tasks must be easy to complete using a
    phone.
4.  **Ledger-based stock tracking.** Every stock change must create a
    traceable movement record.
5.  **Safe data recovery.** Restore operations must be validated and
    preceded by an automatic backup.
6.  **Backend-controlled data access.** The frontend must not write
    directly to Google Sheets.

------------------------------------------------------------------------

## 3. User Roles and Workspace Model

### 3.1 MVP User Model

The MVP supports one Google account owner per workspace.

The owner can: - View and manage product data. - Record incoming and
outgoing stock. - Perform stock opname. - View stock movement history. -
Manage workspace settings. - Download backups and restore data. - Open
the linked Google Spreadsheet.

### 3.2 Future User Model

A later release may support multiple staff accounts within one
workspace, with roles such as: - **Pemilik:** full access. - **Admin:**
manage products and inventory transactions. - **Staff Gudang:** record
stock movements and stock opname. - **Viewer:** read-only access.

Multi-user access is not required for MVP.

------------------------------------------------------------------------

## 4. Authentication and Google Spreadsheet Provisioning

### 4.1 Google Sign-In

Users must be able to authenticate using their Google account.

Requirements: - Sign in with Google. - Sign out. - Display Google
profile name, email, and avatar. - Maintain a secure application
session. - Handle expired access tokens. - Request reauthorization when
required. - Verify access to the user's linked spreadsheet.

Use Google's stable account identifier (`sub`) as the account identity.
Email must not be the sole permanent identifier because an email address
can change.

### 4.2 First-Time Workspace Setup

When a user signs in for the first time:

1.  Authenticate the user with Google.
2.  Retrieve the Google `sub` and email address.
3.  Check whether the account already has a workspace.
4.  If no workspace exists, create a spreadsheet from the application's
    template.
5.  Create and initialize all required worksheets and headers.
6.  Save the spreadsheet ID and integration metadata in the application
    backend.
7.  Display a successful setup message in Bahasa Indonesia.
8.  Redirect the user to the dashboard.

For returning users, load the existing workspace and validate access.

### 4.3 Google Permissions and Token Handling

-   Request only the Google OAuth scopes needed for sign-in and
    spreadsheet/Drive operations.
-   Use the minimum required Drive access model.
-   Store refresh tokens encrypted on the backend.
-   Do not expose OAuth client secrets or refresh tokens to the browser.
-   Provide a clear reauthorization flow if access is revoked.
-   Explain to users why spreadsheet permissions are requested.

------------------------------------------------------------------------

## 5. Computer Store Product Catalog

The product catalog must support common computer-store inventory types,
including laptops, desktops, processors, motherboards, memory, storage,
graphics cards, monitors, printers, networking devices, peripherals,
cables, and accessories.

### 5.1 Product Categories

Users can: - Create, edit, activate, and deactivate categories. - Search
categories. - View the number of products in each category. - Prevent
deletion of categories that are still referenced by products.

Suggested default categories: - Laptop - Desktop / PC Rakitan -
Processor - Motherboard - RAM - SSD - HDD - VGA / Graphics Card -
Monitor - Keyboard - Mouse - Printer - Networking - Power Supply -
Casing - Cooling - UPS - Kabel dan Konektor - Aksesoris - Software -
Lainnya

Default categories may be edited or removed if unused.

### 5.2 Units of Measurement

Users can manage units such as: - Pcs - Unit - Set - Box - Pack - Roll -
Meter

Each product must have one default unit.

### 5.3 Product Fields

  Field                 Description                          Required
  --------------------- ------------------------------------ ----------
  Product ID            Unique UUID                          Yes
  SKU / Kode Barang     Internal product code                Yes
  Barcode               EAN/UPC or store barcode             No
  Product Name          Product display name                 Yes
  Category              Product category                     Yes
  Brand                 Manufacturer or brand                No
  Model                 Model or part number                 No
  Specifications        Product specifications               No
  Unit                  Unit of measurement                  Yes
  Minimum Stock         Low-stock threshold                  Yes
  Storage Location      Shelf, rack, or warehouse location   No
  Track Serial Number   Whether serial tracking is enabled   Yes
  Warranty Period       Warranty duration or notes           No
  Product Image         Optional image                       No
  Description           Additional notes                     No
  Status                Active / Inactive                    Yes
  Created At            Creation timestamp                   System
  Updated At            Last update timestamp                System
  Deleted At            Soft-delete timestamp                System

### 5.4 Computer-Specific Product Information

The product form should support optional attributes useful for computer
hardware:

-   Brand, e.g. ASUS, Lenovo, Acer, HP, Intel, AMD, Samsung.
-   Model or part number.
-   Processor model.
-   RAM capacity and type.
-   Storage capacity and type.
-   GPU model.
-   Screen size and resolution.
-   Connectivity or interface.
-   Warranty information.

These attributes should be stored in a flexible specifications field or
structured optional fields. Avoid making every technical attribute
mandatory because different product categories have different
specifications.

### 5.5 Serial Number Tracking

Serial number tracking is particularly important for laptops, desktops,
monitors, printers, and selected hardware components.

Requirements: - Allow serial number tracking to be enabled per
product. - Record serial numbers for incoming stock when applicable. -
Select or scan serial numbers when recording outgoing stock. - Prevent
the same active serial number from being assigned to multiple units
within the same workspace. - Show serial number status and movement
history. - Allow products without serial numbers to use quantity-only
tracking.

For serial-tracked products, introduce a `PRODUCT_SERIALS` worksheet.
Each physical unit should have its own serial record and status, such as
`IN_STOCK`, `SOLD_OR_ISSUED`, or `RETURNED`.

------------------------------------------------------------------------

## 6. Incoming Stock Module (Barang Masuk)

### 6.1 Purpose

Record stock received by the store, including supplier purchases,
customer returns, opening stock, and other stock additions.

### 6.2 Features

-   Create an incoming stock transaction.
-   Add multiple products to one transaction.
-   Enter quantities.
-   Record supplier or source.
-   Record invoice or delivery-note reference.
-   Add notes.
-   View transaction history.
-   View transaction details.
-   Print or share a transaction summary.
-   Cancel an eligible transaction using a reversal movement rather than
    deleting history.

### 6.3 Incoming Transaction Fields

  Field                Description
  -------------------- ------------------------------------------
  Transaction ID       Generated automatically
  Transaction Number   e.g. `IN-2026-000001`
  Transaction Date     Defaults to current date
  Source / Supplier    Optional supplier name
  Reference Number     Supplier invoice or delivery note
  Items                One or more products
  Quantity             Received quantity
  Unit Cost            Optional for MVP
  Serial Numbers       Required when serial tracking is enabled
  Notes                Optional
  Created By           Authenticated user
  Created At           System timestamp

### 6.4 Workflow

1.  Open **Barang Masuk**.
2.  Select **Tambah Barang Masuk**.
3.  Enter the date and source information.
4.  Search and select products.
5.  Enter quantities and serial numbers when required.
6.  Review the transaction summary.
7.  Confirm and save.
8.  The backend validates and writes the transaction and stock
    movements.
9.  The product's available stock is updated or recalculated from the
    ledger.

### 6.5 Stock Rule

`Ending Stock = Previous Stock + Incoming Quantity`

A transaction must not be shown as successful until its data has been
persisted successfully.

------------------------------------------------------------------------

## 7. Outgoing Stock Module (Barang Keluar)

### 7.1 Purpose

Record stock leaving the store for sales, internal use, transfers
handled outside the MVP, damaged goods, returns to suppliers, or other
reasons.

This module records inventory movement only. It is not a full cashier or
sales invoicing module.

### 7.2 Features

-   Create an outgoing stock transaction.
-   Add multiple products.
-   Enter outgoing quantities.
-   Record destination or reason.
-   Record recipient or customer name.
-   Record reference number.
-   Add notes.
-   Select serial numbers for serial-tracked products.
-   View transaction history and details.
-   Print or share a transaction summary.
-   Cancel eligible transactions through reversal movements.

### 7.3 Outgoing Transaction Fields

  -----------------------------------------------------------------------
  Field                               Description
  ----------------------------------- -----------------------------------
  Transaction ID                      Generated automatically

  Transaction Number                  e.g. `OUT-2026-000001`

  Transaction Date                    Defaults to current date

  Outgoing Type                       Penjualan, Pemakaian, Barang Rusak,
                                      Retur Supplier, Lainnya

  Recipient                           Optional customer or recipient

  Reference Number                    Optional invoice or document
                                      reference

  Items                               One or more products

  Quantity                            Quantity issued

  Serial Numbers                      Required when serial tracking is
                                      enabled

  Notes                               Optional

  Created By                          Authenticated user

  Created At                          System timestamp
  -----------------------------------------------------------------------

### 7.4 Validation Rules

-   Quantity must be greater than zero.
-   Product must be active.
-   Stock must not become negative by default.
-   The interface must display available stock when a product is
    selected.
-   The backend must revalidate stock immediately before committing the
    transaction.
-   Serial numbers must belong to the selected product and be available.
-   Duplicate submissions must not create duplicate movements.

### 7.5 Stock Rule

`Ending Stock = Previous Stock - Outgoing Quantity`

------------------------------------------------------------------------

## 8. Stock Opname Module

### 8.1 Purpose

Allow users to compare system stock with actual physical stock in the
store or storage area.

### 8.2 Features

-   Create a stock opname session.
-   Count all products or selected categories.
-   Display system quantity.
-   Enter actual physical quantity.
-   Calculate discrepancies automatically.
-   Record discrepancy notes.
-   Save an unfinished session as a draft.
-   Review discrepancy summaries.
-   Finalize a stock opname.
-   Generate stock adjustment movements.
-   View historical opname sessions.

### 8.3 Stock Opname Fields

  Field               Description
  ------------------- ---------------------------------------------
  Opname ID           Unique identifier
  Opname Number       Generated automatically
  Opname Name         e.g. `Stok Opname Desember 2026`
  Opname Date         Date of physical count
  Scope               All products or selected categories
  Product             Product being counted
  System Quantity     Quantity captured for the session
  Physical Quantity   Quantity entered by the user
  Difference          Physical minus system quantity
  Notes               Optional discrepancy explanation
  Status              Draft / In Progress / Finalized / Cancelled
  Finalized At        Finalization timestamp

### 8.4 Difference Calculation

`Difference = Physical Quantity - System Quantity`

Example:

  Product              System   Physical   Difference
  ------------------ -------- ---------- ------------
  SSD Kingston 1TB         10          8           -2
  RAM DDR4 8GB             15         17           +2
  Mouse Logitech           20         20            0

Status labels in the Indonesian interface: - **Sesuai:** difference
equals zero. - **Kurang:** difference is negative. - **Lebih:**
difference is positive.

### 8.5 Finalization Rules

-   A draft can be edited.
-   Finalization requires explicit confirmation.
-   Finalization creates adjustment movements for products with non-zero
    differences.
-   Finalized sessions cannot be edited directly.
-   Corrections must be made through a separately recorded adjustment or
    reversal.
-   The system must preserve the original system quantity snapshot.
-   The system should prevent or clearly handle stock movements during
    an active count.

For MVP, the safest approach is to capture a stock snapshot when the
opname session begins and use a controlled finalization process. The
backend must account for movements occurring after the snapshot so that
finalization does not overwrite legitimate incoming or outgoing
transactions.

For serial-tracked products, the opname workflow should reconcile
individual serial numbers as well as quantities.

------------------------------------------------------------------------

## 9. Stock Movement Ledger

### 9.1 Purpose

The stock movement ledger is the auditable record of every inventory
change. It is the source for stock reconciliation and movement history.

### 9.2 Movement Types

-   `IN`
-   `OUT`
-   `OPNAME_ADJUSTMENT`
-   `MANUAL_ADJUSTMENT`
-   `REVERSAL`

### 9.3 Ledger Fields

  Field              Description
  ------------------ ----------------------------------------
  Movement ID        Unique UUID
  Product ID         Related product
  Reference Type     Incoming, outgoing, opname, adjustment
  Reference ID       Related transaction ID
  Movement Type      Movement classification
  Quantity In        Incoming quantity
  Quantity Out       Outgoing quantity
  Balance After      Recorded balance after movement
  Transaction Date   Business transaction date
  Created At         System timestamp
  Created By         User identifier

### 9.4 Stock Calculation

`Current Stock = Total Quantity In - Total Quantity Out`

The application must not rely only on a manually editable stock field in
the product master. Stock should be derived from the ledger or
reconciled against it. A cached balance may be maintained for
performance, but it must be rebuildable from movement records.

------------------------------------------------------------------------

## 10. Dashboard

### 10.1 Dashboard Metrics

The dashboard should display: - Total active product types. - Total
units in stock. - Number of product categories. - Incoming quantity for
the selected period. - Outgoing quantity for the selected period. -
Low-stock product count. - Out-of-stock product count. - Recent
inventory activity. - Incoming versus outgoing chart. - Products with
the highest or lowest stock, where useful.

### 10.2 Low-Stock Rules

-   **Stok Aman:** current stock is above the minimum stock threshold.
-   **Stok Menipis:** current stock is greater than zero and less than
    or equal to the minimum threshold.
-   **Stok Habis:** current stock equals zero.

The dashboard must allow the user to open the relevant product list by
selecting a metric.

### 10.3 Dashboard Date Filters

Provide practical date filters: - Hari ini - 7 Hari Terakhir - Bulan
Ini - Bulan Lalu - Pilih Periode

------------------------------------------------------------------------

## 11. Backup and Restore Module

### 11.1 Backup Requirements

Users must be able to create and download a complete backup of their
inventory workspace.

Backup options: - Full workspace backup. - JSON backup as the canonical
restore format. - Excel (`.xlsx`) export for user inspection. - Optional
Google Drive backup copy. - Manual backup at any time. - Backup history
with timestamps and file details.

A backup should include: - Workspace metadata. - Categories. - Units. -
Products. - Product serial numbers. - Incoming transaction headers and
items. - Outgoing transaction headers and items. - Stock opname headers
and items. - Stock adjustments. - Stock movement ledger. - Relevant
application schema/version metadata.

### 11.2 Example JSON Structure

``` json
{
  "app": "Computer Store Inventory",
  "schema_version": "1.0.0",
  "backup_at": "2026-12-02T10:00:00+07:00",
  "workspace": {
    "owner_email": "user@example.com"
  },
  "data": {
    "categories": [],
    "units": [],
    "products": [],
    "product_serials": [],
    "stock_in": [],
    "stock_in_items": [],
    "stock_out": [],
    "stock_out_items": [],
    "stock_opname": [],
    "stock_opname_items": [],
    "stock_adjustments": [],
    "stock_movements": []
  }
}
```

The email above is illustrative only. A backup must not be restorable
into another user's workspace without an explicit ownership and import
policy.

### 11.3 Restore Requirements

-   Upload a JSON backup file.
-   Validate file type and structure.
-   Validate schema version.
-   Validate required fields and data relationships.
-   Preview the number of records to be restored.
-   Show warnings for incompatible or invalid records.
-   Require explicit confirmation.
-   Create an automatic pre-restore backup.
-   Execute restore with progress and result reporting.
-   Record the restore event in the audit log.

### 11.4 Restore Modes

  -----------------------------------------------------------------------
  Mode                                Description
  ----------------------------------- -----------------------------------
  Replace All                         Replace the current workspace data
                                      with the selected backup

  Merge                               Import records while detecting
                                      duplicate IDs
  -----------------------------------------------------------------------

For MVP, **Replace All** is the primary supported restore mode. Merge
can be introduced after conflict-resolution rules are fully defined.

A failed restore must not leave the workspace in a partially overwritten
state. Use staging worksheets or a validated import process, then switch
to the restored dataset only after validation succeeds.

### 11.5 Automatic Backup

Future enhancement: - Daily automatic backup. - Backup before restore. -
Backup before schema migration. - Configurable retention policy. -
Backup destination in the user's Google Drive.

------------------------------------------------------------------------

## 12. Settings Module

### 12.1 Account Settings

-   Google profile name.
-   Google email address.
-   Profile avatar.
-   Business or store name.
-   Time zone.
-   Date format.

### 12.2 Inventory Settings

-   Transaction number prefixes.
-   Default minimum stock.
-   Allow or disallow negative stock.
-   Default units.
-   Serial number tracking defaults.
-   Stock alert preferences.

### 12.3 Spreadsheet Settings

-   Spreadsheet name.
-   Spreadsheet ID.
-   Connection status.
-   Last successful synchronization.
-   Open spreadsheet action.
-   Reauthorize Google access action.

All labels and settings descriptions must be displayed in Bahasa
Indonesia.

------------------------------------------------------------------------

## 13. Google Sheets Data Structure

Each user workspace has one dedicated Google Spreadsheet containing the
following worksheets.

  Worksheet              Purpose
  ---------------------- --------------------------------------------
  `_CONFIG`              Schema version and workspace configuration
  `CATEGORIES`           Product categories
  `UNITS`                Units of measurement
  `PRODUCTS`             Product master data
  `PRODUCT_SERIALS`      Individual serial-number records
  `STOCK_IN`             Incoming transaction headers
  `STOCK_IN_ITEMS`       Incoming transaction line items
  `STOCK_OUT`            Outgoing transaction headers
  `STOCK_OUT_ITEMS`      Outgoing transaction line items
  `STOCK_OPNAME`         Stock opname session headers
  `STOCK_OPNAME_ITEMS`   Stock opname line items
  `STOCK_ADJUSTMENTS`    Stock adjustment records
  `STOCK_MOVEMENTS`      Inventory movement ledger
  `AUDIT_LOGS`           Important user and system activities
  `BACKUP_LOGS`          Backup and restore history

### 13.1 Data Design Rules

-   Use UUIDs for internal record identifiers.
-   Use ISO 8601 timestamps.
-   Store quantities as numeric values.
-   Store dates consistently using the workspace time zone.
-   Keep transaction headers separate from transaction items.
-   Do not use product names as relational keys; use product IDs.
-   Use soft deletion for master data where historical references exist.
-   Include a schema version in `_CONFIG`.
-   Avoid relying on spreadsheet row numbers as permanent identifiers.

### 13.2 Example Product Record

``` text
id
sku
barcode
name
category_id
brand
model
specifications
unit_id
minimum_stock
storage_location
track_serial_number
warranty_period
description
status
created_at
updated_at
deleted_at
```

### 13.3 Example Stock Movement Record

``` text
id
product_id
reference_type
reference_id
movement_type
quantity_in
quantity_out
balance_after
transaction_date
created_at
created_by
```

------------------------------------------------------------------------

## 14. UI/UX Requirements

### 14.1 Design Direction

  Element              Recommendation
  -------------------- ----------------------------
  Design style         Modern, clean, minimal
  Layout               Mobile-first responsive
  Primary color        `#2563EB`
  Secondary color      `#64748B`
  Background           `#F8FAFC`
  Font                 Plus Jakarta Sans or Inter
  Border radius        12--16px
  Mobile navigation    Bottom navigation
  Desktop navigation   Sidebar

The visual design should feel appropriate for a professional computer
store: clean, efficient, and functional rather than playful or overly
decorative.

### 14.2 Mobile Navigation

Recommended bottom navigation: 1. **Beranda** 2. **Barang** 3.
**Transaksi** 4. **Stok Opname** 5. **Lainnya**

The **Transaksi** section should provide quick actions: - Barang Masuk -
Barang Keluar - Riwayat Transaksi

The **Lainnya** section should contain: - Kategori - Satuan - Riwayat
Stok - Backup & Restore - Pengaturan

### 14.3 Required Screens

  Screen                  Indonesian UI Name
  ----------------------- -----------------------------
  Login                   Masuk
  Dashboard               Beranda
  Product List            Data Barang
  Product Detail          Detail Barang
  Product Form            Tambah Barang / Edit Barang
  Categories              Kategori Barang
  Units                   Satuan
  Incoming Transactions   Barang Masuk
  Incoming Form           Tambah Barang Masuk
  Outgoing Transactions   Barang Keluar
  Outgoing Form           Tambah Barang Keluar
  Stock Opname List       Stok Opname
  Opname Form             Buat Stok Opname
  Opname Detail           Detail Stok Opname
  Stock Ledger            Riwayat Stok
  Backup & Restore        Backup & Restore
  Settings                Pengaturan

### 14.4 Mobile Interaction Requirements

-   Primary actions must be reachable by thumb.
-   Use numeric keyboards for quantity fields.
-   Product search must support SKU, barcode, product name, brand, and
    model.
-   Support barcode scanning through the device camera where available.
-   Display available stock while selecting a product.
-   Use clear confirmation dialogs for finalizing transactions.
-   Provide visible loading, success, and error states.
-   Display synchronization status.
-   Support local draft storage when connectivity is interrupted.
-   Do not claim a transaction was saved until the backend confirms
    persistence.

### 14.5 Indonesian Interface Copy

Examples of required UI labels:

  English concept    Required Indonesian UI text
  ------------------ -----------------------------
  Dashboard          Beranda
  Products           Data Barang
  Add Product        Tambah Barang
  Incoming Stock     Barang Masuk
  Outgoing Stock     Barang Keluar
  Stock Opname       Stok Opname
  Stock Available    Stok Tersedia
  Minimum Stock      Stok Minimum
  Low Stock          Stok Menipis
  Out of Stock       Stok Habis
  Save               Simpan
  Cancel             Batal
  Search             Cari barang...
  Backup Database    Backup Database
  Restore Database   Restore Database
  Open Spreadsheet   Buka Google Spreadsheet
  Syncing            Menyinkronkan data...
  Sync Failed        Sinkronisasi gagal
  Retry              Coba Lagi

No English labels should appear in the end-user interface except brand
names, technical model names, or unavoidable standard product
terminology.

------------------------------------------------------------------------

## 15. Technical Architecture

### 15.1 Recommended Technology Stack

  Layer                     Technology
  ------------------------- -------------------------------
  Frontend                  Next.js
  UI                        Tailwind CSS
  Components                shadcn/ui
  Backend API               Laravel 12
  Authentication            Google OAuth 2.0
  Primary inventory store   Google Sheets API
  File backup               JSON / XLSX
  File storage              Google Drive
  Queue/cache               Redis (optional)
  PWA                       Next.js PWA
  Deployment                VPS or suitable cloud hosting

An alternative implementation is Laravel 12 + Inertia.js + Vue 3, which
keeps the frontend and backend in one application.

### 15.2 Architecture Overview

``` text
Mobile / Desktop Browser
          |
          v
     Next.js PWA
          |
          v
      Laravel API
          |
    +-----+------+
    |            |
    v            v
Google OAuth   Queue / Cache
    |
    v
Google Sheets API
    |
    v
Dedicated User Spreadsheet
    |
    v
Google Drive
```

### 15.3 Backend Responsibilities

The backend must: - Validate authenticated user identity. - Resolve the
user's workspace and spreadsheet ID. - Enforce workspace ownership on
every request. - Validate product and transaction data. - Calculate and
validate stock changes. - Serialize writes to prevent conflicting
updates. - Use batch reads and writes where appropriate. - Handle API
quotas and transient errors. - Retry safe operations. - Prevent
duplicate submissions with idempotency keys. - Maintain audit logs. -
Encrypt OAuth refresh tokens.

### 15.4 Backend Metadata Database

Although inventory records are stored in Google Sheets, a small
application database is required for account identity and integration
configuration.

Example `users` table:

``` text
id
google_sub
email
name
avatar
created_at
updated_at
```

Example `user_integrations` table:

``` text
id
user_id
provider
spreadsheet_id
access_token_encrypted
refresh_token_encrypted
token_expires_at
created_at
updated_at
```

This database must not become a second source of truth for inventory
records. Product and stock transaction data remain in the user's Google
Spreadsheet.

------------------------------------------------------------------------

## 16. Non-Functional Requirements

### 16.1 Performance

-   Load dashboard data using optimized, limited-range reads.
-   Use Google Sheets batch operations.
-   Avoid reading entire worksheets for every page request.
-   Implement application-side pagination for large transaction
    histories.
-   Cache suitable reference data.
-   Recalculate or reconcile stock balances efficiently.

### 16.2 Security

-   Use Google OAuth 2.0.
-   Store refresh tokens encrypted.
-   Never expose client secrets or server credentials in frontend code.
-   Validate spreadsheet ownership on every operation.
-   Apply rate limiting.
-   Protect application sessions against CSRF and session theft.
-   Validate uploaded backup files.
-   Maintain audit records for important actions.
-   Do not trust client-submitted stock balances.

### 16.3 Reliability and Consistency

Google Sheets does not provide relational database transactions or
row-level locking. Therefore:

-   Route all writes through the backend.
-   Serialize stock-changing operations per workspace.
-   Use idempotency keys.
-   Record transaction status.
-   Use a safe retry mechanism.
-   Reconcile ledger balances.
-   Handle partial failures explicitly.
-   Do not display success before persistence is confirmed.
-   Use a recovery strategy for interrupted multi-sheet writes.

### 16.4 Google Sheets Limitations

The implementation must account for: - A 10-million-cell limit per
spreadsheet. - API request quotas. - Potential latency for large
datasets. - Lack of native multi-sheet transactions. - Concurrent
editing from the Google Sheets UI. - Potential conflicts between
external spreadsheet edits and application writes.

For data integrity, users should be informed that direct editing of
system-managed worksheets is not recommended. The application should
detect schema changes and provide a repair or reinitialization flow
where possible.

Google Sheets is suitable for a lightweight inventory product with
modest usage, but should not be treated as an unlimited high-concurrency
database.

------------------------------------------------------------------------

## 17. Business Rules

  -----------------------------------------------------------------------
  ID                                  Rule
  ----------------------------------- -----------------------------------
  BR-001                              One Google account is linked to one
                                      inventory workspace in MVP.

  BR-002                              Each workspace has a dedicated
                                      Google Spreadsheet.

  BR-003                              SKU must be unique within a
                                      workspace.

  BR-004                              Every product must have a category
                                      and unit.

  BR-005                              Incoming transactions increase
                                      stock.

  BR-006                              Outgoing transactions decrease
                                      stock.

  BR-007                              Negative stock is disabled by
                                      default.

  BR-008                              Every stock change must create a
                                      ledger entry.

  BR-009                              Serial-tracked products must have
                                      valid serial records.

  BR-010                              A serial number cannot be assigned
                                      to multiple active units.

  BR-011                              Finalized stock opname sessions
                                      cannot be edited directly.

  BR-012                              Cancelled transactions must be
                                      reversed, not silently deleted.

  BR-013                              Restore must validate data before
                                      replacing the workspace.

  BR-014                              A pre-restore backup must be
                                      created before restore.

  BR-015                              All data access must be scoped to
                                      the authenticated workspace.

  BR-016                              A transaction must not be
                                      duplicated by retries or repeated
                                      submissions.
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 18. Acceptance Criteria

The MVP is considered complete when:

### Authentication and Workspace

-   [ ] Users can sign in with Google.
-   [ ] The system identifies accounts using Google's stable `sub`
    identifier.
-   [ ] A dedicated spreadsheet is created for a first-time user.
-   [ ] Returning users are connected to their existing spreadsheet.
-   [ ] Users cannot access another workspace's data.

### Product Management

-   [ ] Users can create, edit, search, and deactivate products.
-   [ ] Users can manage categories and units.
-   [ ] Products support brand, model, specifications, and warranty
    notes.
-   [ ] Products can optionally enable serial number tracking.
-   [ ] SKU uniqueness is enforced.

### Incoming and Outgoing Stock

-   [ ] Users can create incoming stock transactions.
-   [ ] Incoming stock increases the correct product balance.
-   [ ] Users can create outgoing stock transactions.
-   [ ] Outgoing stock decreases the correct product balance.
-   [ ] Negative stock is prevented by default.
-   [ ] Serial numbers are validated for serial-tracked products.
-   [ ] Duplicate submissions do not create duplicate movements.

### Stock Opname

-   [ ] Users can create and save draft opname sessions.
-   [ ] The system captures system stock for the session.
-   [ ] Users can enter physical quantities.
-   [ ] Differences are calculated automatically.
-   [ ] Finalization creates stock adjustment movements.
-   [ ] Finalized sessions cannot be silently edited.

### Backup and Restore

-   [ ] Users can download a complete JSON backup.
-   [ ] Users can export inventory data to XLSX.
-   [ ] Users can upload and validate a backup.
-   [ ] Users can preview restore contents.
-   [ ] The system creates a pre-restore backup.
-   [ ] Restore results are reported clearly.
-   [ ] Invalid backups do not overwrite active data.

### Mobile UX

-   [ ] The application is responsive on common smartphone sizes.
-   [ ] Bottom navigation is available on mobile.
-   [ ] Product search supports name, SKU, barcode, brand, and model.
-   [ ] Quantity fields use numeric input.
-   [ ] Loading and synchronization states are visible.
-   [ ] All user-facing interface text is in Bahasa Indonesia.

------------------------------------------------------------------------

## 19. Development Phases

### Phase 1 --- MVP

Priority: deliver the core inventory workflow.

-   Google Sign-In.
-   Workspace provisioning.
-   Google Sheets integration.
-   Dashboard.
-   Product categories.
-   Units of measurement.
-   Product catalog.
-   Incoming stock.
-   Outgoing stock.
-   Stock opname.
-   Stock movement ledger.
-   Low-stock indicators.
-   JSON backup.
-   JSON restore.
-   Basic settings.

### Phase 2 --- Usability Enhancements

-   Barcode scanning.
-   Serial number tracking enhancements.
-   XLSX export.
-   PDF reports.
-   Automatic backup.
-   Backup history.
-   Stock alerts.
-   Advanced search and filters.
-   PWA installation.
-   Improved offline draft handling.

### Phase 3 --- Advanced Inventory

-   Multi-user and role-based access.
-   Multi-warehouse.
-   Inter-warehouse transfers.
-   Supplier management.
-   Purchase orders.
-   Purchase cost tracking.
-   Sales/POS integration.
-   Warranty and serial number history.
-   Inventory valuation reports.

------------------------------------------------------------------------

## 20. Product Success Metrics

Suggested metrics for evaluating the product:

-   Google sign-in completion rate.
-   Percentage of users who successfully create a workspace.
-   Number of products created per active workspace.
-   Number of incoming and outgoing transactions per week.
-   Number of completed stock opname sessions.
-   Backup creation success rate.
-   Restore validation and completion success rate.
-   Average dashboard load time.
-   Google Sheets API error rate.
-   Number of duplicate or inconsistent stock movements.

------------------------------------------------------------------------

## 21. Final Product Definition

The Computer Store Inventory Management Application is a lightweight
inventory management tool for computer retailers. It combines a
mobile-first interface, Google authentication, and a dedicated Google
Spreadsheet for each user.

Its core capabilities are:

1.  **Data Barang** --- manage computer products, components,
    accessories, brands, models, and specifications.
2.  **Barang Masuk** --- record received inventory.
3.  **Barang Keluar** --- record stock issued or sold.
4.  **Stok Opname** --- compare physical stock with system stock and
    record adjustments.
5.  **Riwayat Stok** --- trace every stock movement.
6.  **Backup & Restore** --- download, validate, and recover workspace
    data.
7.  **Google Workspace Integration** --- authenticate with Google and
    store inventory records in the user's dedicated spreadsheet.

The MVP should prioritize reliable stock movement, straightforward
product entry, safe data recovery, and an excellent Indonesian-language
mobile experience.
