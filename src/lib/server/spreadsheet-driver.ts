import {
  ALL_WORKSHEETS,
  SCHEMA_VERSION,
  WORKSHEET_HEADERS,
  createInitialWorkbook,
} from "@/lib/server/sheets-schema";
import { decryptSecret, encryptSecret } from "@/lib/server/crypto";
import { D1DatabaseLike, getMemoryStore, getPostgresPool } from "@/lib/server/db";
import {
  readWorkbookFromPostgres,
  writeWorkbookToPostgres,
} from "@/lib/server/postgres-store";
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
  UserIntegration,
  WorkbookData,
  WorkspaceConfig,
  WorksheetName,
  normalizeProductCondition,
} from "@/lib/types/inventory";

type CellValue = string | number | boolean;
type SheetRows = CellValue[][];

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

function toNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function toStr(v: unknown): string {
  if (v === null || v === undefined) return "";
  return String(v);
}

function rowsToObjects(rows: SheetRows | undefined, headers: string[]): Record<string, string>[] {
  if (!rows || rows.length <= 1) return [];
  const fileHeaders = rows[0].map((h) => String(h).trim());
  const out: Record<string, string>[] = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every((cell) => toStr(cell).trim() === "")) continue;
    const obj: Record<string, string> = {};
    for (let col = 0; col < headers.length; col++) {
      const key = headers[col];
      const idx = fileHeaders.indexOf(key);
      obj[key] = idx >= 0 ? toStr(row[idx]) : toStr(row[col]);
    }
    out.push(obj);
  }
  return out;
}

function objectsToRows<T extends object>(items: T[], headers: string[]): SheetRows {
  const rows: SheetRows = [headers];
  for (const item of items) {
    const rec = item as Record<string, unknown>;
    rows.push(
      headers.map((h) => {
        const val = rec[h];
        if (typeof val === "boolean") return val ? "true" : "false";
        if (typeof val === "number") return val;
        return toStr(val);
      })
    );
  }
  return rows;
}

export function workbookToSheetMap(workbook: WorkbookData): Record<WorksheetName, SheetRows> {
  const configRows: SheetRows = [
    WORKSHEET_HEADERS._CONFIG,
    ...Object.entries(workbook.config).map(([k, v]) => [k, typeof v === "boolean" ? (v ? "true" : "false") : v]),
  ];

  return {
    _CONFIG: configRows,
    CATEGORIES: objectsToRows(workbook.categories, WORKSHEET_HEADERS.CATEGORIES),
    UNITS: objectsToRows(workbook.units, WORKSHEET_HEADERS.UNITS),
    PRODUCTS: objectsToRows(workbook.products, WORKSHEET_HEADERS.PRODUCTS),
    PRODUCT_SERIALS: objectsToRows(workbook.product_serials, WORKSHEET_HEADERS.PRODUCT_SERIALS),
    STOCK_IN: objectsToRows(workbook.stock_in, WORKSHEET_HEADERS.STOCK_IN),
    STOCK_IN_ITEMS: objectsToRows(workbook.stock_in_items, WORKSHEET_HEADERS.STOCK_IN_ITEMS),
    STOCK_OUT: objectsToRows(workbook.stock_out, WORKSHEET_HEADERS.STOCK_OUT),
    STOCK_OUT_ITEMS: objectsToRows(workbook.stock_out_items, WORKSHEET_HEADERS.STOCK_OUT_ITEMS),
    STOCK_OPNAME: objectsToRows(workbook.stock_opname, WORKSHEET_HEADERS.STOCK_OPNAME),
    STOCK_OPNAME_ITEMS: objectsToRows(workbook.stock_opname_items, WORKSHEET_HEADERS.STOCK_OPNAME_ITEMS),
    STOCK_ADJUSTMENTS: objectsToRows(workbook.stock_adjustments, WORKSHEET_HEADERS.STOCK_ADJUSTMENTS),
    STOCK_MOVEMENTS: objectsToRows(workbook.stock_movements, WORKSHEET_HEADERS.STOCK_MOVEMENTS),
    AUDIT_LOGS: objectsToRows(workbook.audit_logs, WORKSHEET_HEADERS.AUDIT_LOGS),
    BACKUP_LOGS: objectsToRows(workbook.backup_logs, WORKSHEET_HEADERS.BACKUP_LOGS),
  };
}

