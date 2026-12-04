import { SCHEMA_VERSION, createInitialWorkbook } from "@/lib/server/sheets-schema";
import {
  JsonBackupPayload,
  OutgoingType,
  ProductCondition,
  ProductRecord,
  ProductSerialRecord,
  ProductWithStock,
  StockInItemRecord,
  StockInRecord,
  StockMovementRecord,
  StockOpnameItemRecord,
  StockOpnameRecord,
  StockOutItemRecord,
  StockOutRecord,
  WorkbookData,
  normalizeProductCondition,
} from "@/lib/types/inventory";

export class DomainError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export function getStockStatus(
  currentStock: number,
  minimumStock: number
): "Stok Aman" | "Stok Menipis" | "Stok Habis" {
  if (currentStock <= 0) return "Stok Habis";
  if (currentStock <= minimumStock) return "Stok Menipis";
  return "Stok Aman";
}

export function computeStockBalanceMap(movements: StockMovementRecord[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const m of movements) {
    const prev = map.get(m.product_id) ?? 0;
    map.set(m.product_id, prev + Number(m.quantity_in || 0) - Number(m.quantity_out || 0));
  }
  return map;
}

export function computeProductBalances(workbook: WorkbookData): ProductWithStock[] {
  const balanceMap = computeStockBalanceMap(workbook.stock_movements);
  const categoryMap = new Map(workbook.categories.map((c) => [c.id, c.name]));
  const unitMap = new Map(workbook.units.map((u) => [u.id, u.name]));
  const serialCountMap = new Map<string, number>();

  for (const s of workbook.product_serials) {
    if (s.status === "IN_STOCK") {
      serialCountMap.set(s.product_id, (serialCountMap.get(s.product_id) ?? 0) + 1);
    }
  }

  return workbook.products.map((p) => {
    const current_stock = balanceMap.get(p.id) ?? 0;
    return {
      ...p,
      condition: normalizeProductCondition(p.condition),
      current_stock,
      stock_status: getStockStatus(current_stock, p.minimum_stock),
      category_name: categoryMap.get(p.category_id) ?? "Lainnya",
      unit_name: unitMap.get(p.unit_id) ?? "Pcs",
      active_serial_count: serialCountMap.get(p.id) ?? 0,
    };
  });
}

function nextSequentialNumber(prefix: string, existingNumbers: string[], dateStr: string): string {
  const year = (dateStr || new Date().toISOString().slice(0, 10)).slice(0, 4);
  const fullPrefix = `${prefix}-${year}-`;
  let maxSeq = 0;
  for (const num of existingNumbers) {
    if (num.startsWith(fullPrefix)) {
      const tail = Number.parseInt(num.slice(fullPrefix.length), 10);
      if (Number.isFinite(tail) && tail > maxSeq) maxSeq = tail;
    }
  }
  return `${fullPrefix}${String(maxSeq + 1).padStart(6, "0")}`;
}

function parseSerialList(raw: string[] | string | undefined): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((s) => String(s).trim()).filter(Boolean);
  }
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map((s) => String(s).trim()).filter(Boolean);
    }
  } catch {
    // Fallback comma/newline separated
  }
  return raw
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function appendAuditLog(
  workbook: WorkbookData,
  params: {
    action: string;
    entity_type: string;
    entity_id: string;
    summary: string;
    actor_email: string;
  }
): void {
  workbook.audit_logs.unshift({
    id: crypto.randomUUID(),
    action: params.action,
    entity_type: params.entity_type,
    entity_id: params.entity_id,
    summary: params.summary,
    actor_email: params.actor_email,
    created_at: new Date().toISOString(),
  });
  if (workbook.audit_logs.length > 500) {
    workbook.audit_logs = workbook.audit_logs.slice(0, 500);
  }
}

function parseProductConditionInput(
  raw: unknown,
  fallback: ProductCondition
): ProductCondition {
  if (raw === undefined || raw === null || String(raw).trim() === "") {
    return fallback;
  }
  const normalized = String(raw).trim().toLowerCase();
  if (normalized === "baru" || normalized === "new") return "Baru";
  if (normalized === "second" || normalized === "bekas" || normalized === "used") {
    return "Second";
  }
  throw new DomainError("Kondisi barang harus Baru atau Second.");
}

