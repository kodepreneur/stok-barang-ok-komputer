import { Hono } from "hono";
import { cors } from "hono/cors";
import { attachDatabasePool } from "@neon/functions";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
});
attachDatabasePool(pool);

let cachedJwks: ReturnType<typeof createRemoteJWKSet> | null = null;
function getJwks() {
  if (!cachedJwks) {
    const jwksUrl = process.env.NEON_AUTH_JWKS_URL;
    if (!jwksUrl) throw new Error("NEON_AUTH_JWKS_URL not configured");
    cachedJwks = createRemoteJWKSet(new URL(jwksUrl));
  }
  return cachedJwks;
}

function getIssuer(): string {
  const baseUrl = process.env.NEON_AUTH_BASE_URL;
  if (!baseUrl) throw new Error("NEON_AUTH_BASE_URL not configured");
  return new URL(baseUrl).origin;
}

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

function resolveDateRange(
  period: string,
  startParam: string | null,
  endParam: string | null
): { startDate: string; endDate: string } {
  const now = new Date();
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const today = fmt(now);

  if (period === "today") return { startDate: today, endDate: today };
  if (period === "7d") {
    const d = new Date(now.getTime() - 6 * 86400000);
    return { startDate: fmt(d), endDate: today };
  }
  if (period === "last_month") {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
    return { startDate: fmt(start), endDate: fmt(end) };
  }
  if (period === "custom" && startParam && endParam) {
    return { startDate: startParam.slice(0, 10), endDate: endParam.slice(0, 10) };
  }
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return { startDate: fmt(start), endDate: today };
}

function getStockStatus(currentStock: number, minimumStock: number) {
  if (currentStock <= 0) return "Stok Habis";
  if (currentStock <= minimumStock) return "Stok Menipis";
  return "Stok Aman";
}

const app = new Hono<{ Variables: { authUserId: string } }>();

app.use(
  "*",
  cors({
    origin: "*",
    allowMethods: ["GET", "POST", "OPTIONS"],
    allowHeaders: ["Authorization", "Content-Type"],
  })
);

app.get("/health", async (c) => {
  const dbCheck = await pool.query("SELECT 1 AS ok").catch(() => null);
  return c.json({
    ok: Boolean(dbCheck),
    service: "neon-functions",
    slug: "inventory",
    branch: process.env.NEON_BRANCH || "unknown",
    branchId: process.env.NEON_BRANCH_ID || "unknown",
    postgresConnected: Boolean(dbCheck),
    storageModel: "relational_tables",
    timestamp: new Date().toISOString(),
  });
});

app.use("/api/*", async (c, next) => {
  const authHeader = c.req.header("authorization");
  if (!authHeader?.toLowerCase().startsWith("bearer ")) {
    return c.json({ error: "Unauthorized: Bearer token required" }, 401);
  }
  const token = authHeader.slice(7).trim();
  try {
    const { payload } = await jwtVerify(token, getJwks(), {
      issuer: getIssuer(),
    });
    if (!payload.sub) {
      return c.json({ error: "Unauthorized: Missing subject claim" }, 401);
    }
    c.set("authUserId", String(payload.sub));
    await next();
  } catch (err) {
    return c.json(
      {
        error: "Unauthorized: Invalid or expired Neon Auth JWT",
        detail: err instanceof Error ? err.message : undefined,
      },
      401
    );
  }
});

