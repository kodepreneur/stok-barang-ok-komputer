import { NextRequest, NextResponse } from "next/server";
import { appendAuditLog, computeProductBalances } from "@/lib/server/inventory-engine";
import {
  handleApiError,
  mutateWorkspaceWorkbook,
  readWorkspaceWorkbook,
} from "@/lib/server/workspace-service";

export async function GET(request: NextRequest) {
  try {
    const { workbook } = await readWorkspaceWorkbook();
    const q = (request.nextUrl.searchParams.get("q") || "").trim().toLowerCase();
    const movementType = request.nextUrl.searchParams.get("movement_type") || "";
    const productId = request.nextUrl.searchParams.get("product_id") || "";
    const page = Math.max(1, Number(request.nextUrl.searchParams.get("page") || 1));
    const pageSize = Math.min(100, Math.max(10, Number(request.nextUrl.searchParams.get("page_size") || 25)));

    const productMap = new Map(workbook.products.map((p) => [p.id, p]));
    const unitMap = new Map(workbook.units.map((u) => [u.id, u.name]));

    let movements = [...workbook.stock_movements]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((m) => {
        const p = productMap.get(m.product_id);
        return {
          ...m,
          product_name: p?.name ?? "Barang",
          product_sku: p?.sku ?? "-",
          unit_name: p ? unitMap.get(p.unit_id) ?? "Pcs" : "Pcs",
        };
      });

    if (movementType) {
      movements = movements.filter((m) => m.movement_type === movementType);
    }
    if (productId) {
      movements = movements.filter((m) => m.product_id === productId);
    }
    if (q) {
      movements = movements.filter(
        (m) =>
          m.product_name.toLowerCase().includes(q) ||
          m.product_sku.toLowerCase().includes(q) ||
          m.reference_number.toLowerCase().includes(q) ||
          m.notes.toLowerCase().includes(q)
      );
    }

    const total = movements.length;
    const startIdx = (page - 1) * pageSize;
    const paginated = movements.slice(startIdx, startIdx + pageSize);

    return NextResponse.json({
      movements: paginated,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST() {
  try {
    const { result, syncedAt } = await mutateWorkspaceWorkbook({
      worksheetsToUpdate: ["STOCK_MOVEMENTS", "AUDIT_LOGS", "_CONFIG"],
      mutate: (workbook, ctx) => {
        // Rebuild running balance_after sequentially per product from movement history
        const ordered = [...workbook.stock_movements].sort((a, b) =>
          a.created_at.localeCompare(b.created_at)
        );
        const running = new Map<string, number>();
        for (const m of ordered) {
          const next =
            (running.get(m.product_id) ?? 0) +
            Number(m.quantity_in || 0) -
            Number(m.quantity_out || 0);
          running.set(m.product_id, next);
          m.balance_after = next;
        }
        workbook.stock_movements = ordered;
        const productsWithStock = computeProductBalances(workbook);
        appendAuditLog(workbook, {
          action: "LEDGER_RECONCILE",
          entity_type: "LEDGER",
          entity_id: "STOCK_MOVEMENTS",
          summary: `Rekonsiliasi saldo ledger selesai (${productsWithStock.length} barang, ${ordered.length} mutasi).`,
          actor_email: ctx.user.email,
        });
        return {
          reconciledProducts: productsWithStock.length,
          movementsChecked: ordered.length,
        };
      },
    });

    return NextResponse.json({
      ...result,
      syncedAt,
      message: "Rekonsiliasi saldo stok dari ledger berhasil dijalankan.",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
