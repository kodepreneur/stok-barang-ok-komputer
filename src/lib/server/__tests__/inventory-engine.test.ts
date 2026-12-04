import assert from "node:assert/strict";
import test from "node:test";
import {
  DomainError,
  applyBackupRestore,
  buildJsonBackup,
  computeProductBalances,
  createIncomingTransaction,
  createOpnameSession,
  createOutgoingTransaction,
  finalizeOpnameSession,
  reverseTransaction,
  updateOpnameDraft,
  upsertProduct,
  validateBackupPayload,
} from "../inventory-engine";
import { createInitialWorkbook } from "../sheets-schema";
import { extractSpreadsheetId } from "../spreadsheet-driver";
import { getMemoryStore } from "../db";
import {
  SINGLE_STORE_WORKSPACE_ID,
  getSingleStoreStatus,
  provisionOrLoadNeonUser,
} from "../workspace-service";
import { generateWorkbookXlsx } from "../xlsx-exporter";

test("SKU uniqueness, incoming/outgoing stock, serial tracking, and negative stock guard", () => {
  const wb = createInitialWorkbook({
    ownerEmail: "owner@toko.id",
    ownerSub: "sub-123",
    withSampleData: false,
  });

  const catId = wb.categories[0].id;
  const unitId = wb.units[0].id;

  const laptop = upsertProduct(
    wb,
    {
      sku: "LPT-001",
      name: "Laptop Gaming Test",
      category_id: catId,
      unit_id: unitId,
      minimum_stock: 2,
      track_serial_number: true,
    },
    "owner@toko.id"
  );

  // Duplicate SKU must fail (BR-003)
  assert.throws(
    () =>
      upsertProduct(
        wb,
        {
          sku: "lpt-001",
          name: "Duplikat",
          category_id: catId,
          unit_id: unitId,
        },
        "owner@toko.id"
      ),
    DomainError
  );

  // Incoming requires exact serial count
  assert.throws(
    () =>
      createIncomingTransaction(
        wb,
        {
          transaction_date: "2026-12-02",
          items: [{ product_id: laptop.id, quantity: 2, serial_numbers: ["SN-1"] }],
        },
        "owner@toko.id"
      ),
    DomainError
  );

  // Valid incoming
  const inTx = createIncomingTransaction(
    wb,
    {
      transaction_date: "2026-12-02",
      supplier_name: "PT Supplier",
      items: [
        {
          product_id: laptop.id,
          quantity: 2,
          serial_numbers: ["SN-101", "SN-102"],
        },
      ],
    },
    "owner@toko.id"
  );
  assert.equal(inTx.header.transaction_number, "IN-2026-000001");

  // Duplicate active serial in same workspace must fail (BR-010)
  assert.throws(
    () =>
      createIncomingTransaction(
        wb,
        {
          transaction_date: "2026-12-02",
          items: [
            { product_id: laptop.id, quantity: 1, serial_numbers: ["SN-101"] },
          ],
        },
        "owner@toko.id"
      ),
    DomainError
  );

  // Outgoing exceeding available stock must fail (BR-007)
  assert.throws(
    () =>
      createOutgoingTransaction(
        wb,
        {
          transaction_date: "2026-12-02",
          outgoing_type: "Penjualan",
          items: [
            {
              product_id: laptop.id,
              quantity: 3,
              serial_numbers: ["SN-101", "SN-102", "SN-103"],
            },
          ],
        },
        "owner@toko.id"
      ),
    DomainError
  );

  // Valid outgoing
  const outTx = createOutgoingTransaction(
    wb,
    {
      transaction_date: "2026-12-02",
      outgoing_type: "Penjualan",
      recipient: "Pelanggan A",
      items: [
        {
          product_id: laptop.id,
          quantity: 1,
          serial_numbers: ["SN-101"],
        },
      ],
    },
    "owner@toko.id"
  );

  let balances = computeProductBalances(wb);
  assert.equal(balances[0].current_stock, 1);
  assert.equal(balances[0].stock_status, "Stok Menipis");
  assert.equal(balances[0].active_serial_count, 1);

  // Reverse outgoing restores stock and serial (BR-012)
  reverseTransaction(wb, "OUT", outTx.header.id, "Batal beli", "owner@toko.id");
  balances = computeProductBalances(wb);
  assert.equal(balances[0].current_stock, 2);
  assert.equal(balances[0].active_serial_count, 2);
});

