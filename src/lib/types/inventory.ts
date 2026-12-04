export type WorksheetName =
  | "_CONFIG"
  | "CATEGORIES"
  | "UNITS"
  | "PRODUCTS"
  | "PRODUCT_SERIALS"
  | "STOCK_IN"
  | "STOCK_IN_ITEMS"
  | "STOCK_OUT"
  | "STOCK_OUT_ITEMS"
  | "STOCK_OPNAME"
  | "STOCK_OPNAME_ITEMS"
  | "STOCK_ADJUSTMENTS"
  | "STOCK_MOVEMENTS"
  | "AUDIT_LOGS"
  | "BACKUP_LOGS";

export type ProductStatus = "Active" | "Inactive";
export const PRODUCT_CONDITIONS = ["Baru", "Second"] as const;
export type ProductCondition = (typeof PRODUCT_CONDITIONS)[number];

export function normalizeProductCondition(
  raw: unknown,
  fallback: ProductCondition = "Baru"
): ProductCondition {
  const val = String(raw ?? "").trim().toLowerCase();
  if (val === "second" || val === "bekas" || val === "used") return "Second";
  if (val === "baru" || val === "new") return "Baru";
  return fallback;
}

export type SerialStatus = "IN_STOCK" | "SOLD_OR_ISSUED" | "RETURNED";
export type OutgoingType =
  | "Penjualan"
  | "Pemakaian"
  | "Barang Rusak"
  | "Retur Supplier"
  | "Lainnya";
export type OpnameStatus = "Draft" | "In Progress" | "Finalized" | "Cancelled";
export type MovementType =
  | "IN"
  | "OUT"
  | "OPNAME_ADJUSTMENT"
  | "MANUAL_ADJUSTMENT"
  | "REVERSAL";
export type TransactionStatus = "POSTED" | "REVERSED";

export interface WorkspaceConfig {
  schema_version: string;
  store_name: string;
  timezone: string;
  date_format: string;
  prefix_in: string;
  prefix_out: string;
  prefix_opname: string;
  default_min_stock: number;
  allow_negative_stock: boolean;
  default_unit_id: string;
  default_track_serial: boolean;
  stock_alert_enabled: boolean;
  owner_email: string;
  owner_sub: string;
  created_at: string;
  updated_at: string;
}

export interface CategoryRecord {
  id: string;
  name: string;
  description: string;
  status: ProductStatus;
  created_at: string;
  updated_at: string;
}

export interface UnitRecord {
  id: string;
  name: string;
  symbol: string;
  status: ProductStatus;
  created_at: string;
  updated_at: string;
}

export interface ProductSpecifications {
  processor?: string;
  ram?: string;
  storage?: string;
  gpu?: string;
  screen?: string;
  connectivity?: string;
  other?: string;
}

export interface ProductRecord {
  id: string;
  sku: string;
  barcode: string;
  name: string;
  category_id: string;
  brand: string;
  model: string;
  condition: ProductCondition;
  specifications: string; // JSON string or human text
  unit_id: string;
  minimum_stock: number;
  storage_location: string;
  track_serial_number: boolean;
  warranty_period: string;
  image_url: string;
  description: string;
  status: ProductStatus;
  created_at: string;
  updated_at: string;
  deleted_at: string;
}

export interface ProductWithStock extends ProductRecord {
  current_stock: number;
  stock_status: "Stok Aman" | "Stok Menipis" | "Stok Habis";
  category_name: string;
  unit_name: string;
  active_serial_count: number;
}