export function upsertProduct(
  workbook: WorkbookData,
  input: Partial<ProductRecord> & { id?: string },
  actorEmail: string
): ProductRecord {
  const now = new Date().toISOString();
  const sku = String(input.sku ?? "").trim();
  const name = String(input.name ?? "").trim();
  const categoryId = String(input.category_id ?? "").trim();
  const unitId = String(input.unit_id ?? "").trim();

  if (!sku) throw new DomainError("SKU / Kode Barang wajib diisi.");
  if (!name) throw new DomainError("Nama barang wajib diisi.");
  if (!categoryId || !workbook.categories.some((c) => c.id === categoryId)) {
    throw new DomainError("Kategori barang wajib dipilih.");
  }
  if (!unitId || !workbook.units.some((u) => u.id === unitId)) {
    throw new DomainError("Satuan barang wajib dipilih.");
  }

  const duplicateSku = workbook.products.find(
    (p) => !p.deleted_at && p.sku.toLowerCase() === sku.toLowerCase() && p.id !== input.id
  );
  if (duplicateSku) {
    throw new DomainError(`SKU "${sku}" sudah digunakan oleh barang lain.`);
  }

  const minStock = Number(input.minimum_stock ?? workbook.config.default_min_stock ?? 0);
  if (!Number.isFinite(minStock) || minStock < 0) {
    throw new DomainError("Stok minimum tidak boleh kurang dari 0.");
  }

  if (input.id) {
    const idx = workbook.products.findIndex((p) => p.id === input.id && !p.deleted_at);
    if (idx === -1) throw new DomainError("Barang tidak ditemukan.", 404);
    const existing = workbook.products[idx];
    const condition = parseProductConditionInput(
      input.condition,
      normalizeProductCondition(existing.condition)
    );
    const updated: ProductRecord = {
      ...existing,
      sku,
      barcode: String(input.barcode ?? existing.barcode).trim(),
      name,
      category_id: categoryId,
      brand: String(input.brand ?? "").trim(),
      model: String(input.model ?? "").trim(),
      condition,
      specifications: String(input.specifications ?? ""),
      unit_id: unitId,
      minimum_stock: minStock,
      storage_location: String(input.storage_location ?? "").trim(),
      track_serial_number: Boolean(input.track_serial_number),
      warranty_period: String(input.warranty_period ?? "").trim(),
      image_url: String(input.image_url ?? ""),
      description: String(input.description ?? "").trim(),
      status: input.status === "Inactive" ? "Inactive" : "Active",
      updated_at: now,
    };
    workbook.products[idx] = updated;
    appendAuditLog(workbook, {
      action: "PRODUCT_UPDATE",
      entity_type: "PRODUCT",
      entity_id: updated.id,
      summary: `Memperbarui barang ${updated.sku} - ${updated.name} (${updated.condition})`,
      actor_email: actorEmail,
    });
    return updated;
  }

  const condition = parseProductConditionInput(input.condition, "Baru");
  const created: ProductRecord = {
    id: crypto.randomUUID(),
    sku,
    barcode: String(input.barcode ?? "").trim(),
    name,
    category_id: categoryId,
    brand: String(input.brand ?? "").trim(),
    model: String(input.model ?? "").trim(),
    condition,
    specifications: String(input.specifications ?? ""),
    unit_id: unitId,
    minimum_stock: minStock,
    storage_location: String(input.storage_location ?? "").trim(),
    track_serial_number: Boolean(input.track_serial_number ?? workbook.config.default_track_serial),
    warranty_period: String(input.warranty_period ?? "").trim(),
    image_url: String(input.image_url ?? ""),
    description: String(input.description ?? "").trim(),
    status: input.status === "Inactive" ? "Inactive" : "Active",
    created_at: now,
    updated_at: now,
    deleted_at: "",
  };
  workbook.products.unshift(created);
  appendAuditLog(workbook, {
    action: "PRODUCT_CREATE",
    entity_type: "PRODUCT",
    entity_id: created.id,
    summary: `Menambahkan barang baru ${created.sku} - ${created.name} (${created.condition})`,
    actor_email: actorEmail,
  });
  return created;
}

export interface IncomingItemInput {
  product_id: string;
  quantity: number;
  unit_cost?: number;
  serial_numbers?: string[];
  notes?: string;
}

export function createIncomingTransaction(
  workbook: WorkbookData,
  input: {
    transaction_date: string;
    supplier_name?: string;
    reference_number?: string;
    notes?: string;
    items: IncomingItemInput[];
  },
  actorEmail: string
): { header: StockInRecord; items: StockInItemRecord[] } {
  const now = new Date().toISOString();
  const txDate = (input.transaction_date || now.slice(0, 10)).slice(0, 10);
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new DomainError("Minimal 1 barang harus ditambahkan ke transaksi barang masuk.");
  }

  const balanceMap = computeStockBalanceMap(workbook.stock_movements);
  const activeSerialSet = new Set(
    workbook.product_serials
      .filter((s) => s.status === "IN_STOCK")
      .map((s) => s.serial_number.toLowerCase())
  );
  const batchSerialSet = new Set<string>();

  const txId = crypto.randomUUID();
  const txNumber = nextSequentialNumber(
    workbook.config.prefix_in || "IN",
    workbook.stock_in.map((t) => t.transaction_number),
    txDate
  );

  const newItems: StockInItemRecord[] = [];
  const newSerials: ProductSerialRecord[] = [];
  const newMovements: StockMovementRecord[] = [];

  for (const item of input.items) {
    const product = workbook.products.find((p) => p.id === item.product_id && !p.deleted_at);
    if (!product) throw new DomainError("Barang tidak ditemukan.", 404);
    if (product.status !== "Active") {
      throw new DomainError(`Barang "${product.name}" tidak aktif.`);
    }

    const qty = Number(item.quantity);
    if (!Number.isInteger(qty) || qty <= 0) {
      throw new DomainError(`Jumlah untuk "${product.name}" harus bilangan bulat lebih dari 0.`);
    }

    const serials = parseSerialList(item.serial_numbers);
    if (product.track_serial_number) {
      if (serials.length !== qty) {
        throw new DomainError(
          `Barang "${product.name}" memerlukan ${qty} nomor seri unik (saat ini terisi ${serials.length}).`
        );
      }
      for (const sn of serials) {
        const key = sn.toLowerCase();
        if (activeSerialSet.has(key) || batchSerialSet.has(key)) {
          throw new DomainError(
            `Nomor seri "${sn}" sudah terdaftar aktif di stok workspace ini.`
          );
        }
        batchSerialSet.add(key);
        newSerials.push({
          id: crypto.randomUUID(),
          product_id: product.id,
          serial_number: sn,
          status: "IN_STOCK",
          stock_in_id: txId,
          stock_out_id: "",
          notes: item.notes ?? "",
          created_at: now,
          updated_at: now,
        });
      }
    }

    const prevBal = balanceMap.get(product.id) ?? 0;
    const nextBal = prevBal + qty;
    balanceMap.set(product.id, nextBal);

    newItems.push({
      id: crypto.randomUUID(),
      stock_in_id: txId,
      product_id: product.id,
      quantity: qty,
      unit_cost: Number(item.unit_cost ?? 0) || 0,
      serial_numbers: JSON.stringify(serials),
      notes: String(item.notes ?? "").trim(),
    });

    newMovements.push({
      id: crypto.randomUUID(),
      product_id: product.id,
      reference_type: "STOCK_IN",
      reference_id: txId,
      reference_number: txNumber,
      movement_type: "IN",
      quantity_in: qty,
      quantity_out: 0,
      balance_after: nextBal,
      transaction_date: txDate,
      notes: input.supplier_name
        ? `Barang masuk dari ${input.supplier_name}`
        : "Transaksi barang masuk",
      created_at: now,
      created_by: actorEmail,
    });
  }

  const header: StockInRecord = {
    id: txId,
    transaction_number: txNumber,
    transaction_date: txDate,
    supplier_name: String(input.supplier_name ?? "").trim(),
    reference_number: String(input.reference_number ?? "").trim(),
    notes: String(input.notes ?? "").trim(),
    status: "POSTED",
    reversed_by: "",
    reversed_at: "",
    created_by: actorEmail,
    created_at: now,
  };

  workbook.stock_in.unshift(header);
  workbook.stock_in_items.push(...newItems);
  workbook.product_serials.push(...newSerials);
  workbook.stock_movements.push(...newMovements);

  appendAuditLog(workbook, {
    action: "STOCK_IN_CREATE",
    entity_type: "STOCK_IN",
    entity_id: txId,
    summary: `Mencatat barang masuk ${txNumber} (${newItems.length} item)`,
    actor_email: actorEmail,
  });

  return { header, items: newItems };
}

