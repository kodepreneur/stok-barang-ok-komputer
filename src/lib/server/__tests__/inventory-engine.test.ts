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
import { provisionOrLoadGoogleUser } from "../workspace-service";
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

test("Multi-account Gmail isolation & spreadsheet ID extraction", async () => {
  assert.equal(
    extractSpreadsheetId("https://docs.google.com/spreadsheets/d/1AbCdEfGhIjK_12345/edit#gid=0"),
    "1AbCdEfGhIjK_12345"
  );
  assert.equal(extractSpreadsheetId("1RawSpreadsheetId999"), "1RawSpreadsheetId999");

  const accountA = await provisionOrLoadGoogleUser({
    googleSub: "google-sub-alpha",
    email: "toko.alpha@gmail.com",
    name: "Toko Alpha",
    avatar: "",
    mode: "neon_postgres",
    withSampleData: false,
  });

  const accountB = await provisionOrLoadGoogleUser({
    googleSub: "google-sub-beta",
    email: "toko.beta@gmail.com",
    name: "Toko Beta",
    avatar: "",
    mode: "neon_postgres",
    withSampleData: true,
  });

  assert.notEqual(accountA.user.id, accountB.user.id);
  assert.notEqual(accountA.integration.spreadsheet_id, accountB.integration.spreadsheet_id);

  // Returning user with same google_sub reconnects to the exact same spreadsheet_id
  const accountAReturn = await provisionOrLoadGoogleUser({
    googleSub: "google-sub-alpha",
    email: "toko.alpha.renamed@gmail.com",
    name: "Toko Alpha Baru",
    avatar: "",
    mode: "neon_postgres",
  });

  assert.equal(accountAReturn.user.id, accountA.user.id);
  assert.equal(
    accountAReturn.integration.spreadsheet_id,
    accountA.integration.spreadsheet_id
  );
});
