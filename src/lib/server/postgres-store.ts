import { Pool, PoolClient } from "pg";
import { createInitialWorkbook } from "@/lib/server/sheets-schema";
import {
  AuditLogRecord,
  BackupLogRecord,
  CategoryRecord,
  ProductRecord,
  ProductSerialRecord,
  StockAdjustmentRecord,
  StockInItemRecord,
  StockInRecord,
  StockMovementRecord,
  StockOpnameItemRecord,
  StockOpnameRecord,
  StockOutItemRecord,
  StockOutRecord,
  UnitRecord,
  WorkbookData,
  WorkspaceConfig,
  WorksheetName,
  normalizeProductCondition,
} from "@/lib/types/inventory";

type Queryable = Pool | PoolClient;

function toStr(v: unknown, fallback = ""): string {
  if (v === null || v === undefined) return fallback;
  return String(v);
}

function toNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function toBool(v: unknown, fallback = false): boolean {
  if (typeof v === "boolean") return v;
  if (typeof v === "string") {
    const low = v.trim().toLowerCase();
    if (low === "true" || low === "1" || low === "yes") return true;
    if (low === "false" || low === "0" || low === "no") return false;
  }
  if (typeof v === "number") return v !== 0;
  return fallback;
}

export async function readWorkbookFromPostgres(
  db: Queryable,
  userId: string,
  fallbackOwner: { email: string; sub: string; storeName?: string }
): Promise<WorkbookData> {
  const [
    cfgRes,
    catRes,
    unitRes,
    prodRes,
    serialRes,
    inRes,
    inItemRes,
    outRes,
    outItemRes,
    opnRes,
    opnItemRes,
    adjRes,
    movRes,
    auditRes,
    backupRes,
  ] = await Promise.all([
    db.query("SELECT * FROM workspace_configs WHERE user_id = $1 LIMIT 1", [userId]),
    db.query("SELECT * FROM categories WHERE user_id = $1 ORDER BY created_at ASC, id ASC", [userId]),
    db.query("SELECT * FROM units WHERE user_id = $1 ORDER BY created_at ASC, id ASC", [userId]),
    db.query("SELECT * FROM products WHERE user_id = $1 ORDER BY created_at DESC, id ASC", [userId]),
    db.query("SELECT * FROM product_serials WHERE user_id = $1 ORDER BY created_at ASC, id ASC", [userId]),
    db.query("SELECT * FROM stock_in WHERE user_id = $1 ORDER BY created_at DESC, id ASC", [userId]),
    db.query("SELECT * FROM stock_in_items WHERE user_id = $1 ORDER BY id ASC", [userId]),
    db.query("SELECT * FROM stock_out WHERE user_id = $1 ORDER BY created_at DESC, id ASC", [userId]),
    db.query("SELECT * FROM stock_out_items WHERE user_id = $1 ORDER BY id ASC", [userId]),
    db.query("SELECT * FROM stock_opname WHERE user_id = $1 ORDER BY created_at DESC, id ASC", [userId]),
    db.query("SELECT * FROM stock_opname_items WHERE user_id = $1 ORDER BY id ASC", [userId]),
    db.query("SELECT * FROM stock_adjustments WHERE user_id = $1 ORDER BY created_at DESC, id ASC", [userId]),
    db.query("SELECT * FROM stock_movements WHERE user_id = $1 ORDER BY created_at ASC, id ASC", [userId]),
    db.query("SELECT * FROM audit_logs WHERE user_id = $1 ORDER BY created_at DESC, id ASC", [userId]),
    db.query("SELECT * FROM backup_logs WHERE user_id = $1 ORDER BY created_at DESC, id ASC", [userId]),
  ]);

  const fallback = createInitialWorkbook({
    ownerEmail: fallbackOwner.email,
    ownerSub: fallbackOwner.sub,
    storeName: fallbackOwner.storeName,
    withSampleData: false,
  });

  const cfgRow = cfgRes.rows[0] as Record<string, unknown> | undefined;
  const config: WorkspaceConfig = cfgRow
    ? {
        schema_version: toStr(cfgRow.schema_version, fallback.config.schema_version),
        store_name: toStr(cfgRow.store_name, fallback.config.store_name),
        timezone: toStr(cfgRow.timezone, "Asia/Jakarta"),
        date_format: toStr(cfgRow.date_format, "DD/MM/YYYY"),
        prefix_in: toStr(cfgRow.prefix_in, "IN"),
        prefix_out: toStr(cfgRow.prefix_out, "OUT"),
        prefix_opname: toStr(cfgRow.prefix_opname, "OPN"),
        default_min_stock: toNum(cfgRow.default_min_stock, 3),
        allow_negative_stock: toBool(cfgRow.allow_negative_stock, false),
        default_unit_id: toStr(cfgRow.default_unit_id, fallback.config.default_unit_id),
        default_track_serial: toBool(cfgRow.default_track_serial, false),
        stock_alert_enabled: toBool(cfgRow.stock_alert_enabled, true),
        owner_email: toStr(cfgRow.owner_email, fallbackOwner.email),
        owner_sub: toStr(cfgRow.owner_sub, fallbackOwner.sub),
        created_at: toStr(cfgRow.created_at, fallback.config.created_at),
        updated_at: toStr(cfgRow.updated_at, fallback.config.updated_at),
      }
    : fallback.config;

  const categories: CategoryRecord[] = catRes.rows.map((r) => ({
    id: toStr(r.id),
    name: toStr(r.name),
    description: toStr(r.description),
    status: r.status === "Inactive" ? "Inactive" : "Active",
    created_at: toStr(r.created_at),
    updated_at: toStr(r.updated_at),
  }));

  const units: UnitRecord[] = unitRes.rows.map((r) => ({
    id: toStr(r.id),
    name: toStr(r.name),
    symbol: toStr(r.symbol),
    status: r.status === "Inactive" ? "Inactive" : "Active",
    created_at: toStr(r.created_at),
    updated_at: toStr(r.updated_at),
  }));

  const products: ProductRecord[] = prodRes.rows.map((r) => ({
    id: toStr(r.id),
    sku: toStr(r.sku),
    barcode: toStr(r.barcode),
    name: toStr(r.name),
    category_id: toStr(r.category_id),
    brand: toStr(r.brand),
    model: toStr(r.model),
    condition: normalizeProductCondition(r.condition),
    specifications: toStr(r.specifications),
    unit_id: toStr(r.unit_id),
    minimum_stock: toNum(r.minimum_stock, 0),
    storage_location: toStr(r.storage_location),
    track_serial_number: toBool(r.track_serial_number, false),
    warranty_period: toStr(r.warranty_period),
    image_url: toStr(r.image_url),
    description: toStr(r.description),
    status: r.status === "Inactive" ? "Inactive" : "Active",
    created_at: toStr(r.created_at),
    updated_at: toStr(r.updated_at),
    deleted_at: toStr(r.deleted_at),
  }));

  const product_serials: ProductSerialRecord[] = serialRes.rows.map((r) => ({
    id: toStr(r.id),
    product_id: toStr(r.product_id),
    serial_number: toStr(r.serial_number),
    status:
      r.status === "SOLD_OR_ISSUED" || r.status === "RETURNED" ? r.status : "IN_STOCK",
    stock_in_id: toStr(r.stock_in_id),
    stock_out_id: toStr(r.stock_out_id),
    notes: toStr(r.notes),
    created_at: toStr(r.created_at),
    updated_at: toStr(r.updated_at),
  }));

  const stock_in: StockInRecord[] = inRes.rows.map((r) => ({
    id: toStr(r.id),
    transaction_number: toStr(r.transaction_number),
    transaction_date: toStr(r.transaction_date),
    supplier_name: toStr(r.supplier_name),
    reference_number: toStr(r.reference_number),
    notes: toStr(r.notes),
    status: r.status === "REVERSED" ? "REVERSED" : "POSTED",
    reversed_by: toStr(r.reversed_by),
    reversed_at: toStr(r.reversed_at),
    created_by: toStr(r.created_by),
    created_at: toStr(r.created_at),
  }));

  const stock_in_items: StockInItemRecord[] = inItemRes.rows.map((r) => ({
    id: toStr(r.id),
    stock_in_id: toStr(r.stock_in_id),
    product_id: toStr(r.product_id),
    quantity: toNum(r.quantity, 0),
    unit_cost: toNum(r.unit_cost, 0),
    serial_numbers: toStr(r.serial_numbers, "[]"),
    notes: toStr(r.notes),
  }));

  const stock_out: StockOutRecord[] = outRes.rows.map((r) => ({
    id: toStr(r.id),
    transaction_number: toStr(r.transaction_number),
    transaction_date: toStr(r.transaction_date),
    outgoing_type: (toStr(r.outgoing_type) as StockOutRecord["outgoing_type"]) || "Penjualan",
    recipient: toStr(r.recipient),
    reference_number: toStr(r.reference_number),
    notes: toStr(r.notes),
    status: r.status === "REVERSED" ? "REVERSED" : "POSTED",
    reversed_by: toStr(r.reversed_by),
    reversed_at: toStr(r.reversed_at),
    created_by: toStr(r.created_by),
    created_at: toStr(r.created_at),
  }));

  const stock_out_items: StockOutItemRecord[] = outItemRes.rows.map((r) => ({
    id: toStr(r.id),
    stock_out_id: toStr(r.stock_out_id),
    product_id: toStr(r.product_id),
    quantity: toNum(r.quantity, 0),
    serial_numbers: toStr(r.serial_numbers, "[]"),
    notes: toStr(r.notes),
  }));

  const stock_opname: StockOpnameRecord[] = opnRes.rows.map((r) => ({
    id: toStr(r.id),
    opname_number: toStr(r.opname_number),
    opname_name: toStr(r.opname_name),
    opname_date: toStr(r.opname_date),
    scope_type: r.scope_type === "CATEGORIES" ? "CATEGORIES" : "ALL",
    scope_category_ids: toStr(r.scope_category_ids, "[]"),
    status: (toStr(r.status) as StockOpnameRecord["status"]) || "Draft",
    notes: toStr(r.notes),
    snapshot_at: toStr(r.snapshot_at),
    finalized_at: toStr(r.finalized_at),
    created_by: toStr(r.created_by),
    created_at: toStr(r.created_at),
    updated_at: toStr(r.updated_at),
  }));

  const stock_opname_items: StockOpnameItemRecord[] = opnItemRes.rows.map((r) => ({
    id: toStr(r.id),
    opname_id: toStr(r.opname_id),
    product_id: toStr(r.product_id),
    system_quantity: toNum(r.system_quantity, 0),
    physical_quantity: toNum(r.physical_quantity, 0),
    difference: toNum(r.difference, 0),
    counted_serials: toStr(r.counted_serials, "[]"),
    notes: toStr(r.notes),
  }));

  const stock_adjustments: StockAdjustmentRecord[] = adjRes.rows.map((r) => ({
    id: toStr(r.id),
    adjustment_number: toStr(r.adjustment_number),
    reference_type: (toStr(r.reference_type) as StockAdjustmentRecord["reference_type"]) || "OPNAME",
    reference_id: toStr(r.reference_id),
    product_id: toStr(r.product_id),
    system_quantity: toNum(r.system_quantity, 0),
    adjusted_quantity: toNum(r.adjusted_quantity, 0),
    difference: toNum(r.difference, 0),
    reason: toStr(r.reason),
    created_by: toStr(r.created_by),
    created_at: toStr(r.created_at),
  }));

  const stock_movements: StockMovementRecord[] = movRes.rows.map((r) => ({
    id: toStr(r.id),
    product_id: toStr(r.product_id),
    reference_type: (toStr(r.reference_type) as StockMovementRecord["reference_type"]) || "STOCK_IN",
    reference_id: toStr(r.reference_id),
    reference_number: toStr(r.reference_number),
    movement_type: (toStr(r.movement_type) as StockMovementRecord["movement_type"]) || "IN",
    quantity_in: toNum(r.quantity_in, 0),
    quantity_out: toNum(r.quantity_out, 0),
    balance_after: toNum(r.balance_after, 0),
    transaction_date: toStr(r.transaction_date),
    notes: toStr(r.notes),
    created_at: toStr(r.created_at),
    created_by: toStr(r.created_by),
  }));

  const audit_logs: AuditLogRecord[] = auditRes.rows.map((r) => ({
    id: toStr(r.id),
    action: toStr(r.action),
    entity_type: toStr(r.entity_type),
    entity_id: toStr(r.entity_id),
    summary: toStr(r.summary),
    actor_email: toStr(r.actor_email),
    created_at: toStr(r.created_at),
  }));

  const backup_logs: BackupLogRecord[] = backupRes.rows.map((r) => ({
    id: toStr(r.id),
    event_type: (toStr(r.event_type) as BackupLogRecord["event_type"]) || "BACKUP_JSON",
    file_name: toStr(r.file_name),
    record_summary: toStr(r.record_summary),
    status: r.status === "FAILED" ? "FAILED" : "SUCCESS",
    actor_email: toStr(r.actor_email),
    created_at: toStr(r.created_at),
  }));

  return {
    config,
    categories: categories.length > 0 ? categories : fallback.categories,
    units: units.length > 0 ? units : fallback.units,
    products,
    product_serials,
    stock_in,
    stock_in_items,
    stock_out,
    stock_out_items,
    stock_opname,
    stock_opname_items,
    stock_adjustments,
    stock_movements,
    audit_logs,
    backup_logs,
  };
}

