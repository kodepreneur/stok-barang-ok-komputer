import { NextRequest, NextResponse } from "next/server";
import { functionBaseUrl } from "@neon/env";
import { getPostgresPool } from "@/lib/server/db";
import { computeProductBalances } from "@/lib/server/inventory-engine";
import { readDashboardWorkbookFromPostgres } from "@/lib/server/postgres-store";
import {
  getNeonAuthBearerToken,
  handleApiError,
  readWorkspaceWorkbook,
  requireWorkspaceContext,
} from "@/lib/server/workspace-service";
import { UserIntegration, WorkbookData } from "@/lib/types/inventory";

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

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireWorkspaceContext();

    const period = request.nextUrl.searchParams.get("period") || "7d";
    const start = request.nextUrl.searchParams.get("start");
    const end = request.nextUrl.searchParams.get("end");

    const useRemoteFunction =
      process.env.NEON_FUNCTION_ENABLED === "true" &&
      Boolean(process.env.NEON_FUNCTION_HOST_SUFFIX);
    if (useRemoteFunction) {
      const token = await getNeonAuthBearerToken();
      if (token) {
        try {
          const baseUrl = functionBaseUrl("inventory");
          const targetUrl = new URL(`${baseUrl}/api/dashboard`);
          targetUrl.searchParams.set("period", period);
          if (start) targetUrl.searchParams.set("start", start);
          if (end) targetUrl.searchParams.set("end", end);

          const res = await fetch(targetUrl.toString(), {
            method: "GET",
            headers: {
              Authorization: `Bearer ${token}`,
            },
            cache: "no-store",
          });

          const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
          if (res.ok && data.tenantMode === "single_tenant_single_branch") {
            return NextResponse.json({
              ...data,
              functionUrl: baseUrl,
            });
          }
        } catch {
          // Fall through to local single-store computation if Neon Function is unreachable
        }
      }
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const pgPool = getPostgresPool();
    let workbook: WorkbookData | null = null;
    let integration: UserIntegration | null = null;

    if (pgPool && String(ctx.integrationRow.storage_mode || "") !== "google_sheets") {
      workbook = await readDashboardWorkbookFromPostgres(
        pgPool,
        ctx.workspaceId,
        {
          email: ctx.user.email,
          sub: ctx.workspaceId,
          storeName: String(ctx.integrationRow.spreadsheet_name || "OK Computer"),
        },
        todayStr
      );
      if (workbook) {
        integration = {
          id: String(ctx.integrationRow.id),
          user_id: ctx.workspaceId,
          provider: String(ctx.integrationRow.provider || "neon_postgres"),
          spreadsheet_id: String(ctx.integrationRow.spreadsheet_id),
          spreadsheet_name: String(ctx.integrationRow.spreadsheet_name),
          storage_mode: "neon_postgres",
          last_synced_at: ctx.integrationRow.last_synced_at
            ? String(ctx.integrationRow.last_synced_at)
            : new Date().toISOString(),
        };
      }
    }

    if (!workbook || !integration) {
      const full = await readWorkspaceWorkbook(ctx);
      workbook = full.workbook;
      integration = full.integration;
    }

    const { startDate, endDate } = resolveDateRange(period, start, end);

    const allProducts = computeProductBalances(workbook).filter((p) => !p.deleted_at);
    const activeProducts = allProducts.filter((p) => p.status === "Active");
    const totalUnits = activeProducts.reduce(
      (sum, p) => sum + Math.max(0, p.current_stock),
      0
    );
    const lowStockProducts = activeProducts.filter(
      (p) => p.stock_status === "Stok Menipis"
    );
    const outOfStockProducts = activeProducts.filter(
      (p) => p.stock_status === "Stok Habis"
    );

    const periodMovements = workbook.stock_movements.filter((m) => {
      const d = m.transaction_date.slice(0, 10);
      return d >= startDate && d <= endDate;
    });

    const totalInPeriod = periodMovements
      .filter((m) => m.movement_type === "IN")
      .reduce((acc, m) => acc + Number(m.quantity_in || 0), 0);

    const totalOutPeriod = periodMovements
      .filter((m) => m.movement_type === "OUT")
      .reduce((acc, m) => acc + Number(m.quantity_out || 0), 0);

    const todayMovements = workbook.stock_movements.filter(
      (m) => m.transaction_date.slice(0, 10) === todayStr
    );
    const todayInMovs = todayMovements.filter((m) => m.movement_type === "IN");
    const todayOutMovs = todayMovements.filter((m) => m.movement_type === "OUT");
    const todayInUnits = todayInMovs.reduce(
      (acc, m) => acc + Number(m.quantity_in || 0),
      0
    );
    const todayOutUnits = todayOutMovs.reduce(
      (acc, m) => acc + Number(m.quantity_out || 0),
      0
    );

    const todayInHeaderCount = workbook.stock_in.filter(
      (s) => s.status === "POSTED" && s.transaction_date.slice(0, 10) === todayStr
    ).length;
    const todayOutHeaderCount = workbook.stock_out.filter(
      (s) => s.status === "POSTED" && s.transaction_date.slice(0, 10) === todayStr
    ).length;
    const todayOpnameCount = workbook.stock_opname.filter(
      (o) => o.opname_date.slice(0, 10) === todayStr && o.status !== "Cancelled"
    ).length;

    const todayInTxCount = Math.max(
      todayInHeaderCount,
      new Set(todayInMovs.map((m) => m.reference_id).filter(Boolean)).size
    );
    const todayOutTxCount = Math.max(
      todayOutHeaderCount,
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
    const recentActivities = [...workbook.stock_movements]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 10)
      .map((m) => ({
        ...m,
        product_name: productMap.get(m.product_id)?.name ?? "Barang",
        product_sku: productMap.get(m.product_id)?.sku ?? "-",
      }));

    return NextResponse.json({
      source: "nextjs-single-store",
      tenantMode: "single_tenant_single_branch",
      storageModel: "relational_tables",
      branch: process.env.NEON_BRANCH || "production",
      period,
      startDate,
      endDate,
      storeName: workbook.config.store_name,
      integration,
      metrics: {
        totalActiveProducts: activeProducts.length,
        totalUnitsInStock: totalUnits,
        totalCategories: workbook.categories.filter((cat) => cat.status === "Active")
          .length,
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
        opnameCount: todayOpnameCount,
      },
      chartSeries,
      recentActivities,
      alertProducts: [...lowStockProducts, ...outOfStockProducts].slice(0, 8),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