test("Stock opname snapshot, adjustment, and finalized lock", () => {
  const wb = createInitialWorkbook({
    ownerEmail: "owner@toko.id",
    ownerSub: "sub-opn",
    withSampleData: false,
  });

  const ssd = upsertProduct(
    wb,
    {
      sku: "SSD-001",
      name: "SSD Test 1TB",
      category_id: wb.categories[5].id,
      unit_id: wb.units[1].id,
      minimum_stock: 2,
      track_serial_number: false,
    },
    "owner@toko.id"
  );

  createIncomingTransaction(
    wb,
    {
      transaction_date: "2026-12-02",
      items: [{ product_id: ssd.id, quantity: 10 }],
    },
    "owner@toko.id"
  );

  const { opname } = createOpnameSession(
    wb,
    {
      opname_name: "Opname Desember 2026",
      opname_date: "2026-12-02",
      scope_type: "ALL",
    },
    "owner@toko.id"
  );

  updateOpnameDraft(
    wb,
    opname.id,
    {
      items: [{ product_id: ssd.id, physical_quantity: 8, notes: "2 unit hilang" }],
    },
    "owner@toko.id"
  );

  const finalized = finalizeOpnameSession(wb, opname.id, "owner@toko.id");
  assert.equal(finalized.adjustmentsCount, 1);
  assert.equal(finalized.opname.status, "Finalized");

  const balances = computeProductBalances(wb);
  assert.equal(balances[0].current_stock, 8);

  // Editing finalized opname must fail (BR-011)
  assert.throws(
    () =>
      updateOpnameDraft(
        wb,
        opname.id,
        { items: [{ product_id: ssd.id, physical_quantity: 9 }] },
        "owner@toko.id"
      ),
    DomainError
  );
});

test("Backup JSON, validation, restore with pre-restore backup, and XLSX export", () => {
  const wb = createInitialWorkbook({
    ownerEmail: "owner@toko.id",
    ownerSub: "sub-bkp",
    withSampleData: true,
  });

  const backup = buildJsonBackup(wb);
  const validation = validateBackupPayload(backup, "owner@toko.id");
  assert.equal(validation.valid, true);
  assert.equal(validation.ownerMatch, true);
  assert.equal(validation.counts.products, 6);

  // Cross-account rejection unless explicitly confirmed
  assert.throws(
    () =>
      applyBackupRestore(
        wb,
        {
          ...backup,
          workspace: { owner_email: "other@toko.id" },
        },
        { allowCrossAccountImport: false },
        "owner@toko.id",
        "sub-bkp"
      ),
    DomainError
  );

  const { restoredWorkbook, preRestoreBackup } = applyBackupRestore(
    wb,
    backup,
    { fileName: "test-backup.json" },
    "owner@toko.id",
    "sub-bkp"
  );
  assert.equal(restoredWorkbook.products.length, 6);
  assert.equal(preRestoreBackup.data.products.length, 6);
  assert.ok(
    restoredWorkbook.backup_logs.some((b) => b.event_type === "PRE_RESTORE_BACKUP")
  );

  const xlsxBytes = generateWorkbookXlsx(wb);
  assert.ok(xlsxBytes.length > 500);
  // PK zip signature
  assert.equal(xlsxBytes[0], 0x50);
  assert.equal(xlsxBytes[1], 0x4b);
});