export interface OutgoingItemInput {
  product_id: string;
  quantity: number;
  serial_numbers?: string[];
  notes?: string;
}

export function createOutgoingTransaction(
  workbook: WorkbookData,
  input: {
    transaction_date: string;
    outgoing_type: OutgoingType;
    recipient?: string;
    reference_number?: string;
    notes?: string;
    items: OutgoingItemInput[];
  },
  actorEmail: string
): { header: StockOutRecord; items: StockOutItemRecord[] } {
  const now = new Date().toISOString();
  const txDate = (input.transaction_date || now.slice(0, 10)).slice(0, 10);
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new DomainError("Minimal 1 barang harus ditambahkan ke transaksi barang keluar.");
  }

  const balanceMap = computeStockBalanceMap(workbook.stock_movements);
  const txId = crypto.randomUUID();
  const txNumber = nextSequentialNumber(
    workbook.config.prefix_out || "OUT",
    workbook.stock_out.map((t) => t.transaction_number),
    txDate
  );

  const newItems: StockOutItemRecord[] = [];
  const newMovements: StockMovementRecord[] = [];
  const serialUpdates: Array<{ serialObj: ProductSerialRecord }> = [];
  const usedSerialIds = new Set<string>();

  for (const item of input.items) {
    const product = workbook.products.find((p) => p.id === item.product_id && !p.deleted_at);
    if (!product) throw new DomainError("Barang tidak ditemukan.", 404);
    if (product.status !== "Active") {
      throw new DomainError(`Barang "${product.name}" tidak aktif.`);
    }

    const qty = Number(item.quantity);
    if (!Number.isInteger(qty) || qty <= 0) {
      throw new DomainError(`Jumlah keluar untuk "${product.name}" harus lebih dari 0.`);
    }

    const available = balanceMap.get(product.id) ?? 0;
    if (!workbook.config.allow_negative_stock && available < qty) {
      throw new DomainError(
        `Stok "${product.name}" tidak mencukupi. Tersedia: ${available}, diminta: ${qty}.`
      );
    }

    const serials = parseSerialList(item.serial_numbers);
    if (product.track_serial_number) {
      if (serials.length !== qty) {
        throw new DomainError(
          `Barang "${product.name}" memerlukan pemilihan ${qty} nomor seri yang tersedia.`
        );
      }
      for (const sn of serials) {
        const serialObj = workbook.product_serials.find(
          (s) =>
            s.product_id === product.id &&
            s.serial_number.toLowerCase() === sn.toLowerCase() &&
            s.status === "IN_STOCK" &&
            !usedSerialIds.has(s.id)
        );
        if (!serialObj) {
          throw new DomainError(
            `Nomor seri "${sn}" untuk "${product.name}" tidak ditemukan atau sudah keluar.`
          );
        }
        usedSerialIds.add(serialObj.id);
        serialUpdates.push({ serialObj });
      }
    }

    const nextBal = available - qty;
    balanceMap.set(product.id, nextBal);

    newItems.push({
      id: crypto.randomUUID(),
      stock_out_id: txId,
      product_id: product.id,
      quantity: qty,
      serial_numbers: JSON.stringify(serials),
      notes: String(item.notes ?? "").trim(),
    });

    newMovements.push({
      id: crypto.randomUUID(),
      product_id: product.id,
      reference_type: "STOCK_OUT",
      reference_id: txId,
      reference_number: txNumber,
      movement_type: "OUT",
      quantity_in: 0,
      quantity_out: qty,
      balance_after: nextBal,
      transaction_date: txDate,
      notes: `${input.outgoing_type}${input.recipient ? ` - ${input.recipient}` : ""}`,
      created_at: now,
      created_by: actorEmail,
    });
  }

  for (const { serialObj } of serialUpdates) {
    serialObj.status = "SOLD_OR_ISSUED";
    serialObj.stock_out_id = txId;
    serialObj.updated_at = now;
  }

  const header: StockOutRecord = {
    id: txId,
    transaction_number: txNumber,
    transaction_date: txDate,
    outgoing_type: input.outgoing_type || "Penjualan",
    recipient: String(input.recipient ?? "").trim(),
    reference_number: String(input.reference_number ?? "").trim(),
    notes: String(input.notes ?? "").trim(),
    status: "POSTED",
    reversed_by: "",
    reversed_at: "",
    created_by: actorEmail,
    created_at: now,
  };

  workbook.stock_out.unshift(header);
  workbook.stock_out_items.push(...newItems);
  workbook.stock_movements.push(...newMovements);

  appendAuditLog(workbook, {
    action: "STOCK_OUT_CREATE",
    entity_type: "STOCK_OUT",
    entity_id: txId,
    summary: `Mencatat barang keluar ${txNumber} (${header.outgoing_type}, ${newItems.length} item)`,
    actor_email: actorEmail,
  });

  return { header, items: newItems };
}