async function loadUserRelationalWorkspace(authUserId: string) {
  const userRes = await pool.query(
    "SELECT id, google_sub, email, name FROM users WHERE google_sub = $1 LIMIT 1",
    [authUserId]
  );
  const userRow = userRes.rows[0] as Record<string, unknown> | undefined;
  if (!userRow) return null;

  const userId = toStr(userRow.id);
  const todayStr = new Date().toISOString().slice(0, 10);
  const [
    integRes,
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
    pool.query(
      "SELECT * FROM user_integrations WHERE user_id = $1 ORDER BY created_at ASC LIMIT 1",
      [userId]
    ),
    pool.query("SELECT * FROM workspace_configs WHERE user_id = $1 LIMIT 1", [userId]),
    pool.query("SELECT id, name, status FROM categories WHERE user_id = $1", [userId]),
    pool.query("SELECT id, name, status FROM units WHERE user_id = $1", [userId]),
    pool.query("SELECT * FROM products WHERE user_id = $1 ORDER BY created_at DESC, id ASC", [
      userId,
    ]),
    pool.query(
      "SELECT product_id, status FROM product_serials WHERE user_id = $1",
      [userId]
    ),
    pool.query(
      "SELECT * FROM stock_movements WHERE user_id = $1 ORDER BY created_at ASC, id ASC",
      [userId]
    ),
    pool.query(
      "SELECT count(*)::int AS c FROM stock_in WHERE user_id = $1 AND status = 'POSTED' AND LEFT(transaction_date, 10) = $2",
      [userId, todayStr]
    ),
    pool.query(
      "SELECT count(*)::int AS c FROM stock_out WHERE user_id = $1 AND status = 'POSTED' AND LEFT(transaction_date, 10) = $2",
      [userId, todayStr]
    ),
    pool.query(
      "SELECT count(*)::int AS c FROM stock_opname WHERE user_id = $1 AND LEFT(opname_date, 10) = $2 AND status <> 'Cancelled'",
      [userId, todayStr]
    ),
  ]);

  const integrationRow = integRes.rows[0] as Record<string, unknown> | undefined;
  if (!integrationRow) return null;

  const cfgRow = cfgRes.rows[0] as Record<string, unknown> | undefined;

  const balanceMap = new Map<string, number>();
  const movements = movRes.rows.map((m) => {
    const productId = toStr(m.product_id);
    const qtyIn = toNum(m.quantity_in, 0);
    const qtyOut = toNum(m.quantity_out, 0);
    balanceMap.set(productId, (balanceMap.get(productId) ?? 0) + qtyIn - qtyOut);
    return {
      id: toStr(m.id),
      product_id: productId,
      reference_type: toStr(m.reference_type),
      reference_id: toStr(m.reference_id),
      reference_number: toStr(m.reference_number),
      movement_type: toStr(m.movement_type),
      quantity_in: qtyIn,
      quantity_out: qtyOut,
      balance_after: toNum(m.balance_after, 0),
      transaction_date: toStr(m.transaction_date),
      notes: toStr(m.notes),
      created_at: toStr(m.created_at),
      created_by: toStr(m.created_by),
    };
  });

  const categories = catRes.rows.map((c) => ({
    id: toStr(c.id),
    name: toStr(c.name),
    status: c.status === "Inactive" ? "Inactive" : "Active",
  }));
  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));
  const unitMap = new Map(unitRes.rows.map((u) => [toStr(u.id), toStr(u.name)]));

  const serialCountMap = new Map<string, number>();
  for (const s of serialRes.rows) {
    if (s.status === "IN_STOCK") {
      const pid = toStr(s.product_id);
      serialCountMap.set(pid, (serialCountMap.get(pid) ?? 0) + 1);
    }
  }

  const products = prodRes.rows.map((p) => {
    const id = toStr(p.id);
    const current_stock = balanceMap.get(id) ?? 0;
    const minimum_stock = toNum(p.minimum_stock, 0);
    return {
      id,
      sku: toStr(p.sku),
      barcode: toStr(p.barcode),
      name: toStr(p.name),
      category_id: toStr(p.category_id),
      brand: toStr(p.brand),
      model: toStr(p.model),
      specifications: toStr(p.specifications),
      unit_id: toStr(p.unit_id),
      minimum_stock,
      storage_location: toStr(p.storage_location),
      track_serial_number: toBool(p.track_serial_number, false),
      warranty_period: toStr(p.warranty_period),
      image_url: toStr(p.image_url),
      description: toStr(p.description),
      status: p.status === "Inactive" ? "Inactive" : "Active",
      created_at: toStr(p.created_at),
      updated_at: toStr(p.updated_at),
      deleted_at: toStr(p.deleted_at),
      current_stock,
      stock_status: getStockStatus(current_stock, minimum_stock),
      category_name: categoryMap.get(toStr(p.category_id)) ?? "Lainnya",
      unit_name: unitMap.get(toStr(p.unit_id)) ?? "Pcs",
      active_serial_count: serialCountMap.get(id) ?? 0,
    };
  });

  return {
    integration: {
      id: toStr(integrationRow.id),
      user_id: userId,
      provider: toStr(integrationRow.provider) || "neon_postgres",
      spreadsheet_id: toStr(integrationRow.spreadsheet_id),
      spreadsheet_name: toStr(integrationRow.spreadsheet_name),
      storage_mode: "neon_postgres" as const,
      last_synced_at: integrationRow.last_synced_at
        ? toStr(integrationRow.last_synced_at)
        : null,
    },
    storeName: toStr(cfgRow?.store_name, "Toko Komputer"),
    categories,
    products,
    movements,
    todayCounts: {
      stockInTxCount: toNum(todayInRes.rows[0]?.c, 0),
      stockOutTxCount: toNum(todayOutRes.rows[0]?.c, 0),
      opnameCount: toNum(todayOpnRes.rows[0]?.c, 0),
    },
  };
}

