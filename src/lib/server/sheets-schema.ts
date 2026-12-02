import {
  CategoryRecord,
  ProductRecord,
  StockInItemRecord,
  StockInRecord,
  StockMovementRecord,
  StockOutItemRecord,
  StockOutRecord,
  UnitRecord,
  WorkbookData,
  WorkspaceConfig,
  WorksheetName,
} from "@/lib/types/inventory";

export const SCHEMA_VERSION = "1.0.0";

export const WORKSHEET_HEADERS: Record<WorksheetName, string[]> = {
  _CONFIG: ["key", "value"],
  CATEGORIES: ["id", "name", "description", "status", "created_at", "updated_at"],
  UNITS: ["id", "name", "symbol", "status", "created_at", "updated_at"],
  PRODUCTS: [
    "id",
    "sku",
    "barcode",
    "name",
    "category_id",
    "brand",
    "model",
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
  PRODUCT_SERIALS: [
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
  STOCK_IN: [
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
  STOCK_IN_ITEMS: [
    "id",
    "stock_in_id",
    "product_id",
    "quantity",
    "unit_cost",
    "serial_numbers",
    "notes",
  ],
  STOCK_OUT: [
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
  STOCK_OUT_ITEMS: [
    "id",
    "stock_out_id",
    "product_id",
    "quantity",
    "serial_numbers",
    "notes",
  ],
  STOCK_OPNAME: [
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
  STOCK_OPNAME_ITEMS: [
    "id",
    "opname_id",
    "product_id",
    "system_quantity",
    "physical_quantity",
    "difference",
    "counted_serials",
    "notes",
  ],
  STOCK_ADJUSTMENTS: [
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
  STOCK_MOVEMENTS: [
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
  AUDIT_LOGS: [
    "id",
    "action",
    "entity_type",
    "entity_id",
    "summary",
    "actor_email",
    "created_at",
  ],
  BACKUP_LOGS: [
    "id",
    "event_type",
    "file_name",
    "record_summary",
    "status",
    "actor_email",
    "created_at",
  ],
};

export const ALL_WORKSHEETS = Object.keys(WORKSHEET_HEADERS) as WorksheetName[];

export const DEFAULT_CATEGORIES_LIST: Array<{ name: string; description: string }> = [
  { name: "Laptop", description: "Laptop bisnis, gaming, dan ultrabook" },
  { name: "Desktop / PC Rakitan", description: "PC rakitan, workstation, dan mini PC" },
  { name: "Processor", description: "CPU Intel & AMD" },
  { name: "Motherboard", description: "Mainboard PC socket Intel & AMD" },
  { name: "RAM", description: "Memori DDR4, DDR5, dan SO-DIMM laptop" },
  { name: "SSD", description: "NVMe M.2 dan SATA SSD" },
  { name: "HDD", description: "Harddisk internal & eksternal" },
  { name: "VGA / Graphics Card", description: "Kartu grafis NVIDIA & AMD" },
  { name: "Monitor", description: "Monitor LED, IPS, dan gaming" },
  { name: "Keyboard", description: "Keyboard mechanical dan standar" },
  { name: "Mouse", description: "Mouse kabel, wireless, dan gaming" },
  { name: "Printer", description: "Printer inkjet, laser, dan thermal" },
  { name: "Networking", description: "Router, switch, access point, dan LAN card" },
  { name: "Power Supply", description: "PSU PC modular dan non-modular" },
  { name: "Casing", description: "Casing PC ATX, mATX, dan ITX" },
  { name: "Cooling", description: "Heatsink, fan casing, dan liquid cooler" },
  { name: "UPS", description: "Uninterruptible Power Supply" },
  { name: "Kabel dan Konektor", description: "Kabel HDMI, DisplayPort, LAN, dan adapter" },
  { name: "Aksesoris", description: "Webcam, headset, flashdisk, dan tas laptop" },
  { name: "Software", description: "Lisensi OS, Office, dan antivirus" },
  { name: "Lainnya", description: "Perlengkapan dan komponen lainnya" },
];

export const DEFAULT_UNITS_LIST: Array<{ name: string; symbol: string }> = [
  { name: "Unit", symbol: "unit" },
  { name: "Pcs", symbol: "pcs" },
  { name: "Set", symbol: "set" },
  { name: "Box", symbol: "box" },
  { name: "Pack", symbol: "pack" },
  { name: "Roll", symbol: "roll" },
  { name: "Meter", symbol: "m" },
];

export function createInitialWorkbook(params: {
  ownerEmail: string;
  ownerSub: string;
  storeName?: string;
  withSampleData?: boolean;
}): WorkbookData {
  const now = new Date().toISOString();
  const categories: CategoryRecord[] = DEFAULT_CATEGORIES_LIST.map((cat, idx) => ({
    id: `cat-${String(idx + 1).padStart(3, "0")}`,
    name: cat.name,
    description: cat.description,
    status: "Active",
    created_at: now,
    updated_at: now,
  }));

  const units: UnitRecord[] = DEFAULT_UNITS_LIST.map((u, idx) => ({
    id: `unit-${String(idx + 1).padStart(3, "0")}`,
    name: u.name,
    symbol: u.symbol,
    status: "Active",
    created_at: now,
    updated_at: now,
  }));

  const config: WorkspaceConfig = {
    schema_version: SCHEMA_VERSION,
    store_name: params.storeName || "Toko Komputer Nusantara",
    timezone: "Asia/Jakarta",
    date_format: "DD/MM/YYYY",
    prefix_in: "IN",
    prefix_out: "OUT",
    prefix_opname: "OPN",
    default_min_stock: 3,
    allow_negative_stock: false,
    default_unit_id: units[1].id, // Pcs
    default_track_serial: false,
    stock_alert_enabled: true,
    owner_email: params.ownerEmail,
    owner_sub: params.ownerSub,
    created_at: now,
    updated_at: now,
  };

  const workbook: WorkbookData = {
    config,
    categories,
    units,
    products: [],
    product_serials: [],
    stock_in: [],
    stock_in_items: [],
    stock_out: [],
    stock_out_items: [],
    stock_opname: [],
    stock_opname_items: [],
    stock_adjustments: [],
    stock_movements: [],
    audit_logs: [
      {
        id: crypto.randomUUID(),
        action: "WORKSPACE_INIT",
        entity_type: "WORKSPACE",
        entity_id: params.ownerSub,
        summary: "Workspace dan template 15 worksheet berhasil diinisialisasi.",
        actor_email: params.ownerEmail,
        created_at: now,
      },
    ],
    backup_logs: [],
  };

  if (params.withSampleData) {
    seedSampleComputerInventory(workbook, params.ownerEmail);
  }

  return workbook;
}

export function seedSampleComputerInventory(workbook: WorkbookData, actorEmail: string): void {
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const twoDaysAgo = new Date(now.getTime() - 2 * 86400000).toISOString().slice(0, 10);
  const twoDaysAgoIso = new Date(now.getTime() - 2 * 86400000).toISOString();
  const yesterdayIso = new Date(now.getTime() - 86400000).toISOString();
  const isoNow = now.toISOString();

  const findCat = (name: string) =>
    workbook.categories.find((c) => c.name === name)?.id ?? workbook.categories[0].id;
  const findUnit = (name: string) =>
    workbook.units.find((u) => u.name === name)?.id ?? workbook.units[0].id;

  const sampleProducts: ProductRecord[] = [
    {
      id: "prod-sample-001",
      sku: "LPT-ASUS-A15",
      barcode: "4711387001011",
      name: "ASUS TUF Gaming A15 FA506NF",
      category_id: findCat("Laptop"),
      brand: "ASUS",
      model: "FA506NF-R525B6T",
      specifications: JSON.stringify({
        processor: "AMD Ryzen 5 7535HS",
        ram: "16GB DDR5 4800MHz",
        storage: "512GB NVMe PCIe 4.0",
        gpu: "NVIDIA RTX 2050 4GB",
        screen: "15.6\" FHD 144Hz IPS",
        connectivity: "Wi-Fi 6, USB-C, HDMI 2.1",
      }),
      unit_id: findUnit("Unit"),
      minimum_stock: 2,
      storage_location: "Rak A1 - Etalase Laptop",
      track_serial_number: true,
      warranty_period: "2 Tahun Garansi Resmi ASUS Indonesia",
      image_url: "",
      description: "[Contoh] Laptop gaming entry-level populer",
      status: "Active",
      created_at: isoNow,
      updated_at: isoNow,
      deleted_at: "",
    },
    {
      id: "prod-sample-002",
      sku: "SSD-KNG-NV2-1TB",
      barcode: "740617329919",
      name: "Kingston NV2 M.2 NVMe PCIe 4.0 1TB",
      category_id: findCat("SSD"),
      brand: "Kingston",
      model: "SNV2S/1000G",
      specifications: JSON.stringify({
        storage: "1TB M.2 2280 NVMe PCIe Gen 4x4",
        connectivity: "Read up to 3500 MB/s",
      }),
      unit_id: findUnit("Pcs"),
      minimum_stock: 5,
      storage_location: "Rak B2 - Komponen Storage",
      track_serial_number: false,
      warranty_period: "3 Tahun Garansi Resmi",
      image_url: "",
      description: "[Contoh] SSD NVMe untuk upgrade laptop & PC",
      status: "Active",
      created_at: isoNow,
      updated_at: isoNow,
      deleted_at: "",
    },
    {
      id: "prod-sample-003",
      sku: "RAM-CRS-16G-D4",
      barcode: "840006608455",
      name: "Corsair Vengeance LPX 16GB (2x8GB) DDR4 3200MHz",
      category_id: findCat("RAM"),
      brand: "Corsair",
      model: "CMK16GX4M2E3200C16",
      specifications: JSON.stringify({
        ram: "16GB (2x8GB) DDR4 3200MHz CL16",
      }),
      unit_id: findUnit("Set"),
      minimum_stock: 4,
      storage_location: "Rak B1 - Memori",
      track_serial_number: false,
      warranty_period: "Lifetime Limited Warranty",
      image_url: "",
      description: "[Contoh] Kit RAM dual-channel untuk PC rakitan",
      status: "Active",
      created_at: isoNow,
      updated_at: isoNow,
      deleted_at: "",
    },
    {
      id: "prod-sample-004",
      sku: "VGA-MSI-4060-V2X",
      barcode: "4711377105514",
      name: "MSI GeForce RTX 4060 VENTUS 2X BLACK 8G OC",
      category_id: findCat("VGA / Graphics Card"),
      brand: "MSI",
      model: "RTX 4060 VENTUS 2X 8G OC",
      specifications: JSON.stringify({
        gpu: "NVIDIA GeForce RTX 4060 8GB GDDR6",
        connectivity: "3x DisplayPort 1.4a, 1x HDMI 2.1a",
      }),
      unit_id: findUnit("Unit"),
      minimum_stock: 2,
      storage_location: "Lemari Kaca C1",
      track_serial_number: true,
      warranty_period: "3 Tahun Garansi Resmi",
      image_url: "",
      description: "[Contoh] GPU mainstream untuk gaming & desain",
      status: "Active",
      created_at: isoNow,
      updated_at: isoNow,
      deleted_at: "",
    },
    {
      id: "prod-sample-005",
      sku: "MON-LG-24MP400",
      barcode: "8806091423115",
      name: "LG 24MP400-B 24 Inch Full HD IPS Monitor",
      category_id: findCat("Monitor"),
      brand: "LG",
      model: "24MP400-B",
      specifications: JSON.stringify({
        screen: "23.8\" FHD (1920x1080) IPS 75Hz",
        connectivity: "HDMI, D-Sub (VGA)",
      }),
      unit_id: findUnit("Unit"),
      minimum_stock: 3,
      storage_location: "Gudang Rak D1",
      track_serial_number: true,
      warranty_period: "3 Tahun Resmi LG",
      image_url: "",
      description: "[Contoh] Monitor IPS untuk kantor dan rumahan",
      status: "Active",
      created_at: isoNow,
      updated_at: isoNow,
      deleted_at: "",
    },
    {
      id: "prod-sample-006",
      sku: "MSE-LOG-G102",
      barcode: "097855156143",
      name: "Logitech G102 Lightsync Gaming Mouse Black",
      category_id: findCat("Mouse"),
      brand: "Logitech",
      model: "910-005802",
      specifications: JSON.stringify({
        connectivity: "USB Kabel 2.1m, 8000 DPI",
      }),
      unit_id: findUnit("Pcs"),
      minimum_stock: 5,
      storage_location: "Rak E3 - Aksesoris",
      track_serial_number: false,
      warranty_period: "2 Tahun Resmi Logitech",
      image_url: "",
      description: "[Contoh] Mouse gaming kabel terlaris",
      status: "Active",
      created_at: isoNow,
      updated_at: isoNow,
      deleted_at: "",
    },
  ];

  workbook.products.push(...sampleProducts);

  // Incoming Stock 1 (Two days ago)
  const in1Id = "in-sample-001";
  const in1: StockInRecord = {
    id: in1Id,
    transaction_number: "IN-2026-000001",
    transaction_date: twoDaysAgo,
    supplier_name: "PT Distribusi Teknologi Prima",
    reference_number: "SJ-DTP-2026-881",
    notes: "Stok awal barang contoh toko komputer",
    status: "POSTED",
    reversed_by: "",
    reversed_at: "",
    created_by: actorEmail,
    created_at: isoNow,
  };
  workbook.stock_in.push(in1);

  const in1Items: StockInItemRecord[] = [
    {
      id: "ini-sample-001",
      stock_in_id: in1Id,
      product_id: "prod-sample-001",
      quantity: 4,
      unit_cost: 10500000,
      serial_numbers: JSON.stringify([
        "ASN506-260101",
        "ASN506-260102",
        "ASN506-260103",
        "ASN506-260104",
      ]),
      notes: "",
    },
    {
      id: "ini-sample-002",
      stock_in_id: in1Id,
      product_id: "prod-sample-002",
      quantity: 12,
      unit_cost: 920000,
      serial_numbers: "[]",
      notes: "",
    },
    {
      id: "ini-sample-003",
      stock_in_id: in1Id,
      product_id: "prod-sample-003",
      quantity: 3,
      unit_cost: 640000,
      serial_numbers: "[]",
      notes: "",
    },
    {
      id: "ini-sample-004",
      stock_in_id: in1Id,
      product_id: "prod-sample-004",
      quantity: 2,
      unit_cost: 4850000,
      serial_numbers: JSON.stringify(["MSI4060-8801", "MSI4060-8802"]),
      notes: "",
    },
    {
      id: "ini-sample-005",
      stock_in_id: in1Id,
      product_id: "prod-sample-006",
      quantity: 15,
      unit_cost: 225000,
      serial_numbers: "[]",
      notes: "",
    },
  ];
  workbook.stock_in_items.push(...in1Items);

  // Add serials from IN 1
  for (const sn of ["ASN506-260101", "ASN506-260102", "ASN506-260103", "ASN506-260104"]) {
    workbook.product_serials.push({
      id: crypto.randomUUID(),
      product_id: "prod-sample-001",
      serial_number: sn,
      status: sn === "ASN506-260101" ? "SOLD_OR_ISSUED" : "IN_STOCK",
      stock_in_id: in1Id,
      stock_out_id: sn === "ASN506-260101" ? "out-sample-001" : "",
      notes: "",
      created_at: isoNow,
      updated_at: isoNow,
    });
  }

  for (const sn of ["MSI4060-8801", "MSI4060-8802"]) {
    workbook.product_serials.push({
      id: crypto.randomUUID(),
      product_id: "prod-sample-004",
      serial_number: sn,
      status: "SOLD_OR_ISSUED",
      stock_in_id: in1Id,
      stock_out_id: "out-sample-001",
      notes: "",
      created_at: isoNow,
      updated_at: isoNow,
    });
  }

  // Ledger entries for IN 1
  const movementsIn1: StockMovementRecord[] = [
    {
      id: "mov-sample-001",
      product_id: "prod-sample-001",
      reference_type: "STOCK_IN",
      reference_id: in1Id,
      reference_number: "IN-2026-000001",
      movement_type: "IN",
      quantity_in: 4,
      quantity_out: 0,
      balance_after: 4,
      transaction_date: twoDaysAgo,
      notes: "Penerimaan awal supplier PT Distribusi Teknologi Prima",
      created_at: twoDaysAgoIso,
      created_by: actorEmail,
    },
    {
      id: "mov-sample-002",
      product_id: "prod-sample-002",
      reference_type: "STOCK_IN",
      reference_id: in1Id,
      reference_number: "IN-2026-000001",
      movement_type: "IN",
      quantity_in: 12,
      quantity_out: 0,
      balance_after: 12,
      transaction_date: twoDaysAgo,
      notes: "Penerimaan awal supplier PT Distribusi Teknologi Prima",
      created_at: twoDaysAgoIso,
      created_by: actorEmail,
    },
    {
      id: "mov-sample-003",
      product_id: "prod-sample-003",
      reference_type: "STOCK_IN",
      reference_id: in1Id,
      reference_number: "IN-2026-000001",
      movement_type: "IN",
      quantity_in: 3,
      quantity_out: 0,
      balance_after: 3,
      transaction_date: twoDaysAgo,
      notes: "Penerimaan awal supplier PT Distribusi Teknologi Prima",
      created_at: twoDaysAgoIso,
      created_by: actorEmail,
    },
    {
      id: "mov-sample-004",
      product_id: "prod-sample-004",
      reference_type: "STOCK_IN",
      reference_id: in1Id,
      reference_number: "IN-2026-000001",
      movement_type: "IN",
      quantity_in: 2,
      quantity_out: 0,
      balance_after: 2,
      transaction_date: twoDaysAgo,
      notes: "Penerimaan awal supplier PT Distribusi Teknologi Prima",
      created_at: twoDaysAgoIso,
      created_by: actorEmail,
    },
    {
      id: "mov-sample-005",
      product_id: "prod-sample-006",
      reference_type: "STOCK_IN",
      reference_id: in1Id,
      reference_number: "IN-2026-000001",
      movement_type: "IN",
      quantity_in: 15,
      quantity_out: 0,
      balance_after: 15,
      transaction_date: twoDaysAgo,
      notes: "Penerimaan awal supplier PT Distribusi Teknologi Prima",
      created_at: twoDaysAgoIso,
      created_by: actorEmail,
    },
  ];
  workbook.stock_movements.push(...movementsIn1);

  // Outgoing Stock 1 (Yesterday / Today) -> leaves RTX 4060 at 0 (Stok Habis), RAM at 3 (Stok Menipis), SSD at 9 (Stok Aman), Laptop at 3 (Stok Aman)
  const out1Id = "out-sample-001";
  const out1: StockOutRecord = {
    id: out1Id,
    transaction_number: "OUT-2026-000001",
    transaction_date: todayStr,
    outgoing_type: "Penjualan",
    recipient: "Budi Santoso (Pelanggan)",
    reference_number: "NOTA-2026-114",
    notes: "Penjualan laptop & upgrade PC pelanggan",
    status: "POSTED",
    reversed_by: "",
    reversed_at: "",
    created_by: actorEmail,
    created_at: yesterdayIso,
  };
  workbook.stock_out.push(out1);

  const out1Items: StockOutItemRecord[] = [
    {
      id: "outi-sample-001",
      stock_out_id: out1Id,
      product_id: "prod-sample-001",
      quantity: 1,
      serial_numbers: JSON.stringify(["ASN506-260101"]),
      notes: "",
    },
    {
      id: "outi-sample-002",
      stock_out_id: out1Id,
      product_id: "prod-sample-002",
      quantity: 3,
      serial_numbers: "[]",
      notes: "",
    },
    {
      id: "outi-sample-003",
      stock_out_id: out1Id,
      product_id: "prod-sample-004",
      quantity: 2,
      serial_numbers: JSON.stringify(["MSI4060-8801", "MSI4060-8802"]),
      notes: "",
    },
  ];
  workbook.stock_out_items.push(...out1Items);

  workbook.stock_movements.push(
    {
      id: "mov-sample-006",
      product_id: "prod-sample-001",
      reference_type: "STOCK_OUT",
      reference_id: out1Id,
      reference_number: "OUT-2026-000001",
      movement_type: "OUT",
      quantity_in: 0,
      quantity_out: 1,
      balance_after: 3,
      transaction_date: todayStr,
      notes: "Penjualan ke Budi Santoso",
      created_at: isoNow,
      created_by: actorEmail,
    },
    {
      id: "mov-sample-007",
      product_id: "prod-sample-002",
      reference_type: "STOCK_OUT",
      reference_id: out1Id,
      reference_number: "OUT-2026-000001",
      movement_type: "OUT",
      quantity_in: 0,
      quantity_out: 3,
      balance_after: 9,
      transaction_date: todayStr,
      notes: "Penjualan ke Budi Santoso",
      created_at: isoNow,
      created_by: actorEmail,
    },
    {
      id: "mov-sample-008",
      product_id: "prod-sample-004",
      reference_type: "STOCK_OUT",
      reference_id: out1Id,
      reference_number: "OUT-2026-000001",
      movement_type: "OUT",
      quantity_in: 0,
      quantity_out: 2,
      balance_after: 0,
      transaction_date: todayStr,
      notes: "Penjualan ke Budi Santoso",
      created_at: isoNow,
      created_by: actorEmail,
    }
  );
}