export interface ProductSerialRecord {
  id: string;
  product_id: string;
  serial_number: string;
  status: SerialStatus;
  stock_in_id: string;
  stock_out_id: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface StockInRecord {
  id: string;
  transaction_number: string;
  transaction_date: string;
  supplier_name: string;
  reference_number: string;
  notes: string;
  status: TransactionStatus;
  reversed_by: string;
  reversed_at: string;
  created_by: string;
  created_at: string;
}

export interface StockInItemRecord {
  id: string;
  stock_in_id: string;
  product_id: string;
  quantity: number;
  unit_cost: number;
  serial_numbers: string; // JSON array of strings
  notes: string;
}

export interface StockOutRecord {
  id: string;
  transaction_number: string;
  transaction_date: string;
  outgoing_type: OutgoingType;
  recipient: string;
  reference_number: string;
  notes: string;
  status: TransactionStatus;
  reversed_by: string;
  reversed_at: string;
  created_by: string;
  created_at: string;
}

export interface StockOutItemRecord {
  id: string;
  stock_out_id: string;
  product_id: string;
  quantity: number;
  serial_numbers: string; // JSON array of strings
  notes: string;
}

export interface StockOpnameRecord {
  id: string;
  opname_number: string;
  opname_name: string;
  opname_date: string;
  scope_type: "ALL" | "CATEGORIES";
  scope_category_ids: string; // JSON array
  status: OpnameStatus;
  notes: string;
  snapshot_at: string;
  finalized_at: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface StockOpnameItemRecord {
  id: string;
  opname_id: string;
  product_id: string;
  system_quantity: number;
  physical_quantity: number;
  difference: number;
  counted_serials: string; // JSON array for serial-tracked items
  notes: string;
}

export interface StockAdjustmentRecord {
  id: string;
  adjustment_number: string;
  reference_type: "OPNAME" | "MANUAL" | "REVERSAL";
  reference_id: string;
  product_id: string;
  system_quantity: number;
  adjusted_quantity: number;
  difference: number;
  reason: string;
  created_by: string;
  created_at: string;
}

export interface StockMovementRecord {
  id: string;
  product_id: string;
  reference_type: "STOCK_IN" | "STOCK_OUT" | "OPNAME" | "ADJUSTMENT" | "REVERSAL";
  reference_id: string;
  reference_number: string;
  movement_type: MovementType;
  quantity_in: number;
  quantity_out: number;
  balance_after: number;
  transaction_date: string;
  notes: string;
  created_at: string;
  created_by: string;
}

export interface AuditLogRecord {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  summary: string;
  actor_email: string;
  created_at: string;
}

export interface BackupLogRecord {
  id: string;
  event_type: "BACKUP_JSON" | "EXPORT_XLSX" | "PRE_RESTORE_BACKUP" | "RESTORE_JSON";
  file_name: string;
  record_summary: string;
  status: "SUCCESS" | "FAILED";
  actor_email: string;
  created_at: string;
}

export interface WorkbookData {
  config: WorkspaceConfig;
  categories: CategoryRecord[];
  units: UnitRecord[];
  products: ProductRecord[];
  product_serials: ProductSerialRecord[];
  stock_in: StockInRecord[];
  stock_in_items: StockInItemRecord[];
  stock_out: StockOutRecord[];
  stock_out_items: StockOutItemRecord[];
  stock_opname: StockOpnameRecord[];
  stock_opname_items: StockOpnameItemRecord[];
  stock_adjustments: StockAdjustmentRecord[];
  stock_movements: StockMovementRecord[];
  audit_logs: AuditLogRecord[];
  backup_logs: BackupLogRecord[];
}

export interface JsonBackupPayload {
  app: "Computer Store Inventory";
  schema_version: string;
  backup_at: string;
  workspace: {
    owner_email: string;
    owner_sub?: string;
    store_name?: string;
  };
  data: {
    config?: WorkspaceConfig;
    categories: CategoryRecord[];
    units: UnitRecord[];
    products: ProductRecord[];
    product_serials: ProductSerialRecord[];
    stock_in: StockInRecord[];
    stock_in_items: StockInItemRecord[];
    stock_out: StockOutRecord[];
    stock_out_items: StockOutItemRecord[];
    stock_opname: StockOpnameRecord[];
    stock_opname_items: StockOpnameItemRecord[];
    stock_adjustments: StockAdjustmentRecord[];
    stock_movements: StockMovementRecord[];
  };
}

export interface AuthUser {
  id: string;
  google_sub: string;
  email: string;
  name: string;
  avatar: string;
}

export interface UserIntegration {
  id: string;
  user_id: string;
  provider: string;
  spreadsheet_id: string;
  spreadsheet_name: string;
  storage_mode: "neon_postgres" | "google_sheets" | "demo_d1";
  last_synced_at: string | null;
}