/**
 * Lightweight dashboard reader: skips audit_logs, backup_logs, and line-item tables,
 * and filters today's transaction headers directly in SQL.
 */
export async function readDashboardWorkbookFromPostgres(
  db: Queryable,
  userId: string,
  fallbackOwner: { email: string; sub: string; storeName?: string },
  todayStr: string
): Promise<WorkbookData | null> {
  const [
    cfgRes,
    catRes,
    unitRes,
    prodRes,
    serialRes,
    movRes,
    todayInRes,
    todayOutRes,
    todayOpnRes,
  ] = await Promise.all([
    db.query("SELECT * FROM workspace_configs WHERE user_id = $1 LIMIT 1", [userId]),
    db.query("SELECT id, name, status FROM categories WHERE user_id = $1", [userId]),
    db.query("SELECT id, name, symbol, status FROM units WHERE user_id = $1", [userId]),
    db.query(
      "SELECT * FROM products WHERE user_id = $1 AND deleted_at = '' ORDER BY created_at DESC, id ASC",
      [userId]
    ),
    db.query(
      "SELECT id, product_id, status FROM product_serials WHERE user_id = $1 AND status = 'IN_STOCK'",
      [userId]
    ),
    db.query(
      "SELECT * FROM stock_movements WHERE user_id = $1 ORDER BY created_at ASC, id ASC",
      [userId]
    ),
    db.query(
      "SELECT id, transaction_date, status FROM stock_in WHERE user_id = $1 AND status = 'POSTED' AND LEFT(transaction_date, 10) = $2",
      [userId, todayStr]
    ),
    db.query(
      "SELECT id, transaction_date, status FROM stock_out WHERE user_id = $1 AND status = 'POSTED' AND LEFT(transaction_date, 10) = $2",
      [userId, todayStr]
    ),
    db.query(
      "SELECT id, opname_date, status FROM stock_opname WHERE user_id = $1 AND status <> 'Cancelled' AND LEFT(opname_date, 10) = $2",
      [userId, todayStr]
    ),
  ]);

  const cfgRow = cfgRes.rows[0] as Record<string, unknown> | undefined;
  if (!cfgRow) return null;

  const fallback = createInitialWorkbook({
    ownerEmail: fallbackOwner.email,
    ownerSub: fallbackOwner.sub,
    storeName: fallbackOwner.storeName,
    withSampleData: false,
  });

  const config: WorkspaceConfig = {
    schema_version: toStr(cfgRow.schema_version, fallback.config.schema_version),
    store_name: toStr(cfgRow.store_name, fallback.config.store_name),
    timezone: toStr(cfgRow.timezone, "Asia/Jakarta"),
    date_format: toStr(cfgRow.date_format, "DD/MM/YYYY"),
    prefix_in: toStr(cfgRow.prefix_in, "IN"),
    prefix_out: toStr(cfgRow.prefix_out, "OUT"),
    prefix_opname: toStr(cfgRow.prefix_opname, "OPN"),
    default_min_stock: toNum(cfgRow.default_min_stock, 3),
    allow_negative_stock: toBool(cfgRow.allow_negative_stock, false),
    default_unit_id: toStr(cfgRow.default_unit_id, fallback.config.default_unit_id),
    default_track_serial: toBool(cfgRow.default_track_serial, false),
    stock_alert_enabled: toBool(cfgRow.stock_alert_enabled, true),
    owner_email: toStr(cfgRow.owner_email, fallbackOwner.email),
    owner_sub: toStr(cfgRow.owner_sub, fallbackOwner.sub),
    created_at: toStr(cfgRow.created_at, fallback.config.created_at),
    updated_at: toStr(cfgRow.updated_at, fallback.config.updated_at),
  };

  const categories: CategoryRecord[] = catRes.rows.map((r) => ({
    id: toStr(r.id),
    name: toStr(r.name),
    description: "",
    status: r.status === "Inactive" ? "Inactive" : "Active",
    created_at: "",
    updated_at: "",
  }));

  const units: UnitRecord[] = unitRes.rows.map((r) => ({
    id: toStr(r.id),
    name: toStr(r.name),
    symbol: toStr(r.symbol),
    status: r.status === "Inactive" ? "Inactive" : "Active",
    created_at: "",
    updated_at: "",
  }));

  const products: ProductRecord[] = prodRes.rows.map((r) => ({
    id: toStr(r.id),
    sku: toStr(r.sku),
    barcode: toStr(r.barcode),
    name: toStr(r.name),
    category_id: toStr(r.category_id),
    brand: toStr(r.brand),
    model: toStr(r.model),
    condition: normalizeProductCondition(r.condition),
    specifications: toStr(r.specifications),
    unit_id: toStr(r.unit_id),
    minimum_stock: toNum(r.minimum_stock, 0),
    storage_location: toStr(r.storage_location),
    track_serial_number: toBool(r.track_serial_number, false),
    warranty_period: toStr(r.warranty_period),
    image_url: toStr(r.image_url),
    description: toStr(r.description),
    status: r.status === "Inactive" ? "Inactive" : "Active",
    created_at: toStr(r.created_at),
    updated_at: toStr(r.updated_at),
    deleted_at: toStr(r.deleted_at),
  }));

  const product_serials: ProductSerialRecord[] = serialRes.rows.map((r) => ({
    id: toStr(r.id),
    product_id: toStr(r.product_id),
    serial_number: "",
    status: "IN_STOCK",
    stock_in_id: "",
    stock_out_id: "",
    notes: "",
    created_at: "",
    updated_at: "",
  }));

  const stock_movements: StockMovementRecord[] = movRes.rows.map((r) => ({
    id: toStr(r.id),
    product_id: toStr(r.product_id),
    reference_type: (toStr(r.reference_type) as StockMovementRecord["reference_type"]) || "STOCK_IN",
    reference_id: toStr(r.reference_id),
    reference_number: toStr(r.reference_number),
    movement_type: (toStr(r.movement_type) as StockMovementRecord["movement_type"]) || "IN",
    quantity_in: toNum(r.quantity_in, 0),
    quantity_out: toNum(r.quantity_out, 0),
    balance_after: toNum(r.balance_after, 0),
    transaction_date: toStr(r.transaction_date),
    notes: toStr(r.notes),
    created_at: toStr(r.created_at),
    created_by: toStr(r.created_by),
  }));

  const stock_in: StockInRecord[] = todayInRes.rows.map((r) => ({
    id: toStr(r.id),
    transaction_number: "",
    transaction_date: toStr(r.transaction_date),
    supplier_name: "",
    reference_number: "",
    notes: "",
    status: "POSTED",
    reversed_by: "",
    reversed_at: "",
    created_by: "",
    created_at: "",
  }));

  const stock_out: StockOutRecord[] = todayOutRes.rows.map((r) => ({
    id: toStr(r.id),
    transaction_number: "",
    transaction_date: toStr(r.transaction_date),
    outgoing_type: "Penjualan",
    recipient: "",
    reference_number: "",
    notes: "",
    status: "POSTED",
    reversed_by: "",
    reversed_at: "",
    created_by: "",
    created_at: "",
  }));

  const stock_opname: StockOpnameRecord[] = todayOpnRes.rows.map((r) => ({
    id: toStr(r.id),
    opname_number: "",
    opname_name: "",
    opname_date: toStr(r.opname_date),
    scope_type: "ALL",
    scope_category_ids: "[]",
    status: (toStr(r.status) as StockOpnameRecord["status"]) || "Draft",
    notes: "",
    snapshot_at: "",
    finalized_at: "",
    created_by: "",
    created_at: "",
    updated_at: "",
  }));

  return {
    config,
    categories: categories.length > 0 ? categories : fallback.categories,
    units: units.length > 0 ? units : fallback.units,
    products,
    product_serials,
    stock_in,
    stock_in_items: [],
    stock_out,
    stock_out_items: [],
    stock_opname,
    stock_opname_items: [],
    stock_adjustments: [],
    stock_movements,
    audit_logs: [],
    backup_logs: [],
  };
}