export function reverseTransaction(
  workbook: WorkbookData,
  type: "IN" | "OUT",
  transactionId: string,
  reason: string,
  actorEmail: string
): void {
  const now = new Date().toISOString();
  const balanceMap = computeStockBalanceMap(workbook.stock_movements);

  if (type === "IN") {
    const header = workbook.stock_in.find((t) => t.id === transactionId);
    if (!header) throw new DomainError("Transaksi barang masuk tidak ditemukan.", 404);
    if (header.status === "REVERSED") {
      throw new DomainError("Transaksi ini sudah dibatalkan (reversal) sebelumnya.");
    }

    const items = workbook.stock_in_items.filter((i) => i.stock_in_id === transactionId);
    for (const item of items) {
      const current = balanceMap.get(item.product_id) ?? 0;
      if (!workbook.config.allow_negative_stock && current < item.quantity) {
        const prod = workbook.products.find((p) => p.id === item.product_id);
        throw new DomainError(
          `Tidak dapat membatalkan transaksi karena stok "${prod?.name ?? item.product_id}" saat ini (${current}) lebih kecil dari jumlah masuk (${item.quantity}).`
        );
      }

      // Check serials from this IN haven't already been sold/issued
      const serials = parseSerialList(item.serial_numbers);
      for (const sn of serials) {
        const serialRec = workbook.product_serials.find(
          (s) =>
            s.product_id === item.product_id &&
            s.stock_in_id === transactionId &&
            s.serial_number === sn
        );
        if (serialRec && serialRec.status === "SOLD_OR_ISSUED") {
          throw new DomainError(
            `Nomor seri "${sn}" sudah keluar pada transaksi lain dan tidak bisa dibatalkan.`
          );
        }
      }
    }

    for (const item of items) {
      const current = balanceMap.get(item.product_id) ?? 0;
      const nextBal = current - item.quantity;
      balanceMap.set(item.product_id, nextBal);

      workbook.stock_movements.push({
        id: crypto.randomUUID(),
        product_id: item.product_id,
        reference_type: "REVERSAL",
        reference_id: header.id,
        reference_number: `REV-${header.transaction_number}`,
        movement_type: "REVERSAL",
        quantity_in: 0,
        quantity_out: item.quantity,
        balance_after: nextBal,
        transaction_date: now.slice(0, 10),
        notes: reason || `Pembatalan ${header.transaction_number}`,
        created_at: now,
        created_by: actorEmail,
      });

      const serials = parseSerialList(item.serial_numbers);
      for (const sn of serials) {
        const serialRec = workbook.product_serials.find(
          (s) =>
            s.product_id === item.product_id &&
            s.stock_in_id === transactionId &&
            s.serial_number === sn
        );
        if (serialRec) {
          serialRec.status = "RETURNED";
          serialRec.notes = `Dibatalkan via ${header.transaction_number}`;
          serialRec.updated_at = now;
        }
      }
    }

    header.status = "REVERSED";
    header.reversed_by = actorEmail;
    header.reversed_at = now;

    appendAuditLog(workbook, {
      action: "STOCK_IN_REVERSAL",
      entity_type: "STOCK_IN",
      entity_id: header.id,
      summary: `Membatalkan transaksi masuk ${header.transaction_number} via reversal`,
      actor_email: actorEmail,
    });
    return;
  }

  // OUT Reversal
  const header = workbook.stock_out.find((t) => t.id === transactionId);
  if (!header) throw new DomainError("Transaksi barang keluar tidak ditemukan.", 404);
  if (header.status === "REVERSED") {
    throw new DomainError("Transaksi ini sudah dibatalkan (reversal) sebelumnya.");
  }

  const items = workbook.stock_out_items.filter((i) => i.stock_out_id === transactionId);
  for (const item of items) {
    const current = balanceMap.get(item.product_id) ?? 0;
    const nextBal = current + item.quantity;
    balanceMap.set(item.product_id, nextBal);

    workbook.stock_movements.push({
      id: crypto.randomUUID(),
      product_id: item.product_id,
      reference_type: "REVERSAL",
      reference_id: header.id,
      reference_number: `REV-${header.transaction_number}`,
      movement_type: "REVERSAL",
      quantity_in: item.quantity,
      quantity_out: 0,
      balance_after: nextBal,
      transaction_date: now.slice(0, 10),
      notes: reason || `Pembatalan ${header.transaction_number}`,
      created_at: now,
      created_by: actorEmail,
    });

    const serials = parseSerialList(item.serial_numbers);
    for (const sn of serials) {
      const serialRec = workbook.product_serials.find(
        (s) =>
          s.product_id === item.product_id &&
          s.stock_out_id === transactionId &&
          s.serial_number === sn
      );
      if (serialRec) {
        serialRec.status = "IN_STOCK";
        serialRec.stock_out_id = "";
        serialRec.updated_at = now;
      }
    }
  }

  header.status = "REVERSED";
  header.reversed_by = actorEmail;
  header.reversed_at = now;

  appendAuditLog(workbook, {
    action: "STOCK_OUT_REVERSAL",
    entity_type: "STOCK_OUT",
    entity_id: header.id,
    summary: `Membatalkan transaksi keluar ${header.transaction_number} via reversal`,
    actor_email: actorEmail,
  });
}