export function sheetMapToWorkbook(
  sheets: Partial<Record<WorksheetName, SheetRows>>,
  fallbackOwner: { email: string; sub: string }
): WorkbookData {
  const fallback = createInitialWorkbook({
    ownerEmail: fallbackOwner.email,
    ownerSub: fallbackOwner.sub,
  });

  const cfgMap = new Map<string, string>();
  const cfgRows = sheets._CONFIG ?? [];
  for (let i = 1; i < cfgRows.length; i++) {
    const r = cfgRows[i];
    if (r && r[0]) cfgMap.set(toStr(r[0]), toStr(r[1]));
  }

  const config: WorkspaceConfig = {
    schema_version: cfgMap.get("schema_version") || SCHEMA_VERSION,
    store_name: cfgMap.get("store_name") || fallback.config.store_name,
    timezone: cfgMap.get("timezone") || "Asia/Jakarta",
    date_format: cfgMap.get("date_format") || "DD/MM/YYYY",
    prefix_in: cfgMap.get("prefix_in") || "IN",
    prefix_out: cfgMap.get("prefix_out") || "OUT",
    prefix_opname: cfgMap.get("prefix_opname") || "OPN",
    default_min_stock: toNum(cfgMap.get("default_min_stock"), 3),
    allow_negative_stock: toBool(cfgMap.get("allow_negative_stock"), false),
    default_unit_id: cfgMap.get("default_unit_id") || fallback.config.default_unit_id,
    default_track_serial: toBool(cfgMap.get("default_track_serial"), false),
    stock_alert_enabled: toBool(cfgMap.get("stock_alert_enabled"), true),
    owner_email: cfgMap.get("owner_email") || fallbackOwner.email,
    owner_sub: cfgMap.get("owner_sub") || fallbackOwner.sub,
    created_at: cfgMap.get("created_at") || fallback.config.created_at,
    updated_at: cfgMap.get("updated_at") || fallback.config.updated_at,
  };

  const categories: CategoryRecord[] = rowsToObjects(sheets.CATEGORIES, WORKSHEET_HEADERS.CATEGORIES).map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    status: r.status === "Inactive" ? "Inactive" : "Active",
    created_at: r.created_at,
    updated_at: r.updated_at,
  }));

  const units: UnitRecord[] = rowsToObjects(sheets.UNITS, WORKSHEET_HEADERS.UNITS).map((r) => ({
    id: r.id,
    name: r.name,
    symbol: r.symbol,
    status: r.status === "Inactive" ? "Inactive" : "Active",
    created_at: r.created_at,
    updated_at: r.updated_at,
  }));

  const products: ProductRecord[] = rowsToObjects(sheets.PRODUCTS, WORKSHEET_HEADERS.PRODUCTS).map((r) => ({
    id: r.id,
    sku: r.sku,
    barcode: r.barcode,
    name: r.name,
    category_id: r.category_id,
    brand: r.brand,
    model: r.model,
    condition: normalizeProductCondition(r.condition),
    specifications: r.specifications,
    unit_id: r.unit_id,
    minimum_stock: toNum(r.minimum_stock, 0),
    storage_location: r.storage_location,
    track_serial_number: toBool(r.track_serial_number, false),
    warranty_period: r.warranty_period,
    image_url: r.image_url,
    description: r.description,
    status: r.status === "Inactive" ? "Inactive" : "Active",
    created_at: r.created_at,
    updated_at: r.updated_at,
    deleted_at: r.deleted_at,
  }));

  const product_serials: ProductSerialRecord[] = rowsToObjects(
    sheets.PRODUCT_SERIALS,
    WORKSHEET_HEADERS.PRODUCT_SERIALS
  ).map((r) => ({
    id: r.id,
    product_id: r.product_id,
    serial_number: r.serial_number,
    status:
      r.status === "SOLD_OR_ISSUED" || r.status === "RETURNED" ? r.status : "IN_STOCK",
    stock_in_id: r.stock_in_id,
    stock_out_id: r.stock_out_id,
    notes: r.notes,
    created_at: r.created_at,
    updated_at: r.updated_at,
  }));

  const stock_in: StockInRecord[] = rowsToObjects(sheets.STOCK_IN, WORKSHEET_HEADERS.STOCK_IN).map((r) => ({
    id: r.id,
    transaction_number: r.transaction_number,
    transaction_date: r.transaction_date,
    supplier_name: r.supplier_name,
    reference_number: r.reference_number,
    notes: r.notes,
    status: r.status === "REVERSED" ? "REVERSED" : "POSTED",
    reversed_by: r.reversed_by,
    reversed_at: r.reversed_at,
    created_by: r.created_by,
    created_at: r.created_at,
  }));

  const stock_in_items: StockInItemRecord[] = rowsToObjects(
    sheets.STOCK_IN_ITEMS,
    WORKSHEET_HEADERS.STOCK_IN_ITEMS
  ).map((r) => ({
    id: r.id,
    stock_in_id: r.stock_in_id,
    product_id: r.product_id,
    quantity: toNum(r.quantity, 0),
    unit_cost: toNum(r.unit_cost, 0),
    serial_numbers: r.serial_numbers || "[]",
    notes: r.notes,
  }));

  const stock_out: StockOutRecord[] = rowsToObjects(sheets.STOCK_OUT, WORKSHEET_HEADERS.STOCK_OUT).map((r) => ({
    id: r.id,
    transaction_number: r.transaction_number,
    transaction_date: r.transaction_date,
    outgoing_type: (r.outgoing_type as StockOutRecord["outgoing_type"]) || "Penjualan",
    recipient: r.recipient,
    reference_number: r.reference_number,
    notes: r.notes,
    status: r.status === "REVERSED" ? "REVERSED" : "POSTED",
    reversed_by: r.reversed_by,
    reversed_at: r.reversed_at,
    created_by: r.created_by,
    created_at: r.created_at,
  }));

  const stock_out_items: StockOutItemRecord[] = rowsToObjects(
    sheets.STOCK_OUT_ITEMS,
    WORKSHEET_HEADERS.STOCK_OUT_ITEMS
  ).map((r) => ({
    id: r.id,
    stock_out_id: r.stock_out_id,
    product_id: r.product_id,
    quantity: toNum(r.quantity, 0),
    serial_numbers: r.serial_numbers || "[]",
    notes: r.notes,
  }));

  const stock_opname: StockOpnameRecord[] = rowsToObjects(
    sheets.STOCK_OPNAME,
    WORKSHEET_HEADERS.STOCK_OPNAME
  ).map((r) => ({
    id: r.id,
    opname_number: r.opname_number,
    opname_name: r.opname_name,
    opname_date: r.opname_date,
    scope_type: r.scope_type === "CATEGORIES" ? "CATEGORIES" : "ALL",
    scope_category_ids: r.scope_category_ids || "[]",
    status: (r.status as StockOpnameRecord["status"]) || "Draft",
    notes: r.notes,
    snapshot_at: r.snapshot_at,
    finalized_at: r.finalized_at,
    created_by: r.created_by,
    created_at: r.created_at,
    updated_at: r.updated_at,
  }));

  const stock_opname_items: StockOpnameItemRecord[] = rowsToObjects(
    sheets.STOCK_OPNAME_ITEMS,
    WORKSHEET_HEADERS.STOCK_OPNAME_ITEMS
  ).map((r) => ({
    id: r.id,
    opname_id: r.opname_id,
    product_id: r.product_id,
    system_quantity: toNum(r.system_quantity, 0),
    physical_quantity: toNum(r.physical_quantity, 0),
    difference: toNum(r.difference, 0),
    counted_serials: r.counted_serials || "[]",
    notes: r.notes,
  }));

  const stock_adjustments: StockAdjustmentRecord[] = rowsToObjects(
    sheets.STOCK_ADJUSTMENTS,
    WORKSHEET_HEADERS.STOCK_ADJUSTMENTS
  ).map((r) => ({
    id: r.id,
    adjustment_number: r.adjustment_number,
    reference_type: (r.reference_type as StockAdjustmentRecord["reference_type"]) || "OPNAME",
    reference_id: r.reference_id,
    product_id: r.product_id,
    system_quantity: toNum(r.system_quantity, 0),
    adjusted_quantity: toNum(r.adjusted_quantity, 0),
    difference: toNum(r.difference, 0),
    reason: r.reason,
    created_by: r.created_by,
    created_at: r.created_at,
  }));

  const stock_movements: StockMovementRecord[] = rowsToObjects(
    sheets.STOCK_MOVEMENTS,
    WORKSHEET_HEADERS.STOCK_MOVEMENTS
  ).map((r) => ({
    id: r.id,
    product_id: r.product_id,
    reference_type: (r.reference_type as StockMovementRecord["reference_type"]) || "STOCK_IN",
    reference_id: r.reference_id,
    reference_number: r.reference_number,
    movement_type: (r.movement_type as StockMovementRecord["movement_type"]) || "IN",
    quantity_in: toNum(r.quantity_in, 0),
    quantity_out: toNum(r.quantity_out, 0),
    balance_after: toNum(r.balance_after, 0),
    transaction_date: r.transaction_date,
    notes: r.notes,
    created_at: r.created_at,
    created_by: r.created_by,
  }));

  const audit_logs: AuditLogRecord[] = rowsToObjects(sheets.AUDIT_LOGS, WORKSHEET_HEADERS.AUDIT_LOGS).map((r) => ({
    id: r.id,
    action: r.action,
    entity_type: r.entity_type,
    entity_id: r.entity_id,
    summary: r.summary,
    actor_email: r.actor_email,
    created_at: r.created_at,
  }));

  const backup_logs: BackupLogRecord[] = rowsToObjects(
    sheets.BACKUP_LOGS,
    WORKSHEET_HEADERS.BACKUP_LOGS
  ).map((r) => ({
    id: r.id,
    event_type: (r.event_type as BackupLogRecord["event_type"]) || "BACKUP_JSON",
    file_name: r.file_name,
    record_summary: r.record_summary,
    status: r.status === "FAILED" ? "FAILED" : "SUCCESS",
    actor_email: r.actor_email,
    created_at: r.created_at,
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

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  attempts = 3
): Promise<Response> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, init);
      if (res.status === 429 || res.status >= 500) {
        await new Promise((r) => setTimeout(r, 300 * Math.pow(2, i)));
        continue;
      }
      return res;
    } catch (err) {
      lastError = err;
      await new Promise((r) => setTimeout(r, 300 * Math.pow(2, i)));
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("Gagal menghubungi Google Sheets API setelah beberapa percobaan.");
}