async function replaceTableRows(
  client: Queryable,
  tableName: string,
  userId: string,
  columns: string[],
  recordsetSpec: string,
  rows: unknown[]
): Promise<void> {
  await client.query(`DELETE FROM ${tableName} WHERE user_id = $1`, [userId]);
  if (rows.length === 0) return;

  const colList = ["user_id", ...columns].join(", ");
  const selectList = ["$1", ...columns].join(", ");
  await client.query(
    `INSERT INTO ${tableName} (${colList})
     SELECT ${selectList}
     FROM jsonb_to_recordset($2::jsonb) AS x(${recordsetSpec})`,
    [userId, JSON.stringify(rows)]
  );
}

export async function writeWorkbookToPostgresClient(
  client: Queryable,
  userId: string,
  workbook: WorkbookData,
  tablesToUpdate?: WorksheetName[]
): Promise<string> {
  const now = new Date().toISOString();
  workbook.config.updated_at = now;

  const targets = new Set<WorksheetName>(
    tablesToUpdate ?? [
      "_CONFIG",
      "CATEGORIES",
      "UNITS",
      "PRODUCTS",
      "PRODUCT_SERIALS",
      "STOCK_IN",
      "STOCK_IN_ITEMS",
      "STOCK_OUT",
      "STOCK_OUT_ITEMS",
      "STOCK_OPNAME",
      "STOCK_OPNAME_ITEMS",
      "STOCK_ADJUSTMENTS",
      "STOCK_MOVEMENTS",
      "AUDIT_LOGS",
      "BACKUP_LOGS",
    ]
  );

  if (targets.has("_CONFIG")) {
    const c = workbook.config;
    await client.query(
      `INSERT INTO workspace_configs (
        user_id, schema_version, store_name, timezone, date_format,
        prefix_in, prefix_out, prefix_opname, default_min_stock,
        allow_negative_stock, default_unit_id, default_track_serial,
        stock_alert_enabled, owner_email, owner_sub, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
      ON CONFLICT (user_id) DO UPDATE SET
        schema_version = EXCLUDED.schema_version,
        store_name = EXCLUDED.store_name,
        timezone = EXCLUDED.timezone,
        date_format = EXCLUDED.date_format,
        prefix_in = EXCLUDED.prefix_in,
        prefix_out = EXCLUDED.prefix_out,
        prefix_opname = EXCLUDED.prefix_opname,
        default_min_stock = EXCLUDED.default_min_stock,
        allow_negative_stock = EXCLUDED.allow_negative_stock,
        default_unit_id = EXCLUDED.default_unit_id,
        default_track_serial = EXCLUDED.default_track_serial,
        stock_alert_enabled = EXCLUDED.stock_alert_enabled,
        owner_email = EXCLUDED.owner_email,
        owner_sub = EXCLUDED.owner_sub,
        updated_at = EXCLUDED.updated_at`,
      [
        userId,
        c.schema_version,
        c.store_name,
        c.timezone,
        c.date_format,
        c.prefix_in,
        c.prefix_out,
        c.prefix_opname,
        c.default_min_stock,
        c.allow_negative_stock,
        c.default_unit_id,
        c.default_track_serial,
        c.stock_alert_enabled,
        c.owner_email,
        c.owner_sub,
        c.created_at,
        c.updated_at,
      ]
    );
  }

  if (targets.has("CATEGORIES")) {
    await replaceTableRows(
      client,
      "categories",
      userId,
      ["id", "name", "description", "status", "created_at", "updated_at"],
      "id TEXT, name TEXT, description TEXT, status TEXT, created_at TEXT, updated_at TEXT",
      workbook.categories
    );
  }

  if (targets.has("UNITS")) {
    await replaceTableRows(
      client,
      "units",
      userId,
      ["id", "name", "symbol", "status", "created_at", "updated_at"],
      "id TEXT, name TEXT, symbol TEXT, status TEXT, created_at TEXT, updated_at TEXT",
      workbook.units
    );
  }

  if (targets.has("PRODUCTS")) {
    await replaceTableRows(
      client,
      "products",
      userId,
      [
        "id",
        "sku",
        "barcode",
        "name",
        "category_id",
        "brand",
        "model",
        "condition",
        "specifications",
        "unit_id",
        "minimum_stock",
        "storage_location",
        "track_serial_number",
        "warranty_period",
        "image_url",
        "description",
        "status",
        "created_at",
        "updated_at",
        "deleted_at",
      ],
      "id TEXT, sku TEXT, barcode TEXT, name TEXT, category_id TEXT, brand TEXT, model TEXT, condition TEXT, specifications TEXT, unit_id TEXT, minimum_stock INTEGER, storage_location TEXT, track_serial_number BOOLEAN, warranty_period TEXT, image_url TEXT, description TEXT, status TEXT, created_at TEXT, updated_at TEXT, deleted_at TEXT",
      workbook.products
    );
  }

  if (targets.has("PRODUCT_SERIALS")) {
    await replaceTableRows(
      client,
      "product_serials",
      userId,
      [
        "id",
        "product_id",
        "serial_number",
        "status",
        "stock_in_id",
        "stock_out_id",
        "notes",
        "created_at",
        "updated_at",
      ],
      "id TEXT, product_id TEXT, serial_number TEXT, status TEXT, stock_in_id TEXT, stock_out_id TEXT, notes TEXT, created_at TEXT, updated_at TEXT",
      workbook.product_serials
    );
  }

  if (targets.has("STOCK_IN")) {
    await replaceTableRows(
      client,
      "stock_in",
      userId,
      [
        "id",
        "transaction_number",
        "transaction_date",
        "supplier_name",
        "reference_number",
        "notes",
        "status",
        "reversed_by",
        "reversed_at",
        "created_by",
        "created_at",
      ],
      "id TEXT, transaction_number TEXT, transaction_date TEXT, supplier_name TEXT, reference_number TEXT, notes TEXT, status TEXT, reversed_by TEXT, reversed_at TEXT, created_by TEXT, created_at TEXT",
      workbook.stock_in
    );
  }

  if (targets.has("STOCK_IN_ITEMS")) {
    await replaceTableRows(
      client,
      "stock_in_items",
      userId,
      ["id", "stock_in_id", "product_id", "quantity", "unit_cost", "serial_numbers", "notes"],
      "id TEXT, stock_in_id TEXT, product_id TEXT, quantity INTEGER, unit_cost DOUBLE PRECISION, serial_numbers TEXT, notes TEXT",
      workbook.stock_in_items
    );
  }

  if (targets.has("STOCK_OUT")) {
    await replaceTableRows(
      client,
      "stock_out",
      userId,
      [
        "id",
        "transaction_number",
        "transaction_date",
        "outgoing_type",
        "recipient",
        "reference_number",
        "notes",
        "status",
        "reversed_by",
        "reversed_at",
        "created_by",
        "created_at",
      ],
      "id TEXT, transaction_number TEXT, transaction_date TEXT, outgoing_type TEXT, recipient TEXT, reference_number TEXT, notes TEXT, status TEXT, reversed_by TEXT, reversed_at TEXT, created_by TEXT, created_at TEXT",
      workbook.stock_out
    );
  }

  if (targets.has("STOCK_OUT_ITEMS")) {
    await replaceTableRows(
      client,
      "stock_out_items",
      userId,
      ["id", "stock_out_id", "product_id", "quantity", "serial_numbers", "notes"],
      "id TEXT, stock_out_id TEXT, product_id TEXT, quantity INTEGER, serial_numbers TEXT, notes TEXT",
      workbook.stock_out_items
    );
  }

  if (targets.has("STOCK_OPNAME")) {
    await replaceTableRows(
      client,
      "stock_opname",
      userId,
      [
        "id",
        "opname_number",
        "opname_name",
        "opname_date",
        "scope_type",
        "scope_category_ids",
        "status",
        "notes",
        "snapshot_at",
        "finalized_at",
        "created_by",
        "created_at",
        "updated_at",
      ],
      "id TEXT, opname_number TEXT, opname_name TEXT, opname_date TEXT, scope_type TEXT, scope_category_ids TEXT, status TEXT, notes TEXT, snapshot_at TEXT, finalized_at TEXT, created_by TEXT, created_at TEXT, updated_at TEXT",
      workbook.stock_opname
    );
  }

  if (targets.has("STOCK_OPNAME_ITEMS")) {
    await replaceTableRows(
      client,
      "stock_opname_items",
      userId,
      [
        "id",
        "opname_id",
        "product_id",
        "system_quantity",
        "physical_quantity",
        "difference",
        "counted_serials",
        "notes",
      ],
      "id TEXT, opname_id TEXT, product_id TEXT, system_quantity INTEGER, physical_quantity INTEGER, difference INTEGER, counted_serials TEXT, notes TEXT",
      workbook.stock_opname_items
    );
  }

  if (targets.has("STOCK_ADJUSTMENTS")) {
    await replaceTableRows(
      client,
      "stock_adjustments",
      userId,
      [
        "id",
        "adjustment_number",
        "reference_type",
        "reference_id",
        "product_id",
        "system_quantity",
        "adjusted_quantity",
        "difference",
        "reason",
        "created_by",
        "created_at",
      ],
      "id TEXT, adjustment_number TEXT, reference_type TEXT, reference_id TEXT, product_id TEXT, system_quantity INTEGER, adjusted_quantity INTEGER, difference INTEGER, reason TEXT, created_by TEXT, created_at TEXT",
      workbook.stock_adjustments
    );
  }

  if (targets.has("STOCK_MOVEMENTS")) {
    await replaceTableRows(
      client,
      "stock_movements",
      userId,
      [
        "id",
        "product_id",
        "reference_type",
        "reference_id",
        "reference_number",
        "movement_type",
        "quantity_in",
        "quantity_out",
        "balance_after",
        "transaction_date",
        "notes",
        "created_at",
        "created_by",
      ],
      "id TEXT, product_id TEXT, reference_type TEXT, reference_id TEXT, reference_number TEXT, movement_type TEXT, quantity_in INTEGER, quantity_out INTEGER, balance_after INTEGER, transaction_date TEXT, notes TEXT, created_at TEXT, created_by TEXT",
      workbook.stock_movements
    );
  }

  if (targets.has("AUDIT_LOGS")) {
    await replaceTableRows(
      client,
      "audit_logs",
      userId,
      ["id", "action", "entity_type", "entity_id", "summary", "actor_email", "created_at"],
      "id TEXT, action TEXT, entity_type TEXT, entity_id TEXT, summary TEXT, actor_email TEXT, created_at TEXT",
      workbook.audit_logs
    );
  }

  if (targets.has("BACKUP_LOGS")) {
    await replaceTableRows(
      client,
      "backup_logs",
      userId,
      ["id", "event_type", "file_name", "record_summary", "status", "actor_email", "created_at"],
      "id TEXT, event_type TEXT, file_name TEXT, record_summary TEXT, status TEXT, actor_email TEXT, created_at TEXT",
      workbook.backup_logs
    );
  }

  return now;
}

export async function writeWorkbookToPostgres(
  pool: Pool,
  userId: string,
  workbook: WorkbookData,
  tablesToUpdate?: WorksheetName[]
): Promise<string> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const now = await writeWorkbookToPostgresClient(
      client,
      userId,
      workbook,
      tablesToUpdate
    );
    await client.query("COMMIT");
    return now;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