export function createOpnameSession(
  workbook: WorkbookData,
  input: {
    opname_name: string;
    opname_date: string;
    scope_type: "ALL" | "CATEGORIES";
    scope_category_ids?: string[];
    notes?: string;
  },
  actorEmail: string
): { opname: StockOpnameRecord; items: StockOpnameItemRecord[] } {
  const now = new Date().toISOString();
  const opnameDate = (input.opname_date || now.slice(0, 10)).slice(0, 10);
  const name = String(input.opname_name ?? "").trim();
  if (!name) throw new DomainError("Nama sesi stok opname wajib diisi.");

  const scopeType = input.scope_type === "CATEGORIES" ? "CATEGORIES" : "ALL";
  const categoryIds = Array.isArray(input.scope_category_ids) ? input.scope_category_ids : [];
  if (scopeType === "CATEGORIES" && categoryIds.length === 0) {
    throw new DomainError("Pilih minimal 1 kategori untuk cakupan opname kategori.");
  }

  const targetProducts = workbook.products.filter((p) => {
    if (p.deleted_at || p.status !== "Active") return false;
    if (scopeType === "CATEGORIES") return categoryIds.includes(p.category_id);
    return true;
  });

  if (targetProducts.length === 0) {
    throw new DomainError("Tidak ada barang aktif dalam cakupan stok opname yang dipilih.");
  }

  const balanceMap = computeStockBalanceMap(workbook.stock_movements);
  const opnameId = crypto.randomUUID();
  const opnameNumber = nextSequentialNumber(
    workbook.config.prefix_opname || "OPN",
    workbook.stock_opname.map((o) => o.opname_number),
    opnameDate
  );

  const opname: StockOpnameRecord = {
    id: opnameId,
    opname_number: opnameNumber,
    opname_name: name,
    opname_date: opnameDate,
    scope_type: scopeType,
    scope_category_ids: JSON.stringify(categoryIds),
    status: "Draft",
    notes: String(input.notes ?? "").trim(),
    snapshot_at: now,
    finalized_at: "",
    created_by: actorEmail,
    created_at: now,
    updated_at: now,
  };

  const items: StockOpnameItemRecord[] = targetProducts.map((p) => {
    const sysQty = balanceMap.get(p.id) ?? 0;
    const inStockSerials = p.track_serial_number
      ? workbook.product_serials
          .filter((s) => s.product_id === p.id && s.status === "IN_STOCK")
          .map((s) => s.serial_number)
      : [];
    return {
      id: crypto.randomUUID(),
      opname_id: opnameId,
      product_id: p.id,
      system_quantity: sysQty,
      physical_quantity: sysQty,
      difference: 0,
      counted_serials: JSON.stringify(inStockSerials),
      notes: "",
    };
  });

  workbook.stock_opname.unshift(opname);
  workbook.stock_opname_items.push(...items);

  appendAuditLog(workbook, {
    action: "OPNAME_CREATE",
    entity_type: "STOCK_OPNAME",
    entity_id: opnameId,
    summary: `Membuat sesi stok opname ${opnameNumber} (${items.length} barang)`,
    actor_email: actorEmail,
  });

  return { opname, items };
}

