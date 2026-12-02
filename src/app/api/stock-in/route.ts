import { NextRequest, NextResponse } from "next/server";
import { createIncomingTransaction } from "@/lib/server/inventory-engine";
import {
  handleApiError,
  mutateWorkspaceWorkbook,
  readWorkspaceWorkbook,
} from "@/lib/server/workspace-service";

export async function GET() {
  try {
    const { workbook } = await readWorkspaceWorkbook();
    const productMap = new Map(workbook.products.map((p) => [p.id, p]));
    const unitMap = new Map(workbook.units.map((u) => [u.id, u.name]));

    const transactions = workbook.stock_in.map((header) => {
      const items = workbook.stock_in_items
        .filter((i) => i.stock_in_id === header.id)
        .map((item) => {
          const prod = productMap.get(item.product_id);
          return {
            ...item,
            product_name: prod?.name ?? "Barang",
            product_sku: prod?.sku ?? "-",
            unit_name: prod ? unitMap.get(prod.unit_id) ?? "Pcs" : "Pcs",
          };
        });
      const total_quantity = items.reduce((sum, i) => sum + Number(i.quantity || 0), 0);
      return { ...header, items, total_quantity };
    });

    return NextResponse.json({ transactions });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const idempotencyKey =
      request.headers.get("Idempotency-Key") || body.idempotency_key || null;

    const { result, syncedAt, replayed } = await mutateWorkspaceWorkbook({
      idempotencyKey,
      worksheetsToUpdate: [
        "STOCK_IN",
        "STOCK_IN_ITEMS",
        "PRODUCT_SERIALS",
        "STOCK_MOVEMENTS",
        "AUDIT_LOGS",
        "_CONFIG",
      ],
      mutate: (workbook, ctx) =>
        createIncomingTransaction(workbook, body, ctx.user.email),
    });

    return NextResponse.json(
      { transaction: result, syncedAt, replayed },
      { status: replayed ? 200 : 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