export async function getValidGoogleAccessToken(params: {
  db: D1DatabaseLike;
  env: Record<string, unknown>;
  integrationRow: Record<string, unknown>;
}): Promise<string> {
  const { db, env, integrationRow } = params;
  const accessToken = await decryptSecret(
    toStr(integrationRow.access_token_encrypted),
    env
  );
  const expiresAt = toStr(integrationRow.token_expires_at);
  if (accessToken && expiresAt && new Date(expiresAt).getTime() > Date.now() + 60_000) {
    return accessToken;
  }

  const refreshToken = await decryptSecret(
    toStr(integrationRow.refresh_token_encrypted),
    env
  );
  const clientId = toStr(env.GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID);
  const clientSecret = toStr(env.GOOGLE_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET);

  if (!refreshToken || !clientId || !clientSecret) {
    throw new Error("REAUTH_REQUIRED");
  }

  const res = await fetchWithRetry("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) {
    throw new Error("REAUTH_REQUIRED");
  }

  const tokenData = (await res.json()) as {
    access_token: string;
    expires_in?: number;
    refresh_token?: string;
  };

  const newAccessEncrypted = await encryptSecret(tokenData.access_token, env);
  const newRefreshEncrypted = tokenData.refresh_token
    ? await encryptSecret(tokenData.refresh_token, env)
    : null;
  const newExpiresAt = new Date(Date.now() + (tokenData.expires_in ?? 3600) * 1000).toISOString();
  const now = new Date().toISOString();

  await db
    .prepare(
      `UPDATE user_integrations SET access_token_encrypted = ?, refresh_token_encrypted = COALESCE(?, refresh_token_encrypted), token_expires_at = ?, last_synced_at = ?, storage_mode = ?, updated_at = ? WHERE id = ?`
    )
    .bind(
      newAccessEncrypted,
      newRefreshEncrypted,
      newExpiresAt,
      now,
      "google_sheets",
      now,
      toStr(integrationRow.id)
    )
    .run();

  return tokenData.access_token;
}