export function updateOpnameDraft(
  workbook: WorkbookData,
  opnameId: string,
  updates: {
    opname_name?: string;
    notes?: string;
    status?: "Draft" | "In Progress" | "Cancelled";
    items?: Array<{
      product_id: string;
      physical_quantity: number;
      counted_serials?: string[];
      notes?: string;
    }>;
  },
  actorEmail: string
): StockOpnameRecord {
  const opname = workbook.stock_opname.find((o) => o.id === opnameId);
  if (!opname) throw new DomainError("Sesi stok opname tidak ditemukan.", 404);
  if (opname.status === "Finalized") {
    throw new DomainError("Sesi stok opname yang sudah difinalisasi tidak dapat diubah.");
  }
  if (opname.status === "Cancelled") {
    throw new DomainError("Sesi stok opname yang dibatalkan tidak dapat diubah.");
  }

  const now = new Date().toISOString();
  if (updates.opname_name) opname.opname_name = updates.opname_name.trim();
  if (updates.notes !== undefined) opname.notes = updates.notes.trim();
  if (updates.status && ["Draft", "In Progress", "Cancelled"].includes(updates.status)) {
    opname.status = updates.status;
  } else if (opname.status === "Draft") {
    opname.status = "In Progress";
  }

  if (Array.isArray(updates.items)) {
    for (const itemUpdate of updates.items) {
      const target = workbook.stock_opname_items.find(
        (i) => i.opname_id === opnameId && i.product_id === itemUpdate.product_id
      );
      if (!target) continue;
      const phys = Number(itemUpdate.physical_quantity);
      if (!Number.isInteger(phys) || phys < 0) {
        throw new DomainError("Jumlah fisik tidak boleh kurang dari 0.");
      }
      target.physical_quantity = phys;
      target.difference = phys - target.system_quantity;
      if (itemUpdate.counted_serials !== undefined) {
        target.counted_serials = JSON.stringify(parseSerialList(itemUpdate.counted_serials));
      }
      if (itemUpdate.notes !== undefined) {
        target.notes = itemUpdate.notes.trim();
      }
    }
  }

  opname.updated_at = now;
  appendAuditLog(workbook, {
    action: "OPNAME_UPDATE",
    entity_type: "STOCK_OPNAME",
    entity_id: opnameId,
    summary: `Memperbarui draft stok opname ${opname.opname_number} (${opname.status})`,
    actor_email: actorEmail,
  });

  return opname;
}

export function finalizeOpnameSession(
  workbook: WorkbookData,
  opnameId: string,
  actorEmail: string
): { opname: StockOpnameRecord; adjustmentsCount: number } {
  const opname = workbook.stock_opname.find((o) => o.id === opnameId);
  if (!opname) throw new DomainError("Sesi stok opname tidak ditemukan.", 404);
  if (opname.status === "Finalized") {
    throw new DomainError("Sesi stok opname sudah difinalisasi sebelumnya.");
  }
  if (opname.status === "Cancelled") {
    throw new DomainError("Sesi stok opname yang dibatalkan tidak dapat difinalisasi.");
  }

  const now = new Date().toISOString();
  const items = workbook.stock_opname_items.filter((i) => i.opname_id === opnameId);
  const balanceMap = computeStockBalanceMap(workbook.stock_movements);
  const snapshotTime = new Date(opname.snapshot_at).getTime();

  let adjustmentsCount = 0;

  for (const item of items) {
    // Preserve snapshot difference, AND account for any movements committed after snapshot_at
    const discrepancy = item.physical_quantity - item.system_quantity;

    // Post-snapshot delta from movements created after snapshot_at
    let postSnapshotDelta = 0;
    for (const m of workbook.stock_movements) {
      if (m.product_id === item.product_id && new Date(m.created_at).getTime() > snapshotTime) {
        postSnapshotDelta += Number(m.quantity_in || 0) - Number(m.quantity_out || 0);
      }
    }

    // Target real stock = physical_quantity + postSnapshotDelta
    // Current live stock = system_quantity + postSnapshotDelta
    // Needed adjustment = target real stock - current live stock = discrepancy
    const currentLiveStock = balanceMap.get(item.product_id) ?? 0;

    if (discrepancy !== 0) {
      adjustmentsCount++;
      const nextBalance = currentLiveStock + discrepancy;
      if (!workbook.config.allow_negative_stock && nextBalance < 0) {
        const prod = workbook.products.find((p) => p.id === item.product_id);
        throw new DomainError(
          `Penyesuaian opname menyebabkan stok "${prod?.name ?? item.product_id}" negatif (${nextBalance}).`
        );
      }
      balanceMap.set(item.product_id, nextBalance);

      const adjNumber = nextSequentialNumber(
        "ADJ",
        workbook.stock_adjustments.map((a) => a.adjustment_number),
        now.slice(0, 10)
      );

      workbook.stock_adjustments.unshift({
        id: crypto.randomUUID(),
        adjustment_number: adjNumber,
        reference_type: "OPNAME",
        reference_id: opname.id,
        product_id: item.product_id,
        system_quantity: currentLiveStock,
        adjusted_quantity: nextBalance,
        difference: discrepancy,
        reason: item.notes || `Penyesuaian hasil ${opname.opname_number}`,
        created_by: actorEmail,
        created_at: now,
      });

      workbook.stock_movements.push({
        id: crypto.randomUUID(),
        product_id: item.product_id,
        reference_type: "OPNAME",
        reference_id: opname.id,
        reference_number: opname.opname_number,
        movement_type: "OPNAME_ADJUSTMENT",
        quantity_in: discrepancy > 0 ? discrepancy : 0,
        quantity_out: discrepancy < 0 ? Math.abs(discrepancy) : 0,
        balance_after: nextBalance,
        transaction_date: opname.opname_date,
        notes:
          postSnapshotDelta !== 0
            ? `Penyesuaian opname (${discrepancy >= 0 ? "+" : ""}${discrepancy}), menjaga mutasi pasca-snapshot (${postSnapshotDelta})`
            : `Penyesuaian hasil stok opname ${opname.opname_name}`,
        created_at: now,
        created_by: actorEmail,
      });
    }

    // Reconcile serial numbers if product tracks serials
    const product = workbook.products.find((p) => p.id === item.product_id);
    if (product?.track_serial_number) {
      const counted = parseSerialList(item.counted_serials);
      const countedSet = new Set(counted.map((s) => s.toLowerCase()));
      // Mark previously IN_STOCK serials missing from counted list as SOLD_OR_ISSUED (missing during opname)
      for (const serialRec of workbook.product_serials) {
        if (
          serialRec.product_id === product.id &&
          serialRec.status === "IN_STOCK" &&
          !countedSet.has(serialRec.serial_number.toLowerCase())
        ) {
          serialRec.status = "SOLD_OR_ISSUED";
          serialRec.notes = `Tidak ditemukan pada ${opname.opname_number}`;
          serialRec.updated_at = now;
        }
      }
      // Add newly found serials if any
      const existingActive = new Set(
        workbook.product_serials
          .filter((s) => s.status === "IN_STOCK")
          .map((s) => s.serial_number.toLowerCase())
      );
      for (const sn of counted) {
        if (!existingActive.has(sn.toLowerCase())) {
          workbook.product_serials.push({
            id: crypto.randomUUID(),
            product_id: product.id,
            serial_number: sn,
            status: "IN_STOCK",
            stock_in_id: opname.id,
            stock_out_id: "",
            notes: `Ditemukan saat ${opname.opname_number}`,
            created_at: now,
            updated_at: now,
          });
          existingActive.add(sn.toLowerCase());
        }
      }
    }
  }

  opname.status = "Finalized";
  opname.finalized_at = now;
  opname.updated_at = now;

  appendAuditLog(workbook, {
    action: "OPNAME_FINALIZE",
    entity_type: "STOCK_OPNAME",
    entity_id: opname.id,
    summary: `Memfinalisasi stok opname ${opname.opname_number} (${adjustmentsCount} penyesuaian stok)`,
    actor_email: actorEmail,
  });

  return { opname, adjustmentsCount };
}

