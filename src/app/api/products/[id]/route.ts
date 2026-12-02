import { NextRequest, NextResponse } from "next/server";
import {
  DomainError,
  appendAuditLog,
  computeProductBalances,
  upsertProduct,
} from "@/lib/server/inventory-engine";
import {
  handleApiError,
  mutateWorkspaceWorkbook,
  readWorkspaceWorkbook,
} from "@/lib/server/workspace-service";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { workbook } = await readWorkspaceWorkbook();
    const product = computeProductBalances(workbook).find(
      (p) => p.id === id && !p.deleted_at
    );
    if (!product) {
      throw new DomainError("Barang tidak ditemukan.", 404);
    }

    const serials = workbook.product_serials.filter((s) => s.product_id === id);
    const movements = workbook.stock_movements
      .filter((m) => m.product_id === id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    return NextResponse.json({
      product,
      serials,
      movements,
      categories: workbook.categories,
      units: workbook.units,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();

    if (body && body.action === "delete") {
      const { result, syncedAt } = await mutateWorkspaceWorkbook({
        worksheetsToUpdate: ["PRODUCTS", "AUDIT_LOGS", "_CONFIG"],
        mutate: (workbook, ctx) => {
          const prod = workbook.products.find((p) => p.id === id && !p.deleted_at);
          if (!prod) throw new DomainError("Barang tidak ditemukan.", 404);
          const hasHistory = workbook.stock_movements.some((m) => m.product_id === id);
          const now = new Date().toISOString();
          if (hasHistory) {
            prod.status = "Inactive";
            prod.deleted_at = now;
            prod.updated_at = now;
          } else {
            prod.deleted_at = now;
            prod.status = "Inactive";
            prod.updated_at = now;
          }
          appendAuditLog(workbook, {
            action: "PRODUCT_ARCHIVE",
            entity_type: "PRODUCT",
            entity_id: id,
            summary: `Menghapus/mengarsipkan barang ${prod.sku} - ${prod.name}`,
            actor_email: ctx.user.email,
          });
          return prod;
        },
      });
      return NextResponse.json({ product: result, syncedAt });
    }

    const { result, syncedAt } = await mutateWorkspaceWorkbook({
      worksheetsToUpdate: ["PRODUCTS", "AUDIT_LOGS", "_CONFIG"],
      mutate: (workbook, ctx) =>
        upsertProduct(workbook, { ...body, id }, ctx.user.email),
    });

    return NextResponse.json({ product: result, syncedAt });
  } catch (err) {
    return handleApiError(err);
  }
}