export async function provisionGoogleSpreadsheet(params: {
  accessToken: string;
  title: string;
  initialWorkbook: WorkbookData;
}): Promise<{ spreadsheetId: string; spreadsheetName: string }> {
  const createRes = await fetchWithRetry("https://sheets.googleapis.com/v4/spreadsheets", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      properties: {
        title: params.title,
        locale: "id_ID",
        timeZone: params.initialWorkbook.config.timezone || "Asia/Jakarta",
      },
      sheets: ALL_WORKSHEETS.map((sheetName, idx) => ({
        properties: {
          title: sheetName,
          index: idx,
          gridProperties: { frozenRowCount: 1 },
        },
      })),
    }),
  });

  if (!createRes.ok) {
    const bodyText = await createRes.text();
    throw new Error(`Gagal membuat Google Spreadsheet: ${createRes.status} ${bodyText}`);
  }

  const created = (await createRes.json()) as {
    spreadsheetId: string;
    properties?: { title?: string };
  };

  const sheetMap = workbookToSheetMap(params.initialWorkbook);
  const data = ALL_WORKSHEETS.map((sheetName) => ({
    range: `'${sheetName}'!A1`,
    values: sheetMap[sheetName],
  }));

  const updateRes = await fetchWithRetry(
    `https://sheets.googleapis.com/v4/spreadsheets/${created.spreadsheetId}/values:batchUpdate`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        valueInputOption: "RAW",
        data,
      }),
    }
  );

  if (!updateRes.ok) {
    const bodyText = await updateRes.text();
    throw new Error(`Gagal menginisialisasi worksheet: ${updateRes.status} ${bodyText}`);
  }

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetName: created.properties?.title || params.title,
  };
}