test("Single-tenant single-branch shared store workspace & spreadsheet ID extraction", async () => {
  assert.equal(
    extractSpreadsheetId("https://docs.google.com/spreadsheets/d/1AbCdEfGhIjK_12345/edit#gid=0"),
    "1AbCdEfGhIjK_12345"
  );
  assert.equal(extractSpreadsheetId("1RawSpreadsheetId999"), "1RawSpreadsheetId999");

  const mem = getMemoryStore();
  mem.users.clear();
  mem.user_integrations.clear();
  mem.workbooks.clear();

  const beforeInit = await getSingleStoreStatus();
  assert.equal(beforeInit.storeInitialized, false);

  const owner = await provisionOrLoadNeonUser({
    authSub: "auth-sub-owner",
    email: "owner@okcomputer.id",
    name: "Pemilik Toko",
    storeName: "OK Computer Pusat",
    withSampleData: true,
  });

  assert.equal(owner.isFirstTime, true);
  assert.equal(owner.integration.user_id, SINGLE_STORE_WORKSPACE_ID);
  assert.equal(owner.integration.spreadsheet_name, "OK Computer Pusat");

  const afterInit = await getSingleStoreStatus();
  assert.equal(afterInit.storeInitialized, true);
  assert.equal(afterInit.storeName, "OK Computer Pusat");

  // Second staff account joins the exact same single store & single branch
  const staff = await provisionOrLoadNeonUser({
    authSub: "auth-sub-staff",
    email: "kasir@okcomputer.id",
    name: "Staff Kasir",
    storeName: "Toko Lain Yang Harus Diabaikan",
    withSampleData: false,
  });

  assert.equal(staff.isFirstTime, false);
  assert.notEqual(owner.user.id, staff.user.id);
  assert.equal(staff.integration.user_id, SINGLE_STORE_WORKSPACE_ID);
  assert.equal(staff.integration.spreadsheet_id, owner.integration.spreadsheet_id);
  assert.equal(staff.integration.spreadsheet_name, "OK Computer Pusat");

  // Shared workbook contains the store's products
  const sharedWb = mem.workbooks.get(SINGLE_STORE_WORKSPACE_ID);
  assert.ok(sharedWb);
  assert.equal(sharedWb.products.length, 6);
});

test("Product condition attribute (Baru / Second) validation, update, and legacy backup restore", () => {
  const wb = createInitialWorkbook({
    ownerEmail: "owner@toko.id",
    ownerSub: "sub-cond",
    withSampleData: false,
  });

  const catId = wb.categories[0].id;
  const unitId = wb.units[0].id;

  // Defaults to "Baru" when omitted
  const newItem = upsertProduct(
    wb,
    {
      sku: "SSD-NEW-01",
      name: "SSD NVMe 512GB",
      category_id: catId,
      unit_id: unitId,
    },
    "owner@toko.id"
  );
  assert.equal(newItem.condition, "Baru");

  // Create Second item
  const secondItem = upsertProduct(
    wb,
    {
      sku: "SSD-SEC-01",
      name: "SSD NVMe 512GB",
      category_id: catId,
      unit_id: unitId,
      condition: "Second",
    },
    "owner@toko.id"
  );
  assert.equal(secondItem.condition, "Second");

  // Invalid condition rejected
  assert.throws(
    () =>
      upsertProduct(
        wb,
        {
          sku: "SSD-INV-01",
          name: "Invalid",
          category_id: catId,
          unit_id: unitId,
          condition: "Rusak" as unknown as "Baru",
        },
        "owner@toko.id"
      ),
    DomainError
  );

  // Update keeps existing condition when omitted, and updates when provided
  const preserved = upsertProduct(
    wb,
    {
      id: secondItem.id,
      sku: "SSD-SEC-01",
      name: "SSD NVMe 512GB Copotan",
      category_id: catId,
      unit_id: unitId,
    },
    "owner@toko.id"
  );
  assert.equal(preserved.condition, "Second");

  const flipped = upsertProduct(
    wb,
    {
      id: newItem.id,
      sku: "SSD-NEW-01",
      name: "SSD NVMe 512GB Ex-Display",
      category_id: catId,
      unit_id: unitId,
      condition: "Second",
    },
    "owner@toko.id"
  );
  assert.equal(flipped.condition, "Second");

  const balances = computeProductBalances(wb);
  assert.equal(balances.find((p) => p.id === secondItem.id)?.condition, "Second");

  // Legacy backup missing `condition` restores safely defaulting to "Baru"
  const legacyBackup = buildJsonBackup(wb);
  legacyBackup.data.products = legacyBackup.data.products.map((p) => {
    const copy = { ...p } as Record<string, unknown>;
    delete copy.condition;
    return copy as unknown as typeof p;
  });

  const { restoredWorkbook } = applyBackupRestore(
    wb,
    legacyBackup,
    { fileName: "legacy-backup.json" },
    "owner@toko.id",
    "sub-cond"
  );
  assert.ok(restoredWorkbook.products.every((p) => p.condition === "Baru"));
});