export function buildJsonBackup(workbook: WorkbookData): JsonBackupPayload {
  return {
    app: "Computer Store Inventory",
    schema_version: workbook.config.schema_version || SCHEMA_VERSION,
    backup_at: new Date().toISOString(),
    workspace: {
      owner_email: workbook.config.owner_email,
      owner_sub: workbook.config.owner_sub,
      store_name: workbook.config.store_name,
    },
    data: {
      config: workbook.config,
      categories: workbook.categories,
      units: workbook.units,
      products: workbook.products,
      product_serials: workbook.product_serials,
      stock_in: workbook.stock_in,
      stock_in_items: workbook.stock_in_items,
      stock_out: workbook.stock_out,
      stock_out_items: workbook.stock_out_items,
      stock_opname: workbook.stock_opname,
      stock_opname_items: workbook.stock_opname_items,
      stock_adjustments: workbook.stock_adjustments,
      stock_movements: workbook.stock_movements,
    },
  };
}

export interface BackupValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  ownerMatch: boolean;
  backupOwnerEmail: string;
  schemaVersion: string;
  backupAt: string;
  counts: {
    categories: number;
    units: number;
    products: number;
    product_serials: number;
    stock_in: number;
    stock_out: number;
    stock_opname: number;
    stock_adjustments: number;
    stock_movements: number;
  };
}