export async function readWorkbook(params: {
  db: D1DatabaseLike;
  env: Record<string, unknown>;
  integrationRow: Record<string, unknown>;
  userEmail: string;
  userSub: string;
}): Promise<{ workbook: WorkbookData; integration: UserIntegration }> {
  const { db, env, integrationRow, userEmail, userSub } = params;
  const spreadsheetId = toStr(integrationRow.spreadsheet_id);
  const storageMode = toStr(integrationRow.storage_mode) === "google_sheets" ? "google_sheets" : "demo_d1";
  const userId = toStr(integrationRow.user_id);

  if (storageMode === "google_sheets") {
    const accessToken = await getValidGoogleAccessToken({ db, env, integrationRow });
    const ranges = ALL_WORKSHEETS.map((name) => `ranges=${encodeURIComponent(`'${name}'!A1:Z5000`)}`).join("&");
    const res = await fetchWithRetry(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet?${ranges}`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (res.status === 401 || res.status === 403) {
      throw new Error("REAUTH_REQUIRED");
    }
    if (res.status === 404) {
      throw new Error("SPREADSHEET_NOT_FOUND");
    }
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Gagal membaca Google Sheets: ${res.status} ${errText}`);
    }

    const payload = (await res.json()) as {
      valueRanges?: Array<{ range: string; values?: SheetRows }>;
    };

    const sheetMap: Partial<Record<WorksheetName, SheetRows>> = {};
    ALL_WORKSHEETS.forEach((name, idx) => {
      sheetMap[name] = payload.valueRanges?.[idx]?.values ?? [WORKSHEET_HEADERS[name]];
    });

    const now = new Date().toISOString();
    await db
      .prepare("UPDATE user_integrations SET last_synced_at = ?, updated_at = ? WHERE id = ?")
      .bind(now, now, toStr(integrationRow.id))
      .run();

    return {
      workbook: sheetMapToWorkbook(sheetMap, { email: userEmail, sub: userSub }),
      integration: {
        id: toStr(integrationRow.id),
        user_id: userId,
        provider: "google_sheets",
        spreadsheet_id: spreadsheetId,
        spreadsheet_name: toStr(integrationRow.spreadsheet_name),
        storage_mode: "google_sheets",
        last_synced_at: now,
      },
    };
  }

  // Lakebase Postgres Relational Store (or in-memory fallback for offline unit tests)
  const pgPool = getPostgresPool();
  if (pgPool) {
    const cfgCheck = await pgPool.query(
      "SELECT user_id FROM workspace_configs WHERE user_id = $1 LIMIT 1",
      [userId]
    );
    if (cfgCheck.rows.length === 0) {
      const fresh = createInitialWorkbook({ ownerEmail: userEmail, ownerSub: userSub });
      await writeWorkbookToPostgres(pgPool, userId, fresh);
      const now = new Date().toISOString();
      return {
        workbook: fresh,
        integration: {
          id: toStr(integrationRow.id),
          user_id: userId,
          provider: toStr(integrationRow.provider) || "neon_postgres",
          spreadsheet_id: spreadsheetId,
          spreadsheet_name: toStr(integrationRow.spreadsheet_name),
          storage_mode: "neon_postgres",
          last_synced_at: now,
        },
      };
    }

    const workbook = await readWorkbookFromPostgres(pgPool, userId, {
      email: userEmail,
      sub: userSub,
    });
    const now = new Date().toISOString();
    return {
      workbook,
      integration: {
        id: toStr(integrationRow.id),
        user_id: userId,
        provider: toStr(integrationRow.provider) || "neon_postgres",
        spreadsheet_id: spreadsheetId,
        spreadsheet_name: toStr(integrationRow.spreadsheet_name),
        storage_mode: "neon_postgres",
        last_synced_at: toStr(integrationRow.last_synced_at) || now,
      },
    };
  }

  const memStore = getMemoryStore();
  let memWorkbook = memStore.workbooks.get(userId);
  const now = new Date().toISOString();
  if (!memWorkbook) {
    memWorkbook = createInitialWorkbook({ ownerEmail: userEmail, ownerSub: userSub });
    memStore.workbooks.set(userId, memWorkbook);
  }
  return {
    workbook: structuredClone(memWorkbook),
    integration: {
      id: toStr(integrationRow.id),
      user_id: userId,
      provider: toStr(integrationRow.provider) || "neon_postgres",
      spreadsheet_id: spreadsheetId,
      spreadsheet_name: toStr(integrationRow.spreadsheet_name),
      storage_mode: "neon_postgres",
      last_synced_at: toStr(integrationRow.last_synced_at) || now,
    },
  };
}

