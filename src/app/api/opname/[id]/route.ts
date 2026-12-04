import { NextRequest, NextResponse } from "next/server";
import {
  DomainError,
  finalizeOpnameSession,
  updateOpnameDraft,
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
    const opname = workbook.stock_opname.find((o) => o.id === id);
    if (!opname) throw new DomainError("Sesi stok opname tidak ditemukan.", 404);

    const productMap = new Map(workbook.products.map((p) => [p.id, p]));
    const unitMap = new Map(workbook.units.map((u) => [u.id, u.name]));
    const categoryMap = new Map(workbook.categories.map((c) => [c.id, c.name]));

    const items = workbook.stock_opname_items
      .filter((i) => i.opname_id === id)
      .map((item) => {
        const p = productMap.get(item.product_id);
        return {
          ...item,
          product_name: p?.name ?? "Barang",
          product_sku: p?.sku ?? "-",
          product_condition: p?.condition ?? "Baru",
          category_name: p ? categoryMap.get(p.category_id) ?? "-" : "-",
          unit_name: p ? unitMap.get(p.unit_id) ?? "Pcs" : "Pcs",
          track_serial_number: p?.track_serial_number ?? false,
        };
      });

    return NextResponse.json({ opname, items });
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

    const { result, syncedAt } = await mutateWorkspaceWorkbook({
      worksheetsToUpdate: [
        "STOCK_OPNAME",
        "STOCK_OPNAME_ITEMS",
        "AUDIT_LOGS",
        "_CONFIG",
      ],
      mutate: (workbook, ctx) =>
        updateOpnameDraft(workbook, id, body, ctx.user.email),
    });

    return NextResponse.json({ opname: result, syncedAt });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;

    const { result, syncedAt } = await mutateWorkspaceWorkbook({
      worksheetsToUpdate: [
        "STOCK_OPNAME",
        "STOCK_OPNAME_ITEMS",
        "STOCK_ADJUSTMENTS",
        "STOCK_MOVEMENTS",
        "PRODUCT_SERIALS",
        "AUDIT_LOGS",
        "_CONFIG",
      ],
      mutate: (workbook, ctx) => finalizeOpnameSession(workbook, id, ctx.user.email),
    });

    return NextResponse.json({
      opname: result.opname,
      adjustmentsCount: result.adjustmentsCount,
      syncedAt,
      message: `Stok opname berhasil difinalisasi dengan ${result.adjustmentsCount} penyesuaian.`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