app.get("/api/dashboard", async (c) => {
  const authUserId = c.get("authUserId");
  const ws = await loadUserRelationalWorkspace(authUserId);
  if (!ws) {
    return c.json({ error: "Workspace belum diinisialisasi." }, 404);
  }

  const period = c.req.query("period") || "7d";
  const startParam = c.req.query("start") ?? null;
  const endParam = c.req.query("end") ?? null;
  const { startDate, endDate } = resolveDateRange(period, startParam, endParam);

  const allProducts = ws.products.filter((p) => !p.deleted_at);
  const activeProducts = allProducts.filter((p) => p.status === "Active");
  const totalUnits = activeProducts.reduce((sum, p) => sum + Math.max(0, p.current_stock), 0);
  const lowStockProducts = activeProducts.filter((p) => p.stock_status === "Stok Menipis");
  const outOfStockProducts = activeProducts.filter((p) => p.stock_status === "Stok Habis");

  const periodMovements = ws.movements.filter((m) => {
    const d = m.transaction_date.slice(0, 10);
    return d >= startDate && d <= endDate;
  });

  const totalInPeriod = periodMovements
    .filter((m) => m.movement_type === "IN")
    .reduce((acc, m) => acc + Number(m.quantity_in || 0), 0);

  const totalOutPeriod = periodMovements
    .filter((m) => m.movement_type === "OUT")
    .reduce((acc, m) => acc + Number(m.quantity_out || 0), 0);

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayMovements = ws.movements.filter(
    (m) => m.transaction_date.slice(0, 10) === todayStr
  );
  const todayInMovs = todayMovements.filter((m) => m.movement_type === "IN");
  const todayOutMovs = todayMovements.filter((m) => m.movement_type === "OUT");
  const todayInUnits = todayInMovs.reduce((acc, m) => acc + Number(m.quantity_in || 0), 0);
  const todayOutUnits = todayOutMovs.reduce((acc, m) => acc + Number(m.quantity_out || 0), 0);
  const todayInTxCount = Math.max(
    ws.todayCounts.stockInTxCount,
    new Set(todayInMovs.map((m) => m.reference_id).filter(Boolean)).size
  );
  const todayOutTxCount = Math.max(
    ws.todayCounts.stockOutTxCount,
    new Set(todayOutMovs.map((m) => m.reference_id).filter(Boolean)).size
  );

  const chartMap = new Map<string, { date: string; masuk: number; keluar: number }>();
  if (period === "7d") {
    const startMs = new Date(`${startDate}T00:00:00.000Z`).getTime();
    for (let i = 0; i < 7; i++) {
      const d = new Date(startMs + i * 86400000).toISOString().slice(0, 10);
      chartMap.set(d, { date: d, masuk: 0, keluar: 0 });
    }
  }
  for (const m of periodMovements) {
    const d = m.transaction_date.slice(0, 10);
    const curr = chartMap.get(d) ?? { date: d, masuk: 0, keluar: 0 };
    if (m.movement_type === "IN") curr.masuk += Number(m.quantity_in || 0);
    if (m.movement_type === "OUT") curr.keluar += Number(m.quantity_out || 0);
    chartMap.set(d, curr);
  }
  const chartSeries = Array.from(chartMap.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  const productMap = new Map(allProducts.map((p) => [p.id, p]));
  const recentActivities = [...ws.movements]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 10)
    .map((m) => ({
      ...m,
      product_name: productMap.get(m.product_id)?.name ?? "Barang",
      product_sku: productMap.get(m.product_id)?.sku ?? "-",
    }));

  const topStock = [...activeProducts]
    .sort((a, b) => b.current_stock - a.current_stock)
    .slice(0, 5);
  const lowestStock = [...activeProducts]
    .sort((a, b) => a.current_stock - b.current_stock)
    .slice(0, 5);

  return c.json({
    source: "neon-function",
    storageModel: "relational_tables",
    branch: process.env.NEON_BRANCH || "production",
    period,
    startDate,
    endDate,
    storeName: ws.storeName,
    integration: ws.integration,
    metrics: {
      totalActiveProducts: activeProducts.length,
      totalUnitsInStock: totalUnits,
      totalCategories: ws.categories.filter((cat) => cat.status === "Active").length,
      incomingInPeriod: totalInPeriod,
      outgoingInPeriod: totalOutPeriod,
      lowStockCount: lowStockProducts.length,
      outOfStockCount: outOfStockProducts.length,
    },
    todayStats: {
      stockInTxCount: todayInTxCount,
      stockInUnits: todayInUnits,
      stockOutTxCount: todayOutTxCount,
      stockOutUnits: todayOutUnits,
      opnameCount: ws.todayCounts.opnameCount,
    },
    chartSeries,
    recentActivities,
    alertProducts: [...lowStockProducts, ...outOfStockProducts].slice(0, 8),
    topStock,
    lowestStock,
  });
});

export default app;