export async function writeWorkbook(params: {
  db: D1DatabaseLike;
  env: Record<string, unknown>;
  integrationRow: Record<string, unknown>;
  workbook: WorkbookData;
  worksheetsToUpdate?: WorksheetName[];
}): Promise<string> {
  const { db, env, integrationRow, workbook, worksheetsToUpdate } = params;
  const spreadsheetId = toStr(integrationRow.spreadsheet_id);
  const storageMode = toStr(integrationRow.storage_mode) === "google_sheets" ? "google_sheets" : "demo_d1";
  const userId = toStr(integrationRow.user_id);
  const now = new Date().toISOString();

  workbook.config.updated_at = now;
  const sheetMap = workbookToSheetMap(workbook);

  if (storageMode === "google_sheets") {
    const accessToken = await getValidGoogleAccessToken({ db, env, integrationRow });
    const targets = worksheetsToUpdate ?? ALL_WORKSHEETS;

    // Clear target ranges first so deleted/shortened rows don't leave trailing stale cells
    await fetchWithRetry(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchClear`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ranges: targets.map((name) => `'${name}'!A1:Z5000`),
        }),
      }
    );

    const writeRes = await fetchWithRetry(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          valueInputOption: "RAW",
          data: targets.map((name) => ({
            range: `'${name}'!A1`,
            values: sheetMap[name],
          })),
        }),
      }
    );

    if (!writeRes.ok) {
      const errText = await writeRes.text();
      throw new Error(`Gagal menulis ke Google Sheets: ${writeRes.status} ${errText}`);
    }
  } else {
    const pgPool = getPostgresPool();
    if (pgPool) {
      await writeWorkbookToPostgres(pgPool, userId, workbook, worksheetsToUpdate);
    } else {
      getMemoryStore().workbooks.set(userId, structuredClone(workbook));
    }
  }

  await db
    .prepare("UPDATE user_integrations SET last_synced_at = ?, updated_at = ? WHERE id = ?")
    .bind(now, now, toStr(integrationRow.id))
    .run();

  return now;
}

export async function verifyAndRepairGoogleSchema(params: {
  db: D1DatabaseLike;
  env: Record<string, unknown>;
  integrationRow: Record<string, unknown>;
  userEmail: string;
  userSub: string;
}): Promise<{ repairedSheets: WorksheetName[]; schemaVersion: string }> {
  const { db, env, integrationRow, userEmail, userSub } = params;
  const storageMode = toStr(integrationRow.storage_mode) === "google_sheets" ? "google_sheets" : "demo_d1";
  const spreadsheetId = toStr(integrationRow.spreadsheet_id);

  if (storageMode !== "google_sheets") {
    const { workbook } = await readWorkbook(params);
    await writeWorkbook({ db, env, integrationRow, workbook });
    return { repairedSheets: [], schemaVersion: workbook.config.schema_version };
  }

  const accessToken = await getValidGoogleAccessToken({ db, env, integrationRow });
  const metaRes = await fetchWithRetry(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=sheets.properties.title`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!metaRes.ok) {
    throw new Error("Gagal memeriksa metadata Google Spreadsheet.");
  }

  const meta = (await metaRes.json()) as {
    sheets?: Array<{ properties?: { title?: string } }>;
  };
  const existingTitles = new Set(
    (meta.sheets ?? []).map((s) => s.properties?.title).filter(Boolean) as string[]
  );

  const missingSheets = ALL_WORKSHEETS.filter((name) => !existingTitles.has(name));
  if (missingSheets.length > 0) {
    await fetchWithRetry(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          requests: missingSheets.map((title) => ({
            addSheet: {
              properties: { title, gridProperties: { frozenRowCount: 1 } },
            },
          })),
        }),
      }
    );

    const { workbook } = await readWorkbook({ db, env, integrationRow, userEmail, userSub });
    await writeWorkbook({
      db,
      env,
      integrationRow,
      workbook,
      worksheetsToUpdate: missingSheets,
    });
  }

  return { repairedSheets: missingSheets, schemaVersion: SCHEMA_VERSION };
}

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) return match[1];
  return trimmed;
}