export function validateBackupPayload(
  raw: unknown,
  currentOwnerEmail: string
): BackupValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!raw || typeof raw !== "object") {
    return {
      valid: false,
      errors: ["File backup bukan objek JSON yang valid."],
      warnings: [],
      ownerMatch: false,
      backupOwnerEmail: "",
      schemaVersion: "",
      backupAt: "",
      counts: {
        categories: 0,
        units: 0,
        products: 0,
        product_serials: 0,
        stock_in: 0,
        stock_out: 0,
        stock_opname: 0,
        stock_adjustments: 0,
        stock_movements: 0,
      },
    };
  }

  const obj = raw as Partial<JsonBackupPayload>;
  if (obj.app !== "Computer Store Inventory") {
    errors.push('Properti "app" tidak cocok dengan format backup aplikasi ini.');
  }
  if (!obj.schema_version || obj.schema_version !== SCHEMA_VERSION) {
    errors.push(
      `Versi skema backup (${obj.schema_version ?? "kosong"}) tidak kompatibel dengan versi ${SCHEMA_VERSION}.`
    );
  }
  if (!obj.data || typeof obj.data !== "object") {
    errors.push('Properti "data" tidak ditemukan pada file backup.');
  }

  const data = obj.data ?? ({} as JsonBackupPayload["data"]);
  const requiredArrays = [
    "categories",
    "units",
    "products",
    "product_serials",
    "stock_in",
    "stock_in_items",
    "stock_out",
    "stock_out_items",
    "stock_opname",
    "stock_opname_items",
    "stock_adjustments",
    "stock_movements",
  ] as const;

  for (const key of requiredArrays) {
    if (!Array.isArray(data[key])) {
      errors.push(`Koleksi data "${key}" tidak valid atau hilang.`);
    }
  }

  const backupOwnerEmail = obj.workspace?.owner_email ?? "";
  const ownerMatch =
    Boolean(backupOwnerEmail) &&
    backupOwnerEmail.toLowerCase() === currentOwnerEmail.toLowerCase();

  if (backupOwnerEmail && !ownerMatch) {
    warnings.push(
      `Backup ini dibuat oleh pemilik/sumber berbeda (${backupOwnerEmail}). Pastikan Anda benar-benar ingin memulihkan data ke toko ini (${currentOwnerEmail}).`
    );
  }

  if (Array.isArray(data.products) && Array.isArray(data.categories) && Array.isArray(data.units)) {
    const catIds = new Set(data.categories.map((c) => c.id));
    const unitIds = new Set(data.units.map((u) => u.id));
    const skuSeen = new Set<string>();

    for (const p of data.products) {
      if (!p.id || !p.sku || !p.name) {
        errors.push(`Data barang tidak lengkap pada ID "${p.id ?? "?"}".`);
        break;
      }
      if (!p.deleted_at) {
        const lowSku = p.sku.toLowerCase();
        if (skuSeen.has(lowSku)) {
          errors.push(`Ditemukan SKU duplikat di file backup: "${p.sku}".`);
          break;
        }
        skuSeen.add(lowSku);
      }
      if (!catIds.has(p.category_id)) {
        warnings.push(`Barang "${p.name}" merujuk kategori yang tidak ada (${p.category_id}).`);
      }
      if (!unitIds.has(p.unit_id)) {
        warnings.push(`Barang "${p.name}" merujuk satuan yang tidak ada (${p.unit_id}).`);
      }
    }
  }

  if (Array.isArray(data.product_serials)) {
    const activeSn = new Set<string>();
    for (const s of data.product_serials) {
      if (s.status === "IN_STOCK") {
        const key = s.serial_number.toLowerCase();
        if (activeSn.has(key)) {
          errors.push(`Nomor seri aktif duplikat ditemukan di backup: "${s.serial_number}".`);
          break;
        }
        activeSn.add(key);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    ownerMatch,
    backupOwnerEmail,
    schemaVersion: obj.schema_version ?? "",
    backupAt: obj.backup_at ?? "",
    counts: {
      categories: Array.isArray(data.categories) ? data.categories.length : 0,
      units: Array.isArray(data.units) ? data.units.length : 0,
      products: Array.isArray(data.products) ? data.products.length : 0,
      product_serials: Array.isArray(data.product_serials) ? data.product_serials.length : 0,
      stock_in: Array.isArray(data.stock_in) ? data.stock_in.length : 0,
      stock_out: Array.isArray(data.stock_out) ? data.stock_out.length : 0,
      stock_opname: Array.isArray(data.stock_opname) ? data.stock_opname.length : 0,
      stock_adjustments: Array.isArray(data.stock_adjustments) ? data.stock_adjustments.length : 0,
      stock_movements: Array.isArray(data.stock_movements) ? data.stock_movements.length : 0,
    },
  };
}

export function applyBackupRestore(
  currentWorkbook: WorkbookData,
  backupPayload: JsonBackupPayload,
  options: { allowCrossAccountImport?: boolean; fileName?: string },
  actorEmail: string,
  actorSub: string
): { restoredWorkbook: WorkbookData; preRestoreBackup: JsonBackupPayload } {
  const validation = validateBackupPayload(backupPayload, currentWorkbook.config.owner_email);
  if (!validation.valid) {
    throw new DomainError(validation.errors.join(" "));
  }
  if (!validation.ownerMatch && !options.allowCrossAccountImport) {
    throw new DomainError(
      "Backup berasal dari pemilik/sumber yang berbeda. Centang konfirmasi impor dari sumber berbeda untuk melanjutkan."
    );
  }

  // BR-014: Create automatic pre-restore backup before replacing data
  const preRestoreBackup = buildJsonBackup(currentWorkbook);
  const now = new Date().toISOString();
  const baseFresh = createInitialWorkbook({
    ownerEmail: actorEmail,
    ownerSub: actorSub,
    storeName: backupPayload.data.config?.store_name || currentWorkbook.config.store_name,
  });

  const restoredWorkbook: WorkbookData = {
    config: {
      ...baseFresh.config,
      ...(backupPayload.data.config ?? {}),
      owner_email: actorEmail,
      owner_sub: actorSub,
      schema_version: SCHEMA_VERSION,
      updated_at: now,
    },
    categories: backupPayload.data.categories,
    units: backupPayload.data.units,
    products: backupPayload.data.products.map((p) => ({
      ...p,
      condition: normalizeProductCondition(p.condition),
    })),
    product_serials: backupPayload.data.product_serials,
    stock_in: backupPayload.data.stock_in,
    stock_in_items: backupPayload.data.stock_in_items,
    stock_out: backupPayload.data.stock_out,
    stock_out_items: backupPayload.data.stock_out_items,
    stock_opname: backupPayload.data.stock_opname,
    stock_opname_items: backupPayload.data.stock_opname_items,
    stock_adjustments: backupPayload.data.stock_adjustments,
    stock_movements: backupPayload.data.stock_movements,
    audit_logs: [
      {
        id: crypto.randomUUID(),
        action: "WORKSPACE_RESTORE",
        entity_type: "BACKUP",
        entity_id: options.fileName || "backup.json",
        summary: `Restore database berhasil (${validation.counts.products} barang, ${validation.counts.stock_movements} mutasi stok).`,
        actor_email: actorEmail,
        created_at: now,
      },
      ...currentWorkbook.audit_logs.slice(0, 100),
    ],
    backup_logs: [
      {
        id: crypto.randomUUID(),
        event_type: "RESTORE_JSON",
        file_name: options.fileName || "backup.json",
        record_summary: `${validation.counts.products} barang, ${validation.counts.stock_movements} mutasi`,
        status: "SUCCESS",
        actor_email: actorEmail,
        created_at: now,
      },
      {
        id: crypto.randomUUID(),
        event_type: "PRE_RESTORE_BACKUP",
        file_name: `pre-restore-${now.slice(0, 19).replace(/[:T]/g, "-")}.json`,
        record_summary: `${currentWorkbook.products.length} barang sebelum restore`,
        status: "SUCCESS",
        actor_email: actorEmail,
        created_at: now,
      },
      ...currentWorkbook.backup_logs.slice(0, 100),
    ],
  };

  return { restoredWorkbook, preRestoreBackup };
}