export interface DriveSpreadsheetFile {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export async function listGoogleSpreadsheets(
  accessToken: string
): Promise<DriveSpreadsheetFile[]> {
  const q = encodeURIComponent(
    "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false"
  );
  const res = await fetchWithRetry(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime%20desc&pageSize=25&fields=files(id,name,modifiedTime,webViewLink)`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (res.status === 401 || res.status === 403) {
    throw new Error("REAUTH_REQUIRED");
  }
  if (!res.ok) {
    return [];
  }
  const data = (await res.json()) as { files?: DriveSpreadsheetFile[] };
  return data.files ?? [];
}

export async function connectExistingGoogleSpreadsheet(params: {
  accessToken: string;
  spreadsheetIdOrUrl: string;
  ownerEmail: string;
  ownerSub: string;
  storeName?: string;
}): Promise<{ spreadsheetId: string; spreadsheetName: string; initializedNew: boolean }> {
  const spreadsheetId = extractSpreadsheetId(params.spreadsheetIdOrUrl);
  if (!spreadsheetId || spreadsheetId.length < 10) {
    throw new Error("ID atau URL Google Spreadsheet tidak valid.");
  }

  const metaRes = await fetchWithRetry(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=spreadsheetId,properties.title,sheets.properties.title`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${params.accessToken}` },
    }
  );

  if (metaRes.status === 401 || metaRes.status === 403) {
    throw new Error(
      "Akun Google yang sedang login tidak memiliki izin akses ke spreadsheet tersebut."
    );
  }
  if (metaRes.status === 404) {
    throw new Error("Google Spreadsheet tidak ditemukan di akun Google Anda.");
  }
  if (!metaRes.ok) {
    const errText = await metaRes.text();
    throw new Error(`Gagal membuka Google Spreadsheet: ${metaRes.status} ${errText}`);
  }

  const meta = (await metaRes.json()) as {
    spreadsheetId: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  };

  const existingTitles = new Set(
    (meta.sheets ?? []).map((s) => s.properties?.title).filter(Boolean) as string[]
  );
  const missingSheets = ALL_WORKSHEETS.filter((name) => !existingTitles.has(name));
  const initializedNew = !existingTitles.has("_CONFIG");

  if (missingSheets.length > 0) {
    const addRes = await fetchWithRetry(
      `https://sheets.googleapis.com/v4/spreadsheets/${meta.spreadsheetId}:batchUpdate`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          requests: missingSheets.map((title) => ({
            addSheet: {
              properties: { title, gridProperties: { frozenRowCount: 1 } },
            },
          })),
        }),
      }
    );
    if (!addRes.ok) {
      const errText = await addRes.text();
      throw new Error(`Gagal menambahkan worksheet ke spreadsheet: ${errText}`);
    }

    const initialWorkbook = createInitialWorkbook({
      ownerEmail: params.ownerEmail,
      ownerSub: params.ownerSub,
      storeName: params.storeName,
    });
    const sheetMap = workbookToSheetMap(initialWorkbook);

    await fetchWithRetry(
      `https://sheets.googleapis.com/v4/spreadsheets/${meta.spreadsheetId}/values:batchUpdate`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          valueInputOption: "RAW",
          data: missingSheets.map((sheetName) => ({
            range: `'${sheetName}'!A1`,
            values: sheetMap[sheetName],
          })),
        }),
      }
    );
  }

  return {
    spreadsheetId: meta.spreadsheetId,
    spreadsheetName: meta.properties?.title || "StokKomputer",
    initializedNew,
  };
}
